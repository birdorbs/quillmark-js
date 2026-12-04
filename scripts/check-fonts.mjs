// `@quillmark/fonts`' promise to stored documents, enforced. A `font_family` mark saves a
// family name, so the suite changes only in ways that keep an old document rendering the
// same (fonts/INVARIANTS §Rules). Zero deps; run via `npm run check:fonts`.
//
// Six rules over the tree, and two more against the registry:
//
//   1. The bytes are the manifest's. Every face's file hashes to its `sha256`, and its name
//      carries the first sixteen hex digits of it, so a file swapped in under an old name is
//      seen.
//
//   2. TrueType or OpenType, nothing else. The engine's library refuses WOFF and WOFF2
//      (`engine::font_unsupported`), so a face is read by its magic, and its extension names
//      what the magic says.
//
//   3. Every family travels with its licence. Each licence the suite admits (OFL, GUST,
//      Bitstream Vera) requires its text beside the files, so a family's `licenseFile` is in
//      `files/`, and `files/` holds nothing the manifest does not name.
//
//   4. The entries agree with the manifest. `src/suite.ts` is written from it, one
//      `new URL` literal a face so a bundler emits each as an asset; `--write` rewrites it.
//
//   5. Append-only (`--published`). Every family the registry's latest release names is
//      still here, under the same name, unless this version breaks from it.
//
//   6. Pinned bytes (`--published`). Every face that release shipped is here at the same
//      weight and style with the same `sha256`, unless this version breaks from it: new
//      metrics or a new subset can reflow a stored document.
//
//   7. Typst's own faces are the engine's Typst's. The `typst` roster names the release of
//      `typst-assets` it was written from, which is the one the installed `@quillmark/wasm`
//      was built with; every file in `typst/` hashes to its `sha256`, and `typst/` holds
//      those and their licence texts alone. A face built from an `upstream` one holds
//      TrueType outlines, since Word embeds no other. `scripts/typst-fonts.mjs` writes all of it.
//
//   8. The TeX Gyre faces are upstream's. Every file in `texgyre/` hashes to its `sha256`,
//      is TrueType or OpenType, and `texgyre/` holds those and their licence text alone.
//
// A version breaks from another where their leading nonzero components differ, as a caret
// range reads them: 0.2.0 breaks from 0.1.3, 1.4.0 does not from 1.2.0.
//
// The registry pair runs where a release is prepared and cut (`release-prepare.yml`,
// `release.yml`), not in `gate`: it needs the network, and the version it compares against
// is the one this branch is about to follow.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, report, typstAssetsVersion } from './workspace.mjs';

const PKG = join(ROOT, 'packages', 'fonts');
const FILES = join(PKG, 'files');
const SUITE = join(PKG, 'src', 'suite.ts');
const TYPST = join(PKG, 'typst');
const NAME = '@quillmark/fonts';
const LICENSES = new Set(['OFL-1.1', 'LicenseRef-GUST-Font-License', 'Bitstream-Vera']);
const STYLES = new Set(['normal', 'italic']);

const errors = [];
const fail = (msg) => errors.push(msg);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

const manifest = JSON.parse(readFileSync(join(PKG, 'manifest.json'), 'utf8'));
const version = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8')).version;

/** `00 01 00 00` and `true` open a TrueType file, `OTTO` an OpenType one. */
function format(bytes) {
	const tag = bytes.subarray(0, 4).toString('latin1');
	if (tag === '\0\x01\0\0' || tag === 'true') return 'ttf';
	if (tag === 'OTTO') return 'otf';
	return tag === 'wOFF' || tag === 'wOF2' ? 'woff' : null;
}

// ── 1–3. The files ──────────────────────────────────────────────────────────────

