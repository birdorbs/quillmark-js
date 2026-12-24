// The stylesheet contract a host leans on (THEMING.md). Run via `npm run check:style`, over
// `@quillmark/svelte`:
//
//   · No colour literal outside the two derivations, since one stays put when a host turns a dial
//     or the page goes dark. A declaration says why it is one with `/* mint: <reason> */` on it
//     or directly above it.
//   · The surfaces rank under a consumer's own CSS: no class, id or attribute of theirs weighs
//     outside `:where()`, and none declares a cascade layer (THEMING §"Your CSS beats ours").
//   · Every `--qm-*` dial a stylesheet consumes is documented in THEMING.md, and every `.qm-*`
//     class the doc promises is carried by something in `src/`.
//
// `--built <dirs…>` (`npm run check:bundle`, after `npm run build`) reads the other end: in a
// built consumer, every shipped rung the bundle reads is defined in that bundle, and no pole
// was lowered out of `light-dark()`. A side-effect stylesheet import carries no binding, so a
// bundler told that module is side-effect-free prunes it and the surface mounts unstyled.

import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import postcss from 'postcss';
import { ROOT, filesUnder, packages, report } from './workspace.mjs';

const THEMING = join(ROOT, 'packages', 'svelte', 'THEMING.md');
const LIB = join(ROOT, 'packages', 'svelte', 'src', 'lib');
const PRESET = join(LIB, 'preset');

/** The sheets where colours are minted. */
const DERIVATIONS = [join(LIB, 'core', 'theme.css'), join(PRESET, 'scale.css')];
/** The one preset sheet held to the surfaces' rank. */
const SHELL = join(PRESET, 'shell.css');
/** The prose leaf's interior, which ranks against ProseMirror's own unlayered sheet rather
 *  than against a consumer, and carries no class THEMING promises. */
const RANK_EXEMPT = join(LIB, 'core', 'codec', 'prose.css');
/** What a consumer is invited to aim a rule at, so every file drawing one answers to the
 *  rank rule (svelte/INVARIANTS §Styling for the form that satisfies it in a `<style>` block). */
const SURFACE_CONTRACT = ['qm-editor', 'qm-preview', 'qm-pane'];

/** A colour literal: hex, or a functional notation that names a colour space. */
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/;
/** The escape, with its reason. */
const MINT = /mint:\s*\S/;
/** A class in source, and never a dial: `--qm-space` carries `qm-space` after a dash too. */
const CLASS_IN_SRC = /(?<![-\w])qm-[\w-]+/g;

const errors = [];

/** A file's CSS and the file line its first line sits on: in `.svelte`, the `<style>` block's. */
function styleOf(text, file) {
	if (!file.endsWith('.svelte')) return { css: text, base: 1 };
	const block = text.match(/<style[^>]*>([\s\S]*?)<\/style>/);
	return block ? { css: block[1], base: text.slice(0, block.index).split('\n').length } : undefined;
}

/** `:where(…)` dropped and `:global(…)` unwrapped, parens counted so a nested group goes
 *  with its own wrapper. `:where` zeroes what it holds; `:global` is Svelte's compile-time
 *  marker, emitting its contents verbatim. What is left is everything that still weighs. */
function unwrap(sel) {
	let out = '';
	let i = 0;
	while (i < sel.length) {
		const isGlobal = sel.startsWith(':global(', i);
		if (isGlobal || sel.startsWith(':where(', i)) {
			const open = sel.indexOf('(', i);
			let depth = 0;
			let j = open;
			do {
				if (sel[j] === '(') depth++;
				else if (sel[j] === ')') depth--;
				j++;
			} while (j < sel.length && depth > 0);
			if (isGlobal) out += unwrap(sel.slice(open + 1, j - 1));
			i = j;
			continue;
		}
		out += sel[i++];
	}
	return out;
}

/** A class, id or attribute weighing outside `:where()` — the two columns a consumer's own
 *  class has to outrank. A pseudo-element weighs in the third, which any class already
 *  beats. */
function weighs(sel) {
	const bare = unwrap(sel)
		.replace(/::[\w-]+/g, '')
		.replace(/:(?:before|after|first-line|first-letter)\b/g, '');
	return /#[\w-]+|\.[\w-]+|\[[^\]]*\]|:[\w-]+/.test(bare);
}

// ── The bundle half ─────────────────────────────────────────────────────────────

