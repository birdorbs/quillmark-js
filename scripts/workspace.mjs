// The workspace's shape, for the gates that read it: where the root is, what the packages
// are, and how a gate reports.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every workspace package, sorted by directory: `{ dir, at, json }`. */
export function packages() {
	return readdirSync(join(ROOT, 'packages'))
		.sort()
		.map((dir) => {
			const at = join(ROOT, 'packages', dir);
			if (!existsSync(join(at, 'package.json')))
				throw new Error(`packages/${dir}: no package.json — packages/ holds workspace packages`);
			return { dir, at, json: JSON.parse(readFileSync(join(at, 'package.json'), 'utf8')) };
		});
}

/** The release of `typst-assets` the installed `@quillmark/wasm` was built with, off its bill
 *  of materials: the Typst whose embedded faces a bare Typst document expects. */
export function typstAssetsVersion() {
	const sbom = join(ROOT, 'node_modules', '@quillmark', 'wasm', 'sbom.cdx.json');
	return JSON.parse(readFileSync(sbom, 'utf8')).components.find((c) => c.name === 'typst-assets')
		.version;
}

/** Every file under `at` matching `ext`, sorted: `skip` names directories by path, `names`
 *  by name at any depth. A missing directory reads as empty — the caller says whether that
 *  is a finding. */
export function filesUnder(at, ext, { skip = [], names = [] } = {}) {
	const out = [];
	(function walk(dir) {
		if (!existsSync(dir) || skip.includes(dir)) return;
		for (const name of readdirSync(dir).sort()) {
			if (name === 'node_modules' || name.startsWith('.') || names.includes(name)) continue;
			const abs = join(dir, name);
			if (statSync(abs).isDirectory()) walk(abs);
			else if (ext.test(name)) out.push(abs);
		}
	})(at);
	return out;
}

/** `text` with every match of `re` replaced by its own newlines, so a line number read off
 *  the result is the source's. */
export const blank = (text, re) => text.replace(re, (m) => m.replace(/[^\n]/g, ''));
/** Comments blanked in the three shapes this workspace's sources carry them. The line form
 *  is guarded on what precedes it, so a `https://` in a url is not a comment. */
export const decomment = (text) =>
	blank(blank(text, /<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g), /(?<=^|[^:\w])\/\/[^\n]*/gm);

/** A gate's verdict: any error fails the run. */
export function report(label, errors, ok) {
	if (errors.length) {
		console.error(`${label} failed (${errors.length}):`);
		for (const e of errors) console.error(`  ✗ ${e}`);
		process.exit(1);
	}
	console.log(ok);
}
