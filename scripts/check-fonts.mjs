// `@quillmark/fonts`' promise to stored documents, enforced: a `font_family` mark saves a
// family name, so the suite changes only in ways that keep an old document rendering the same
// (fonts/INVARIANTS §Rules). Run via `npm run check:fonts`; `-- --write` rewrites
// `src/suite.ts` from the manifest.
//
//   · Every face's file hashes to the manifest's `sha256`, and is TrueType or OpenType under
//     the extension that says which, since the engine refuses WOFF. A suite face's name also
//     carries its hash's first sixteen digits, so a client may cache it forever.
//   · Each directory of faces (`files/`, `typst/`, `texgyre/`) holds what the manifest names
//     and nothing else, its licence texts among them, and the suite ships only under the
//     licences that allow it (fonts/INVARIANTS §"The suite").
//   · `src/suite.ts` is the manifest's, one `new URL` literal a face so a bundler emits each.
//   · The Typst faces are those of the `typst-assets` release the installed `@quillmark/wasm`
//     was built with, and one built from an `upstream` face holds TrueType outlines, since Word
//     embeds no other. `scripts/typst-fonts.mjs` writes them.
//   · With `--published`, no family or face the registry's latest release shipped is gone and
//     no face's bytes changed, unless this version breaks from it as a caret range reads the
//     two. It needs the network, so the release workflows run it and `gate` does not.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, report, typstAssetsVersion } from './workspace.mjs';

const PKG = join(ROOT, 'packages', 'fonts');
const SUITE = join(PKG, 'src', 'suite.ts');
const NAME = '@quillmark/fonts';
const LICENSES = ['OFL-1.1', 'LicenseRef-GUST-Font-License', 'Bitstream-Vera'];
/** The first four bytes of each format the engine reads, by its extension. */
const FORMATS = { '\0\x01\0\0': 'ttf', true: 'ttf', OTTO: 'otf' };

const errors = [];
const fail = (msg) => errors.push(msg);

const manifest = JSON.parse(readFileSync(join(PKG, 'manifest.json'), 'utf8'));
const { version } = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8'));
const facesOf = ({ families }) => families.flatMap((family) => family.faces);

// ── The files ───────────────────────────────────────────────────────────────────

/** `dir` holds `faces` as the manifest states them, `licences`, and nothing else. */
function holds(dir, faces, licences) {
	const held = new Set(readdirSync(join(PKG, dir)));
	const named = new Set([...licences, ...faces.map((face) => face.file)]);
	for (const file of named.difference(held)) fail(`${dir}/${file} is named and missing`);
	for (const file of held.difference(named)) fail(`${dir}/${file} is named by nothing`);
	for (const { file, sha256 } of faces.filter((face) => held.has(face.file))) {
		const bytes = readFileSync(join(PKG, dir, file));
		if (createHash('sha256').update(bytes).digest('hex') !== sha256)
			fail(`${dir}/${file} does not hash to its manifest sha256`);
		const format = FORMATS[bytes.toString('latin1', 0, 4)];
		if (!format) fail(`${dir}/${file} is not a TrueType or OpenType file`);
		else if (!file.endsWith(`.${format}`)) fail(`${dir}/${file} holds .${format} outlines`);
	}
}

holds(
	'files',
	facesOf(manifest),
	manifest.families.map((family) => family.licenseFile)
);
holds('typst', facesOf(manifest.typst), [manifest.typst.licenses]);
holds('texgyre', facesOf(manifest.texgyre), [manifest.texgyre.licenseFile]);

const twice = (names) => names.filter((name, i) => names.indexOf(name) !== i);
for (const name of twice(manifest.families.map((family) => family.name)))
	fail(`manifest.json: "${name}" is listed twice`);
for (const { name, license, faces } of manifest.families) {
	if (!LICENSES.includes(license))
		fail(`manifest.json: "${name}": licence \`${license}\` is not one the suite ships`);
	for (const face of twice(faces.map(({ weight, style }) => `${weight} ${style}`)))
		fail(`manifest.json: "${name}" ${face} is listed twice`);
	for (const { file, sha256 } of faces)
		if (!file.includes(`.${sha256.slice(0, 16)}.`))
			fail(`manifest.json: \`${file}\` does not carry its sha256's first sixteen digits`);
}

const assets = typstAssetsVersion();
if (manifest.typst.assets !== assets)
	fail(
		`manifest.json: the Typst roster is typst-assets ${manifest.typst.assets} and @quillmark/wasm carries ${assets} — \`node scripts/typst-fonts.mjs\``
	);
for (const { file, upstream } of facesOf(manifest.typst))
	if (upstream && !file.endsWith('.ttf'))
		fail(`typst/${file} is built from \`${upstream.file}\` and is not TrueType`);

// ── The entries ─────────────────────────────────────────────────────────────────

const key = (name) => (/^[A-Za-z_$][\w$]*$/.test(name) ? name : `'${name}'`);
const list = (lines) => lines.map((line) => `\t${line}`).join(',\n');
const suite = `// Written from \`manifest.json\` by \`npm run check:fonts -- --write\`, which fails while the two
// disagree.

/** The suite's families, in the manifest's order. */
export const FAMILIES = [
${list(manifest.families.map((f) => `'${f.name}'`))}
] as const;

/** The name a picker shows for a family, where the manifest gives one other than its own. */
export const LABELS: Readonly<Record<string, string>> = {
${list(manifest.families.filter((f) => f.label).map((f) => `${key(f.name)}: '${f.label}'`))}
};

/** Every face's file, in the manifest's order: one literal each, so a bundler emits each as
 *  an asset. */
export const FILES: readonly URL[] = [
${list(facesOf(manifest).map((face) => `new URL('../files/${face.file}', import.meta.url)`))}
];
`;
if (process.argv.includes('--write')) writeFileSync(SUITE, suite);
else if (readFileSync(SUITE, 'utf8') !== suite)
	fail('src/suite.ts disagrees with manifest.json — `npm run check:fonts -- --write`');

// ── Against the registry ────────────────────────────────────────────────────────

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
	compared = last
		? `, against ${NAME}@${last.version}`
		: `, nothing of ${NAME} published to compare`;
	/** Up to the first nonzero component: the line a caret range stays on. */
	const line = (v) => /^(0\.)*\d+/.exec(v)[0];
	if (last && line(version) === line(last.version))
		for (const { name, faces } of last.manifest.families) {
			const now = manifest.families.find((family) => family.name === name);
			if (!now) fail(`"${name}" shipped in ${last.version} and is gone`);
			for (const { weight, style, sha256 } of now ? faces : []) {
				const face = now.faces.find((f) => f.weight === weight && f.style === style);
				if (face?.sha256 !== sha256)
					fail(
						`"${name}" ${weight} ${style} shipped in ${last.version} and ${face ? 'its bytes changed' : 'is gone'} — only a breaking version may`
					);
			}
		}
}

report(
	'Font suite check',
	errors,
	`Font suite ok: ${manifest.families.length} families, ${facesOf(manifest).length} faces${compared}`
);
