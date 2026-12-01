// Writes `@quillmark/fonts`' Typst roster from the release of `typst-assets` the installed
// `@quillmark/wasm` was built with: the faces the Typst CLI embeds, unmodified, their licence
// texts, and the `typst` section of `manifest.json` (fonts/INVARIANTS §"Typst's own faces").
// Run after the workspace moves to a `@quillmark/wasm` built on another Typst, which is when
// `check:fonts` says the roster is behind. Zero deps; needs the network and `tar`.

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
		const bytes = readFileSync(join(fonts, file));
		writeFileSync(join(OUT, file), bytes);
		// The typographic family where the face names one, else its family: the grouping a
		// document's `font:` reads.
		const family = nameOf(bytes, 16) ?? nameOf(bytes, 1);
		if (!families.has(family)) families.set(family, []);
		families.get(family).push({ file, sha256: createHash('sha256').update(bytes).digest('hex') });
	}

	// Typst's notice is a run of sections between rules, each opening with the files its terms
	// apply to; the ones naming a face shipped here are the licence texts.
	const sections = readFileSync(join(crate, 'NOTICE'), 'utf8')
		.split(/^={80}$/m)
		.map((section) => section.trim())
		.filter((section) => /files\/fonts\//.test(section.split('\n\n', 2).join('\n')))
		.filter((section) => !/files\/fonts\/(Foxit|LibertinusSerif)/.test(section));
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
