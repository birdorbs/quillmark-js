// The Svelte 4 idioms Svelte 5 names a successor to and still compiles in silence
// (svelte/INVARIANTS §"Core vs chrome"), read as text over every package that depends on
// `svelte`. The compiler refuses or warns of the rest, and `npm run check` fails on a warning.
// Run via `npm run check:svelte`.

import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { ROOT, blank, decomment, filesUnder, packages, report } from './workspace.mjs';

const COMPONENT = /\.svelte$/;

/** Each form, what to write instead, and the files it is looked for in. */
const RULES = [
	[/\bcreateEventDispatcher\b/g, 'a callback prop'],
	[/['"]svelte\/store['"]/g, 'runes: `$state`, `$derived`, a class with reactive fields'],
	[/['"]svelte\/legacy['"]/g, 'the rune or snippet the shim stands in for'],
	// The framework-free cores are `.ts` and keep their own listeners.
	[
		/\b(document|window)\.addEventListener\b/g,
		'`<svelte:document>` / `<svelte:window>`',
		COMPONENT
	],
	[
		/\$state(\.raw)?\s*(<[^;]{0,200}?>)?\s*\(\s*new\s+(Map|Set)\b/g,
		'`SvelteMap` / `SvelteSet` from `svelte/reactivity`',
		/\.svelte(\.[jt]s)?$/
	],
	// A consumer's bundler compiles the library and need not define it; an app's own does.
	[/\bimport\.meta\.env\b/g, '`esm-env`', /^packages\/svelte\/src\/lib\//]
];
/** The forms a component's markup alone can hold: a `class: name` destructuring is no directive. */
const MARKUP_RULES = [
	[/(?<=\s)class:(?=[\w$])/g, "the `class` attribute's object or array form"],
	[/(?<=\s)use:(?=[\w$])/g, '`{@attach}`'],
	[/(?<=\s)let:(?=[\w$])/g, 'a snippet prop with parameters'],
	[/<svelte:fragment\b/g, 'a snippet']
];

const errors = [];
let read = 0;
const look = (rel, text, rules) => {
	for (const [re, form, files] of rules)
		if (!files || files.test(rel))
			for (const m of text.matchAll(re))
				errors.push(
					`${rel}:${text.slice(0, m.index).split('\n').length}: \`${m[0]}\` — write ${form}`
				);
};

for (const { at, json } of packages()) {
	if (!json.dependencies?.svelte && !json.devDependencies?.svelte) continue;
	for (const file of filesUnder(at, /\.(svelte|[cm]?[jt]s)$/, {
		names: ['dist', 'build', 'public', 'static']
	})) {
		read++;
		const rel = relative(ROOT, file);
		const code = decomment(readFileSync(file, 'utf8'));
		look(rel, code, RULES);
		if (COMPONENT.test(rel))
			look(rel, blank(code, /<(script|style)\b[\s\S]*?<\/\1>/g), MARKUP_RULES);
	}
}

report('Svelte 5 check', errors, `Svelte 5 OK — ${read} files, none in a Svelte 4 form.`);
