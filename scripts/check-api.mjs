// The public TypeScript surface, held still. Every published package's `exports` entry that
// names `types` is read off its built declarations for the names it exports, each a value or
// a type, and compared with the package's committed `api.json`. A name that appears, vanishes,
// moves between entries or turns from a type into a value is a difference, so it lands only
// with a reviewed diff of the snapshot. Names only: a signature that changes under a name is
// review's. Reads `dist/`, so it runs after the build. Zero deps; run via `npm run check:api`,
// and `npm run check:api -- --write` rewrites the snapshots.
//
// The declarations are the ones `tsc` and `svelte-package` emit, read as text: `export *`,
// `export { … } from`, `export type { … }`, a local `export { … }`, `export default`, and the
// `export declare` and `export interface`/`type` forms. A re-export without `type` takes its
// kind from where the name is declared, followed through the files it is imported from. A
// form this reader does not know is an error rather than a name it skips.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { ROOT, decomment, packages, report } from './workspace.mjs';

const WRITE = process.argv.includes('--write');
const COMMAND = 'npm run check:api -- --write';

const errors = [];
const fail = (msg) => errors.push(msg);

/** `./x.js` beside `from`, as the declaration file it names. */
function resolveFile(from, spec) {
	const base = join(dirname(from), spec);
	const tries = [base.replace(/\.js$/, ''), base].flatMap((b) => [
		`${b}.d.ts`,
		join(b, 'index.d.ts')
	]);
	const hit = tries.find((p) => existsSync(p));
	if (!hit) throw new Error(`${relative(ROOT, from)}: cannot resolve "${spec}"`);
	return hit;
}

/** `a`, `b as c`, `type d` in a brace list: `[{ name, as, type }]`. */
function specifiers(list) {
	return list
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean)
		.map((s) => {
			const m = /^(type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?$/.exec(s);
			if (!m) throw new Error(`unread specifier "${s}"`);
			return { name: m[2], as: m[3] ?? m[2], type: !!m[1] };
		});
}

const modules = new Map();

/** What one declaration file declares, imports and exports, read once. */
function read(file) {
	if (modules.has(file)) return modules.get(file);
	const text = decomment(readFileSync(file, 'utf8'));
	const mod = { file, local: new Map(), imports: new Map(), exports: [] };
	modules.set(file, mod);
	const kind = (name, k) => {
		if (mod.local.get(name) !== 'value') mod.local.set(name, k);
	};
	const statements = text.split(/;\s*\n|\n(?=export |declare |import |type |interface )/);
	for (const raw of statements) {
		const s = raw.trim().replace(/\s+/g, ' ');
		if (!s) continue;
		let m;
		if ((m = /^import (type )?\{([^}]*)\} from ['"]([^'"]+)['"]/.exec(s))) {
			if (!m[3].startsWith('.')) continue;
			for (const sp of specifiers(m[2]))
				mod.imports.set(sp.as, { from: m[3], name: sp.name, type: !!m[1] || sp.type });
		} else if ((m = /^import (type )?([\w$]+) from ['"]([^'"]+)['"]/.exec(s))) {
			if (m[3].startsWith('.'))
				mod.imports.set(m[2], { from: m[3], name: 'default', type: !!m[1] });
		} else if (/^import /.test(s)) {
			continue;
		} else if ((m = /^export \* from ['"]([^'"]+)['"]$/.exec(s))) {
			mod.exports.push({ star: m[1] });
		} else if ((m = /^export (type )?\{([^}]*)\}(?: from ['"]([^'"]+)['"])?$/.exec(s))) {
			for (const sp of specifiers(m[2]))
				mod.exports.push({ ...sp, type: !!m[1] || sp.type, from: m[3] });
		} else if ((m = /^export default ([\w$]+)$/.exec(s))) {
			mod.exports.push({ name: m[1], as: 'default', type: false });
		} else if (
			(m =
				/^(export )?(?:declare )?(?:abstract )?(const|let|var|function|class|enum|namespace|interface|type) ([\w$]+)/.exec(
					s
				))
		) {
			const k = ['interface', 'type'].includes(m[2]) ? 'type' : 'value';
			kind(m[3], k);
			if (m[1]) mod.exports.push({ name: m[3], as: m[3], type: k === 'type', own: true });
		} else if (/^export /.test(s)) {
			throw new Error(`${relative(ROOT, file)}: unread export form "${s.slice(0, 80)}"`);
		}
	}
	return mod;
}

