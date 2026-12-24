// The scale, from where it is minted to what a consumer is served. A stylesheet reads a rung
// and does not mint a value (svelte/INVARIANTS §Styling); the scopes differ only in which
// prefix they read and which file mints it. The axes are in `AXES`.
//
// A declaration mints anyway by saying why: `/* mint: <reason> */` on it or directly above it.
// The reason is the mechanism, a bare marker being a suppression.
//
// Beside the axes:
//
//   · A private rung is defined only in its scope's derivation, `mint:` or no.
//   · The surfaces rank under a consumer's own CSS: no class, id or attribute of theirs weighs
//     outside `:where()`, and none declares a cascade layer (THEMING §"Your CSS beats ours").
//   · Every `--qm-*` dial a surface consumes is documented in THEMING.md, and every `.qm-*`
//     class the doc promises is carried by something in `src/`.
//   · A surface draws no class the preset recipes for a host.
//
// `--built <dirs…>` (`npm run check:bundle`, after `npm run build`) reads the other end: in a
// built consumer, every shipped rung the bundle reads is defined in that bundle, and no pole
// was lowered out of `light-dark()`. A side-effect stylesheet import carries no binding, so a
// bundler told that module is side-effect-free prunes it and the surface mounts unstyled.
//
// Outside it: a declaration in `.ts`, a value's shape past its axis, and the shadow, pole and
// cross-scope rules.

import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import postcss from 'postcss';
import { ROOT, decomment, filesUnder, packages, report } from './workspace.mjs';

const THEMING = join(ROOT, 'packages', 'svelte', 'THEMING.md');

/** The closed scales, each with the tree that reads it and the one file that mints it.
 *  `census` marks the scopes the THEMING.md contract is measured over, `surface` the one the
 *  rank rule runs over, `zero` a sheet outside it held to the same rank, and `exclude` a
 *  nested tree that is a scope of its own or generated. */
const SCOPES = [
	{
		dir: 'packages/svelte/src/lib',
		exclude: ['packages/svelte/src/lib/preset'],
		prefix: '--_qm-',
		derivation: 'packages/svelte/src/lib/core/theme.css',
		doc: 'svelte/INVARIANTS §Styling',
		census: true,
		surface: true
	},
	{
		dir: 'packages/svelte/src/lib/preset',
		prefix: '--qmh-',
		derivation: 'packages/svelte/src/lib/preset/scale.css',
		doc: 'THEMING §"Match ours"',
		census: true,
		zero: ['packages/svelte/src/lib/preset/shell.css']
	},
	{
		dir: 'packages/harness/src/routes',
		prefix: '--pg-',
		derivation: 'packages/harness/src/routes/harness.css',
		doc: 'svelte/INVARIANTS §Styling'
	},
	{
		dir: 'packages/cli/client',
		// The dev server's packed quiver, which is generated and gitignored.
		exclude: ['packages/cli/client/public'],
		prefix: '--st-',
		derivation: 'packages/cli/client/main.css',
		doc: 'svelte/INVARIANTS §Styling'
	}
];

/** The prose leaf's interior, which ranks against ProseMirror's own unlayered sheet rather
 *  than against a consumer, and carries no class THEMING promises. */
const RANK_EXEMPT = ['packages/svelte/src/lib/core/codec/prose.css'];
/** What a consumer is invited to aim a rule at, so every file drawing one answers to the
 *  rank rule (svelte/INVARIANTS §Styling for the form that satisfies it in a `<style>` block). */
const SURFACE_CONTRACT = ['qm-editor', 'qm-preview', 'qm-pane'];

/** A colour literal: hex, or a functional notation that names a colour space. */
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/;
/** A length literal, for the axes whose values are sizes. Rhythm keeps its own narrower
 *  shape (`px|rem`); type and stroke count `em` too. */
