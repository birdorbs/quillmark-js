// The dependency law. In a workspace an edge between siblings is one relative path away, so
// a gate holds them apart. Run via `npm run check:deps`.
//
//   1. The graph. A package reaches the siblings `ALLOWED` names and no other, by declared
//      dependency and by import both: an undeclared import resolves fine in a workspace.
//      `@quillmark/wasm` is external and above everything.
//   2. One wasm per process, since a handle one copy mints is foreign to another. A package a
//      consumer can import peers the artifact and never depends on it, at a `>=` floor and,
//      where a release breaks it, a `<` ceiling; the root `overrides` pins one exact version
//      inside every range.
//   3. A terminal, which nothing imports, bundles its copies: its dependencies on the artifact
//      and on siblings are exactly what it was developed against (cli/INVARIANTS §"One pin").
//   4. `/preview` stays free of editor weight: it reaches its own directory and the modules
//      directly in `core/`, never ProseMirror or an editor-side entry (svelte/INVARIANTS
//      §"`/preview` imports nothing editor-side").
//   5. The workspace is a layer over the surfaces: `visual/` and `preview/` reach nothing in
//      `workspace/` (svelte/INVARIANTS §"The workspace").
//   6. The lock resolves every platform an optional dependency offers. One pruned to the
//      platform that wrote it installs a rolldown with no native binary elsewhere, and npm
//      repairs nothing.

import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT, filesUnder, packages, report } from './workspace.mjs';

const CLIENT = ['@quillmark/svelte', '@quillmark/quiver', '@quillmark/fonts'];
const ALLOWED = {
	harness: [...CLIENT, '@quillmark/collab'],
	quillmark: CLIENT,
	'@quillmark/svelte': [],
	'@quillmark/quiver': [],
	'@quillmark/fonts': [],
	'@quillmark/collab': []
};
const WASM = '@quillmark/wasm';
const DEP_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

const errors = [];
const fail = (msg) => errors.push(msg);

const rootJson = (name) => JSON.parse(readFileSync(join(ROOT, name), 'utf8'));
const PACKAGES = packages();
const names = PACKAGES.map((p) => p.json.name);

/** Every specifier each source under `dir` names, tests and a stylesheet's `@import` included. */
const imports = (dir) =>
	filesUnder(dir, /\.(ts|js|svelte|css)$/, { names: ['dist', 'build'] }).flatMap((file) =>
		[...readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map(
			([, spec]) => ({ at: relative(ROOT, file), spec })
		)
	);

// ── The graph ───────────────────────────────────────────────────────────────────

for (const { dir, at, json } of PACKAGES) {
	const allowed = ALLOWED[json.name];
	if (!allowed) {
		fail(`packages/${dir}: \`${json.name}\` is not in the law — state its edges in check-deps.mjs`);
		continue;
	}
	const barred = names.filter((name) => name !== json.name && !allowed.includes(name));
	for (const field of DEP_FIELDS)
		for (const dep of barred)
			if (json[field]?.[dep])
				fail(
					`packages/${dir}/package.json: \`${field}.${dep}\` — \`${json.name}\` has no such edge`
				);
	for (const { at: file, spec } of imports(at))
		if (barred.some((dep) => spec === dep || spec.startsWith(`${dep}/`)))
			fail(`${file}: imports "${spec}" — \`${json.name}\` has no such edge`);
}

// ── The artifact ────────────────────────────────────────────────────────────────

const pin = rootJson('package.json').overrides[WASM] ?? '';
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(pin))
	fail(`package.json: \`overrides.${WASM}\` is \`${pin}\` — pin exactly one version`);

/** Whether release `a` is below `b`, prerelease tags aside. */
const below = (a, b) => a.split('-')[0].localeCompare(b.split('-')[0], 'en', { numeric: true }) < 0;

/** What a consumer can import: a bare `main`, or an exports map with a module subpath in it. */
const importable = (json) =>
	json.main !== undefined ||
	Object.keys(json.exports ?? {}).some((path) => path !== './package.json');

for (const { dir, json } of PACKAGES.filter(({ json }) => !json.private)) {
	const at = `packages/${dir}/package.json`;
	if (!importable(json)) {
		for (const [dep, range] of Object.entries(json.dependencies ?? {})) {
			const want =
				dep === WASM ? pin : PACKAGES.find((sibling) => sibling.json.name === dep)?.json.version;
			if (want !== undefined && range !== want)
				fail(
					`${at}: \`dependencies.${dep}\` is \`${range}\` — a terminal pins exactly \`${want}\``
				);
		}
		continue;
	}
	for (const field of DEP_FIELDS)
		if (field !== 'peerDependencies' && json[field]?.[WASM])
			fail(`${at}: \`${field}.${WASM}\` — the artifact is peered, never depended on`);
	const range = json.peerDependencies?.[WASM] ?? '';
	const [, floor, ceiling] =
		/^>=([\d.]+(?:-[\w.]+)?)(?: <([\d.]+(?:-[\w.]+)?))?$/.exec(range) ?? [];
	if (!floor)
		fail(`${at}: \`peerDependencies.${WASM}\` is \`${range}\` — write \`>=x.y.z [<x.y.z]\``);
	else if (below(pin, floor) || (ceiling && !below(pin, ceiling)))
		fail(`${at}: the root pin \`${pin}\` is outside this package's range \`${range}\``);
}

// ── The layers in `@quillmark/svelte` ───────────────────────────────────────────

const LIB = join(ROOT, 'packages', 'svelte', 'src', 'lib');
const SELF = '@quillmark/svelte';
/** Every entry but `./preview` is editor-side, a new one the moment it is exported. */
const editorSide = Object.keys(PACKAGES.find((p) => p.json.name === SELF).json.exports)
	.filter((entry) => entry !== './preview')
	.map((entry) => entry.replace(/^\./, SELF));
const preview = imports(join(LIB, 'preview'));
for (const { at, spec } of preview)
	if (
		spec.startsWith('prosemirror-') ||
		editorSide.includes(spec) ||
		(spec.startsWith('.') && !/^\.\/|^\.\.\/core\/[\w.-]+$/.test(spec))
	)
		fail(`${at}: imports "${spec}" — /preview stays free of editor weight`);
for (const { at, spec } of [...preview, ...imports(join(LIB, 'visual'))])
	if (/^\..*\/workspace(\/|$)/.test(spec))
		fail(`${at}: imports "${spec}" — a surface never imports the workspace`);

// ── The lock's platforms ────────────────────────────────────────────────────────

const locked = Object.entries(rootJson('package-lock.json').packages);
const resolved = new Set(locked.map(([path]) => path.split('node_modules/').pop()));
for (const [path, entry] of locked)
	for (const name of Object.keys(entry.optionalDependencies ?? {}))
		if (!resolved.has(name))
			fail(
				`package-lock.json: \`${path || '.'}\` names optional \`${name}\` with no entry — the lock was pruned to one platform; delete it and resolve it fresh`
			);

report(
	'Dependency law check',
	errors,
	`Dependency law OK — ${PACKAGES.length} packages, ${WASM} pinned at ${pin}, ${preview.length} imports in /preview.`
);