if (process.argv.includes('--built')) {
	/** The built consumers in this workspace; CI adds the deploys laid from the tarball. */
	const bundles = [
		join(ROOT, 'packages/cli/dist/client'),
		join(ROOT, 'packages/harness/build'),
		...process.argv.slice(process.argv.indexOf('--built') + 1).map((a) => resolve(a))
	];
	const DEFINES = /(--[\w-]+)\s*:/g;
	const READS = /var\(\s*(--[\w-]+)/g;
	/** Block comments blanked, the one form CSS has: a `//` in a shipped sheet is a
	 *  `url(//…)` or a string, and a minified sheet is one line it would cut short. */
	const deblock = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

	const shipped = new Set();
	for (const { at } of packages())
		for (const file of filesUnder(join(at, 'dist'), /\.css$/, { skip: bundles }))
			for (const [, name] of deblock(readFileSync(file, 'utf8')).matchAll(DEFINES))
				shipped.add(name);

	if (!shipped.size)
		errors.push('packages/*/dist: no shipped stylesheet mints a rung — run `npm run build` first');

	let measured = 0;
	for (const bundle of bundles) {
		const where = relative(ROOT, bundle) || bundle;
		if (!existsSync(bundle)) {
			errors.push(`${where}: no such directory — run \`npm run build\` first`);
			continue;
		}
		// Every text asset: a bundler may inline a sheet into a chunk, and the paint loop
		// carries declarations as JS strings.
		const defined = new Set();
		const read = new Map();
		for (const file of filesUnder(bundle, /\.(css|js|html)$/)) {
			const raw = readFileSync(file, 'utf8');
			const text = file.endsWith('.css') ? deblock(raw) : raw;
			// A minifier targeting a browser older than `light-dark()` rewrites each pole as
			// two variables only a `color-scheme` declaration defines, and a rung stated at
			// `:root` resolves there to both colours at once (scripts/css-target.mjs).
			if (text.includes('--lightningcss-light'))
				errors.push(
					`${relative(ROOT, file)}: carries \`light-dark()\` lowered — ` +
						`build with \`cssTarget: CSS_TARGET\` (scripts/css-target.mjs)`
				);
			for (const [, name] of text.matchAll(DEFINES)) defined.add(name);
			for (const [, name] of text.matchAll(READS)) if (!read.has(name)) read.set(name, file);
		}
		for (const [name, file] of [...read].sort((a, b) => (a[0] < b[0] ? -1 : 1)))
			if (shipped.has(name) && !defined.has(name))
				errors.push(
					`${relative(ROOT, file)}: reads \`${name}\`, which nothing in ${where} defines — ` +
						`the stylesheet that mints it was pruned out of the bundle`
				);
		measured++;
	}

	report(
		'Bundle check',
		errors,
		`Bundle OK — ${measured} bundles resolve every shipped rung they read, of the ${shipped.size} the workspace mints.`
	);
	process.exit(0);
}

// ── The source half ─────────────────────────────────────────────────────────────

const consumed = new Set();
const sheets = filesUnder(LIB, /\.(svelte|css)$/);

for (const full of sheets) {
	const rel = relative(ROOT, full);
	const region = styleOf(readFileSync(full, 'utf8'), full);
	if (!region) continue;
	const root = postcss.parse(region.css, { from: full });
	/** A line of the parsed CSS, as a line of the file it came out of. */
	const at = (line) => `${rel}:${region.base - 1 + line}`;

	// A `mint:` comment excuses its own line and the one after it.
	const minted = new Set();
	root.walkComments(({ text, source }) => {
		if (MINT.test(text))
			for (let ln = source.start.line; ln <= source.end.line + 1; ln++) minted.add(ln);
	});
	root.walkDecls(({ prop, value, source }) => {
		for (const [, dial] of value.matchAll(/var\(\s*(--qm-[\w-]+)/g)) consumed.add(dial);
		if (DERIVATIONS.includes(full) || minted.has(source.start.line)) return;
		if (COLOR_LITERAL.test(value))
			errors.push(
				`${at(source.start.line)}: \`${prop}\` mints a colour — read a rung (svelte/INVARIANTS §Styling)`
			);
	});

	// An app's own page ranks by ordinary precedence, and the preset's recipes land on a
	// consumer's DOM where a rule of their own is aimed rather than incidental.
	if (full.startsWith(PRESET) && full !== SHELL) continue;
	if (/@layer\b/.test(region.css))
		errors.push(`${rel}: declares a cascade layer — the surfaces rank by specificity`);
	// Svelte scopes a component's own block, so only a contract class there is a consumer's to aim at.
	const whole = full.endsWith('.css') && full !== RANK_EXEMPT;
	root.walkRules((rule) => {
		// A `@keyframes` child states an offset rather than a selector.
		if (rule.parent.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
		for (const sel of rule.selectors)
			if (
				weighs(sel) &&
				(whole || [...sel.matchAll(CLASS_IN_SRC)].some(([c]) => SURFACE_CONTRACT.includes(c)))
			)
				errors.push(
					`${at(rule.source.start.line)}: \`${sel}\` weighs outside \`:where()\` — ` +
						`a consumer's own rule has to outrank it`
				);
	});
}

// ── The contract ─────────────────────────────────────────────────────────────────

const theming = readFileSync(THEMING, 'utf8');
const documented = new Set([...theming.matchAll(/`(--qm-[\w-]+)`/g)].map((m) => m[1]));
for (const t of [...consumed].filter((t) => !documented.has(t)).sort())
	errors.push(`THEMING.md: \`${t}\` consumed but undocumented`);

const classes = new Set(
	filesUnder(LIB, /\.(svelte|ts|css)$/).flatMap((full) =>
		[...readFileSync(full, 'utf8').matchAll(CLASS_IN_SRC)].map((m) => m[0])
	)
);
const promised = new Set([...theming.matchAll(/`\.(qm-[\w-]+)`/g)].map((m) => m[1]));
for (const c of [...promised].filter((c) => !classes.has(c)).sort())
	errors.push(`THEMING.md: \`.${c}\` promised but carried by nothing in src/`);

report(
	'Style check',
	errors,
	`Style OK — ${sheets.length} files, ${consumed.size} public dials, ${promised.size} contract classes.`
);