const LENGTH_LITERAL = /\b\d*\.?\d+(px|rem|em)\b/;
/** The escape, with its reason. */
const MINT = /mint:\s*\S/;
/** A class in source, and never a dial: `--qm-space` carries `qm-space` after a dash too.
 *  Sources are read `decomment`ed: a `qm-` name a comment mentions is prose about a class,
 *  not a class drawn. */
const CLASS_IN_SRC = /(?<![-\w])qm-[\w-]+/g;

// `literal` forbids a pattern, `allowBare` requires a rung or one of the bare values it names,
// and `only` requires one of a fixed set, a rung being no escape.
const AXES = [
	{
		props: /^(border(-[\w-]+)?-radius|gap|row-gap|column-gap|(padding|margin)(-[\w-]+)?)$/,
		literal: /\b\d*\.?\d+(px|rem)\b/,
		rung: '`var(--_qm-space-…)` / `var(--_qm-radius…)`'
	},
	{
		// Shorthands included: `border-left: 2px solid var(--_qm-border)` reads a colour rung.
		props: /^border(-(top|right|bottom|left))?(-width)?$/,
		literal: LENGTH_LITERAL,
		rung: '`var(--_qm-border-width)`'
	},
	{ props: /^font-size$/, literal: LENGTH_LITERAL, rung: '`var(--_qm-text-…)`' },
	{
		props: /^font-weight$/,
		literal: /\b(\d{3}|bold|bolder|lighter|normal)\b/,
		rung: '`var(--_qm-weight-…)`'
	},
	{
		// `1` is a line box collapsed onto its content, structural like `opacity: 0`.
		props: /^line-height$/,
		allowBare: /^1$/,
		rung: '`var(--_qm-leading-…)`'
	},
	{
		props: /^font-family$/,
		allowBare: /^(inherit|initial|unset|revert)$/,
		rung: '`var(--_qm-font)` / `var(--_qm-font-mono)`'
	},
	{
		// `font: 600 12px/1.2 var(--_qm-font)` names a rung and still mints a size and a leading.
		props: /^font$/,
		only: /^(inherit|initial|unset|revert)$/,
		fix: 'defer with `font: inherit` and read the rungs as longhands after it'
	},
	{ props: /^opacity$/, allowBare: /^[01]$/, rung: '`var(--_qm-opacity-…)`' },
	{
		props:
			/^(color|fill|stroke|background|border|outline|box-shadow|text-shadow|backdrop-filter|-webkit-backdrop-filter)(-[\w-]+)?$/,
		literal: COLOR_LITERAL,
		rung: '`var(--_qm-…)`'
	},
	{
		props: /^(transition|animation)(-(duration|delay))?$/,
		literal: /\b\d*\.?\d+m?s\b/,
		rung: '`var(--_qm-duration-…)`'
	},
	{
		// The keyword is forbidden rather than a rung required, since the duration beside it
		// reads one. The lookbehind keeps `--_qm-ease-arrive` from matching.
		props: /^(transition|animation)(-timing-function)?$/,
		literal: /(?<![-\w])(ease|linear|cubic-bezier|steps|step-(start|end))\b/,
		rung: '`var(--_qm-ease-…)`'
	},
	{
		// `all` animates whatever a later edit adds to either rest state.
		props: /^(transition|transition-property)$/,
		literal: /\ball\b/,
		lead: 'animates an open set',
		fix: 'name the properties that differ between the two rest states'
	}
];

const errors = [];

/** A scope's own tree, its nested scopes cut out. */
const under = (scope, ext) =>
	filesUnder(join(ROOT, scope.dir), ext, {
		skip: (scope.exclude ?? []).map((d) => join(ROOT, d))
	});

/** A scope's stylesheets: `.css` files and `.svelte` style blocks, tests excluded. `.ts`
 *  carries declarations in strings and is outside this gate; what a paint loop mints is
 *  review's. */
const sheets = (scope) =>
	under(scope, /\.(svelte|css)$/).filter((f) => !/\.(spec|test)\.(svelte|css)$/.test(f));