const named = new Set();
const seen = new Set();
for (const family of manifest.families) {
	const at = `manifest.json: "${family.name}"`;
	if (seen.has(family.name)) fail(`${at} is listed twice`);
	seen.add(family.name);
	if ('label' in family && (typeof family.label !== 'string' || !family.label.trim()))
		fail(`${at}: \`label\` is a name to show, or left out`);
	if (!LICENSES.has(family.license))
		fail(`${at}: licence \`${family.license}\` is not one the suite ships`);
	named.add(family.licenseFile);
	try {
		readFileSync(join(FILES, family.licenseFile));
	} catch {
		fail(`${at}: \`files/${family.licenseFile}\` is missing — the licence travels with the files`);
	}

	const styles = new Set();
	for (const face of family.faces) {
		const where = `${at} ${face.weight} ${face.style}`;
		if (!STYLES.has(face.style)) fail(`${where}: style is \`normal\` or \`italic\``);
		if (styles.has(`${face.weight} ${face.style}`)) fail(`${where} is listed twice`);
		styles.add(`${face.weight} ${face.style}`);
		named.add(face.file);
		if (
			!/\.[0-9a-f]{16}\.(ttf|otf)$/.test(face.file) ||
			!face.file.includes(`.${face.sha256.slice(0, 16)}.`)
		)
			fail(`${where}: \`${face.file}\` does not carry its sha256's first sixteen digits`);
		let bytes;
		try {
			bytes = readFileSync(join(FILES, face.file));
		} catch {
			fail(`${where}: \`files/${face.file}\` is missing`);
			continue;
		}
		if (sha256(bytes) !== face.sha256)
			fail(`${where}: \`files/${face.file}\` does not hash to its manifest sha256`);
		const kind = format(bytes);
		if (kind === 'woff') fail(`${where}: \`${face.file}\` is WOFF — the engine reads TTF/OTF only`);
		else if (!kind) fail(`${where}: \`${face.file}\` is not a TrueType or OpenType file`);
		else if (!face.file.endsWith(`.${kind}`))
			fail(
				`${where}: \`${face.file}\` holds ${kind === 'ttf' ? 'TrueType' : 'OpenType'} outlines — name it \`.${kind}\``
			);
	}
}

for (const file of readdirSync(FILES))
	if (!named.has(file)) fail(`files/${file}: named by no family in manifest.json`);

// ── 4. The entries ──────────────────────────────────────────────────────────────

function render() {
	const families = manifest.families.map((f) => `\t'${f.name}',`);
	const labels = manifest.families
		.filter((f) => f.label)
		.map((f) => `\t${/^[A-Za-z_$][\w$]*$/.test(f.name) ? f.name : `'${f.name}'`}: '${f.label}',`);
	const urls = manifest.families.flatMap((f) =>
		f.faces.map((face) => `\tnew URL('../files/${face.file}', import.meta.url),`)
	);
	return [
		'// Written from `manifest.json` by `npm run check:fonts -- --write`, which fails while the two',
		'// disagree.',
		'',
		"/** The suite's families, in the manifest's order. */",
		'export const FAMILIES = [',
		...families.map((line, i) => (i === families.length - 1 ? line.slice(0, -1) : line)),
		'] as const;',
		'',
		'/** The name a picker shows for a family, where the manifest gives one other than its own. */',
		...(labels.length
			? [
					'export const LABELS: Readonly<Record<string, string>> = {',
					...labels.map((line, i) => (i === labels.length - 1 ? line.slice(0, -1) : line)),
					'};'
				]
			: ['export const LABELS: Readonly<Record<string, string>> = {};']),
		'',
		"/** Every face's file, in the manifest's order: one literal each, so a bundler emits each as",
		' *  an asset. */',
		'export const FILES: readonly URL[] = [',
		...urls.map((line, i) => (i === urls.length - 1 ? line.slice(0, -1) : line)),
		'];',
		''
	].join('\n');
}

const want = render();
if (process.argv.includes('--write')) writeFileSync(SUITE, want);
else if (readFileSync(SUITE, 'utf8') !== want)
	fail(
		'packages/fonts/src/suite.ts: disagrees with manifest.json — `npm run check:fonts -- --write`'
	);

// ── 7. Typst's own faces ────────────────────────────────────────────────────────

const typst = manifest.typst;
const carried = typstAssetsVersion();
if (typst.assets !== carried)
	fail(
		`manifest.json: the Typst roster is typst-assets ${typst.assets} and @quillmark/wasm carries ${carried} — \`node scripts/typst-fonts.mjs\``
	);
