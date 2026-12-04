// Writes `@quillmark/fonts`' Typst roster from the release of `typst-assets` the installed
// `@quillmark/wasm` was built with: the faces the Typst CLI embeds, unmodified but for New
// Computer Modern's text faces, which `newcm-truetype.py` rebuilds with TrueType outlines, their
// licence texts, and the `typst` section of `manifest.json` (fonts/INVARIANTS §"Typst's own
// faces"). Run after the workspace moves to a `@quillmark/wasm` built on another Typst, which is
// when `check:fonts` says the roster is behind. Zero JS deps; needs the network, `tar`, and
// `python3` (or `$PYTHON`) with the fontTools `newcm-truetype.py` names.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, typstAssetsVersion } from './workspace.mjs';

const PKG = join(ROOT, 'packages', 'fonts');
const OUT = join(PKG, 'typst');
const LICENSES = 'Typst-LICENSES.txt';
/** Left with Typst: the faces a PDF viewer stands in for, which no document sets text in, and
 *  Libertinus Serif, which the suite carries. */
const SKIPPED = /^(Foxit|LibertinusSerif)/;
/** The faces Word gets only as TrueType, rebuilt by `newcm-truetype.py`. */
const TRUETYPE = /^NewCM10-.*\.otf$/;
const CONVERT = join(ROOT, 'scripts', 'newcm-truetype.py');
const PYTHON = process.env.PYTHON ?? 'python3';

execFileSync(PYTHON, [CONVERT, '--check'], { stdio: 'inherit' });

const version = typstAssetsVersion();
const source = `https://static.crates.io/crates/typst-assets/typst-assets-${version}.crate`;
const response = await fetch(source);
if (!response.ok) throw new Error(`${source} answered ${response.status}`);

const dir = mkdtempSync(join(tmpdir(), 'typst-assets-'));
try {
	writeFileSync(join(dir, 'crate.tgz'), new Uint8Array(await response.arrayBuffer()));
	execFileSync('tar', ['-xzf', join(dir, 'crate.tgz'), '-C', dir]);
	const crate = join(dir, `typst-assets-${version}`);
	const fonts = join(crate, 'files', 'fonts');

	/** The name record `id` of a face, read off its `name` table. */
	const nameOf = (bytes, id) => {
		let table = 0;
		for (let i = 0; i < bytes.readUInt16BE(4); i++)
			if (bytes.toString('latin1', 12 + i * 16, 16 + i * 16) === 'name')
				table = bytes.readUInt32BE(20 + i * 16);
		const strings = table + bytes.readUInt16BE(table + 4);
		for (let i = 0; i < bytes.readUInt16BE(table + 2); i++) {
			const record = table + 6 + i * 12;
			if (bytes.readUInt16BE(record + 6) !== id) continue;
			const raw = bytes.subarray(
				strings + bytes.readUInt16BE(record + 10),
				strings + bytes.readUInt16BE(record + 10) + bytes.readUInt16BE(record + 8)
			);
			return bytes.readUInt16BE(record) === 1
				? raw.toString('latin1')
				: Buffer.from(raw).swap16().toString('utf16le');
		}
		return undefined;
	};

	rmSync(OUT, { recursive: true, force: true });
	mkdirSync(OUT);
	const families = new Map();
	for (const file of readdirSync(fonts).sort()) {
		if (SKIPPED.test(file) || !/\.(ttf|otf)$/.test(file)) continue;
		const original = readFileSync(join(fonts, file));
		const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
		let face = { file, sha256: sha256(original) };
		if (TRUETYPE.test(file)) {
			const built = file.replace(/\.otf$/, '.ttf');
			execFileSync(PYTHON, [CONVERT, join(fonts, file), join(OUT, built), version]);
			face = { file: built, sha256: sha256(readFileSync(join(OUT, built))), upstream: face };
		} else writeFileSync(join(OUT, file), original);
		const bytes = readFileSync(join(OUT, face.file));
		// The typographic family where the face names one, else its family: the grouping a
		// document's `font:` reads.
		const family = nameOf(bytes, 16) ?? nameOf(bytes, 1);
		if (!families.has(family)) families.set(family, []);
		families.get(family).push(face);
	}
	const converted = [...families.values()].flat().filter((face) => face.upstream);

	// Typst's notice is a run of sections between rules, each opening with the files its terms
	// apply to; the ones naming a face shipped here are the licence texts.
	const sections = readFileSync(join(crate, 'NOTICE'), 'utf8')
		.split(/^={80}$/m)
		.map((section) => section.trim())
		.filter((section) => /files\/fonts\//.test(section.split('\n\n', 2).join('\n')))
		.filter((section) => !/files\/fonts\/(Foxit|LibertinusSerif)/.test(section));
	sections.unshift(
		[
			`${converted.map((face) => face.file).join(', ')} are TrueType builds of the faces of typst-assets ${version} (${source}) named in their place below, made by scripts/newcm-truetype.py of https://github.com/birdorbs/quillmark-js, which converts their CFF outlines to quadratic ones and names the family "New Computer Modern". The glyph order, advance widths and layout tables are the original's. Each build is under its original's licence below; the Font Exception extends to NewCM10-Regular.ttf.`,
			converted.map((face) => `* ${face.file}: built from ${face.upstream.file}`).join('\n')
		].join('\n\n')
	);
	writeFileSync(
		join(OUT, LICENSES),
		`${sections.join(`\n\n${'='.repeat(80)}\n\n`).replaceAll('files/fonts/', '')}\n`
	);

	const manifest = JSON.parse(readFileSync(join(PKG, 'manifest.json'), 'utf8'));
	manifest.typst = {
		assets: version,
		source,
		licenses: LICENSES,
		families: [...families].map(([name, faces]) => ({ name, faces }))
	};
	writeFileSync(join(PKG, 'manifest.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
	console.log(
		`Typst roster written from typst-assets ${version}: ${[...families.keys()].join(', ')}`
	);
} finally {
	rmSync(dir, { recursive: true, force: true });
}