/** A file's CSS and the file line its first line sits on, so a finding points where the
 *  declaration is. In `.svelte` that is the `<style>` block; script and markup literals are
 *  none of a style gate's business. */
function styleOf(text, file) {
	if (!file.endsWith('.svelte')) return { css: text, base: 1 };
	const block = text.match(/<style[^>]*>([\s\S]*?)<\/style>/);
	return block ? { css: block[1], base: text.slice(0, block.index).split('\n').length } : undefined;
}

/** The lines a `mint:` comment excuses: its own, and the one after it, so the escape reads
 *  the same written beside a declaration or above it. */
function mintedLines(root) {
	const out = new Set();
	root.walkComments((c) => {
		if (!MINT.test(c.text)) return;
		const { start, end } = c.source;
		for (let ln = start.line; ln <= end.line + 1; ln++) out.add(ln);
	});
	return out;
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

/** Every selector a rule states, at the line it sits on. A `@keyframes` child states an
 *  offset rather than a selector, so its rules are skipped. */
function* selectorsOf(root) {
	const rules = [];
	root.walkRules((rule) => {
		if (rule.parent.type !== 'atrule' || !/keyframes$/i.test(rule.parent.name)) rules.push(rule);
	});
	for (const rule of rules)
		for (const sel of rule.selectors) yield { sel, line: rule.source.start.line };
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
let mints = 0;
let scanned = 0;

for (const scope of SCOPES) {
	// An app reads two scales: the preset's, which is most of what it draws with, and its
	// own for what it adds on top. The package and the preset each read one.
	const reads = /^--(_qm|qmh)-$/.test(scope.prefix) ? [scope.prefix] : [scope.prefix, '--qmh-'];
	const READS_RUNG = new RegExp(`var\\((${reads.join('|')})`);
	const PRIVATE_DEF = new RegExp(`^${scope.prefix}[\\w-]+$`);
	// The axis table names the package's rungs; elsewhere the same families sit under the
	// prefix that scope draws with.
	const hint = (text) =>
		scope.prefix === '--_qm-' ? text : text.replaceAll('--_qm-', reads.at(-1));

	for (const full of sheets(scope)) {
		const rel = relative(ROOT, full);
		const region = styleOf(readFileSync(full, 'utf8'), full);
		if (!region) continue;
		const root = postcss.parse(region.css, { from: full });
		scanned++;
		const minted = mintedLines(root);
		const derivation = rel === scope.derivation;
		/** A line of the parsed CSS, as a line of the file it came out of. */
		const at = (line) => region.base - 1 + line;

		root.walkDecls((decl) => {
			const ln = at(decl.source.start.line);
			const excused = minted.has(decl.source.start.line);
			if (scope.census)
				for (const [, d] of decl.value.matchAll(/var\(\s*(--qm-[\w-]+)/g)) consumed.add(d);

			if (!derivation && PRIVATE_DEF.test(decl.prop)) {
				errors.push(
					`${rel}:${ln}: defines \`${decl.prop}\` — the scale is minted only in ${scope.derivation}`
				);
				return;
			}
			if (excused) mints++;
			if (derivation || excused) return;

			for (const axis of AXES) {
				if (!axis.props.test(decl.prop)) continue;
				const bad = axis.literal
					? axis.literal.test(decl.value)
					: axis.only
						? !axis.only.test(decl.value.trim())
						: !READS_RUNG.test(decl.value) && !axis.allowBare.test(decl.value.trim());
				if (bad)
					errors.push(
						`${rel}:${ln}: \`${decl.prop}\` ${axis.lead ?? 'mints a literal'} — ` +
							`${axis.fix ?? `read a ${hint(axis.rung)} rung`} (${scope.doc})`
					);
			}
		});

		// ── Rank ────────────────────────────────────────────────────────────────────
		// The surfaces, and the preset sheets drawn at zero: an app's own page ranks by
		// ordinary precedence, and the preset's recipes land on a consumer's DOM where a rule
		// of their own is aimed rather than incidental.
		if (scope.zero?.includes(rel)) {
			for (const { sel, line } of selectorsOf(root))
				if (weighs(sel))
					errors.push(
						`${rel}:${at(line)}: \`${sel}\` weighs outside \`:where()\` — this sheet ranks at zero (THEMING §"The shell, if you are building a tool")`
					);
			continue;
		}
		if (!scope.surface) continue;
		if (/@layer\b/.test(region.css))
			errors.push(
				`${rel}: declares a cascade layer — the surfaces rank by specificity, not by layer`
			);
		const contract = full.endsWith('.css') && !RANK_EXEMPT.includes(rel);
		for (const { sel, line } of selectorsOf(root)) {
			if (!weighs(sel)) continue;
			if (contract)
				errors.push(
					`${rel}:${at(line)}: \`${sel}\` weighs outside \`:where()\` — a consumer's own rule has to outrank it`
				);
			else if ([...sel.matchAll(CLASS_IN_SRC)].some((m) => SURFACE_CONTRACT.includes(m[0])))
				errors.push(
					`${rel}:${at(line)}: \`${sel}\` weighs on a surface's contract class — ` +
						`wrap it \`:global(:where(…))\` so a consumer's own rule wins`
				);
		}
	}
}

// ── The contract ─────────────────────────────────────────────────────────────────

const theming = readFileSync(THEMING, 'utf8');
const documented = new Set([...theming.matchAll(/`(--qm-[\w-]+)`/g)].map((m) => m[1]));
for (const t of [...consumed].filter((t) => !documented.has(t)).sort())
	errors.push(`THEMING.md: \`${t}\` consumed but undocumented`);

const classes = new Set();
for (const scope of SCOPES.filter((s) => s.census))
	for (const full of under(scope, /\.(svelte|ts|css)$/))
		for (const m of readFileSync(full, 'utf8').matchAll(CLASS_IN_SRC)) classes.add(m[0]);

const promised = new Set([...theming.matchAll(/`\.(qm-[\w-]+)`/g)].map((m) => m[1]));
for (const c of [...promised].filter((c) => !classes.has(c)).sort())
	errors.push(`THEMING.md: \`.${c}\` promised but carried by nothing in src/`);
for (const c of SURFACE_CONTRACT.filter((c) => !promised.has(c)))
	errors.push(`THEMING.md: \`.${c}\` is held at zero rank but not promised — settle which`);

// ── One name, one thing ──────────────────────────────────────────────────────────
// The preset's recipes and the surfaces' chrome share one document and one `qm-` prefix, so
// chrome wearing a recipe's name takes that recipe in silence, each file right on its own.

const recipes = new Set();
for (const scope of SCOPES.filter((s) => s.prefix === '--qmh-'))
	for (const full of under(scope, /\.css$/)) {
		for (const { sel } of selectorsOf(postcss.parse(readFileSync(full, 'utf8'), { from: full })))
			for (const m of sel.matchAll(CLASS_IN_SRC)) recipes.add(m[0]);
	}
for (const scope of SCOPES.filter((s) => s.surface))
	for (const full of under(scope, /\.(svelte|ts|css)$/)) {
		const worn = new Set(
			[...decomment(readFileSync(full, 'utf8')).matchAll(CLASS_IN_SRC)]
				.map((m) => m[0])
				.filter((c) => recipes.has(c) && !SURFACE_CONTRACT.includes(c))
		);
		for (const c of [...worn].sort())
			errors.push(
				`${relative(ROOT, full)}: draws \`.${c}\`, which the preset recipes for a host — ` +
					`name the chrome's own (THEMING §"The shell")`
			);
	}

report(
	'Style check',
	errors,
	`Style OK — ${scanned} sheets over ${SCOPES.length} scopes, ${consumed.size} public dials, ` +
		`${promised.size} contract classes` +
		`, ${mints} minted on purpose.`
);