const typstNamed = new Set([typst.licenses]);
for (const family of typst.families)
	for (const face of family.faces) {
		typstNamed.add(face.file);
		let bytes;
		try {
			bytes = readFileSync(join(TYPST, face.file));
		} catch {
			fail(`manifest.json: \`typst/${face.file}\` is missing`);
			continue;
		}
		if (sha256(bytes) !== face.sha256)
			fail(`\`typst/${face.file}\` does not hash to its manifest sha256`);
		if (!['ttf', 'otf'].includes(format(bytes)))
			fail(`\`typst/${face.file}\` is not a TrueType or OpenType file`);
		if (face.upstream && (format(bytes) !== 'ttf' || !face.file.endsWith('.ttf')))
			fail(`\`typst/${face.file}\` is built from \`${face.upstream.file}\` and is not TrueType`);
	}
const typstHeld = readdirSync(TYPST);
for (const file of typstHeld)
	if (!typstNamed.has(file)) fail(`typst/${file}: named by no face of the Typst roster`);
if (!typstHeld.includes(typst.licenses))
	fail(`typst/${typst.licenses} is missing — the licences travel with the files`);

// ── 8. The TeX Gyre faces ───────────────────────────────────────────────────────

const TEXGYRE = join(PKG, 'texgyre');
const texgyre = manifest.texgyre;
const texgyreNamed = new Set([texgyre.licenseFile]);
for (const family of texgyre.families)
	for (const face of family.faces) {
		texgyreNamed.add(face.file);
		let bytes;
		try {
			bytes = readFileSync(join(TEXGYRE, face.file));
		} catch {
			fail(`manifest.json: \`texgyre/${face.file}\` is missing`);
			continue;
		}
		if (sha256(bytes) !== face.sha256)
			fail(`\`texgyre/${face.file}\` does not hash to its manifest sha256`);
		if (!['ttf', 'otf'].includes(format(bytes)))
			fail(`\`texgyre/${face.file}\` is not a TrueType or OpenType file`);
	}
const texgyreHeld = readdirSync(TEXGYRE);
for (const file of texgyreHeld)
	if (!texgyreNamed.has(file)) fail(`texgyre/${file}: named by no face of the TeX Gyre roster`);
if (!texgyreHeld.includes(texgyre.licenseFile))
	fail(`texgyre/${texgyre.licenseFile} is missing — the licence travels with the files`);

// ── 5–6. Against the registry ───────────────────────────────────────────────────

/** The manifest the registry's latest release shipped, or `null` where none is published. */
function published() {
	let latest;
	try {
		latest = execFileSync('npm', ['view', NAME, 'version'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
	} catch (err) {
		if (/E404/.test(`${err.stderr ?? ''}`)) return null;
		throw err;
	}
	const dir = mkdtempSync(join(tmpdir(), 'fonts-'));
	try {
		const tgz = execFileSync('npm', ['pack', `${NAME}@${latest}`, '--pack-destination', dir], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		})
			.trim()
			.split('\n')
			.pop();
		const json = execFileSync('tar', ['-xzOf', join(dir, tgz), 'package/manifest.json'], {
			encoding: 'utf8'
		});
		return { version: latest, manifest: JSON.parse(json) };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

let compared = '';
if (process.argv.includes('--published')) {
	const last = published();
	if (!last) compared = `, nothing of ${NAME} published to compare`;
	else {
		compared = `, against ${NAME}@${last.version}`;
		const line = (v) => {
			const parts = v.split('-')[0].split('.');
			const lead = parts.findIndex((p) => Number(p) > 0);
			return parts.slice(0, lead < 0 ? parts.length : lead + 1).join('.');
		};
		const breaking = line(version) !== line(last.version);
		const here = new Map(manifest.families.map((f) => [f.name, f]));
		for (const family of last.manifest.families) {
			const now = here.get(family.name);
			if (!now) {
				if (!breaking)
					fail(
						`"${family.name}" shipped in ${last.version} and is gone — a family is removed only in a breaking version`
					);
				continue;
			}
			for (const face of family.faces) {
				const match = now.faces.find((f) => f.weight === face.weight && f.style === face.style);
				if (!match && !breaking)
					fail(
						`"${family.name}" ${face.weight} ${face.style} shipped in ${last.version} and is gone`
					);
				else if (match && match.sha256 !== face.sha256 && !breaking)
					fail(
						`"${family.name}" ${face.weight} ${face.style}: its bytes changed since ${last.version} — a face's file changes only in a breaking version`
					);
			}
		}
	}
}

const faces = manifest.families.reduce((n, f) => n + f.faces.length, 0);
report(
	'Font suite check',
	errors,
	`Font suite ok: ${manifest.families.length} families, ${faces} faces${compared}`
);