/** Whether `name` in `file` is a value or a type, following imports and re-exports. */
function kindOf(file, name, seen = new Set()) {
	const key = `${file}#${name}`;
	if (seen.has(key)) throw new Error(`${relative(ROOT, file)}: "${name}" re-exports itself`);
	seen.add(key);
	const mod = read(file);
	if (mod.local.has(name) && name !== 'default') return mod.local.get(name);
	const imported = mod.imports.get(name);
	if (imported) {
		if (imported.type) return 'type';
		return kindOf(resolveFile(file, imported.from), imported.name, seen);
	}
	const surface = exportsOf(file);
	if (surface.has(name)) return surface.get(name);
	throw new Error(`${relative(ROOT, file)}: cannot find "${name}"`);
}

const surfaces = new Map();

/** Every name `file` exports, mapped to `value` or `type`. */
function exportsOf(file) {
	if (surfaces.has(file)) return surfaces.get(file);
	const out = new Map();
	surfaces.set(file, out);
	const mod = read(file);
	for (const e of mod.exports) {
		if (e.star) {
			for (const [name, k] of exportsOf(resolveFile(file, e.star)))
				if (name !== 'default') out.set(name, k);
			continue;
		}
		let k;
		if (e.type) k = 'type';
		else if (e.own) k = mod.local.get(e.name);
		else if (e.from) k = kindOf(resolveFile(file, e.from), e.name);
		else k = kindOf(file, e.name);
		out.set(e.as, k);
	}
	return out;
}

/** The package's surface: each entry with types, its names sorted, each to its kind. */
function surfaceOf({ at, json }) {
	const api = {};
	for (const [entry, target] of Object.entries(json.exports ?? {})) {
		const types = typeof target === 'object' ? target.types : undefined;
		if (!types) continue;
		const file = join(at, types);
		if (!existsSync(file)) {
			fail(`${json.name} "${entry}": ${relative(ROOT, file)} is not built — run \`npm run build\``);
			continue;
		}
		const names = exportsOf(file);
		api[entry] = Object.fromEntries([...names].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
	}
	return api;
}

/** Every entry in `a` that `b` lacks, and `entry name (kind)` for every name in `a` that `b`
 *  lacks or holds as another kind. */
function missingFrom(a, b) {
	const out = [];
	for (const [entry, names] of Object.entries(a)) {
		if (!(entry in b)) out.push(`${entry} (the entry)`);
		for (const [name, k] of Object.entries(names))
			if (b[entry]?.[name] !== k) out.push(`${entry} ${name} (${k})`);
	}
	return out;
}

let checked = 0;
for (const pkg of packages()) {
	if (pkg.json.private || !pkg.json.exports || !Object.keys(pkg.json.exports).length) continue;
	const snapshot = join(pkg.at, 'api.json');
	let api;
	try {
		api = surfaceOf(pkg);
	} catch (e) {
		fail(`${pkg.json.name}: ${e.message}`);
		continue;
	}
	checked++;
	const text = `${JSON.stringify(api, null, '\t')}\n`;
	if (WRITE) {
		writeFileSync(snapshot, text);
		continue;
	}
	const at = relative(ROOT, snapshot);
	if (!existsSync(snapshot)) {
		fail(`${pkg.json.name}: no ${at} — \`${COMMAND}\` writes it`);
		continue;
	}
	const held = JSON.parse(readFileSync(snapshot, 'utf8'));
	const added = missingFrom(api, held);
	const removed = missingFrom(held, api);
	if (!added.length && !removed.length) continue;
	const lines = [
		...added.map((n) => `+ ${n}`),
		...removed.map((n) => `- ${n}`),
		`\`${COMMAND}\` rewrites ${at} once the change is meant`
	];
	fail(`${pkg.json.name}'s surface differs from ${at}:\n      ${lines.join('\n      ')}`);
}

report(
	'check:api',
	errors,
	WRITE
		? `check:api: wrote ${checked} snapshots`
		: `check:api: ${checked} packages match their api.json`
);
