// What the docs claim against what the tree holds, and where a design doc may live. Run via
// `npm run check:docs`.
//
//   · A `<DOC> §<Section>` pointer resolves, from any source, script or doc: the heading it
//     names is renamed in one place and cited from packages nothing else reads. A section is a
//     heading or a rule's bold lead. A bare name is the citing package's own file, then the one
//     file in the workspace that carries it; a name several packages carry, as every
//     `INVARIANTS` does, is qualified (`quiver/INVARIANTS §…`) from outside its package. A
//     `quillmark/` qualifier is the sibling repository's, and passes.
//   · A relative link in a doc resolves. The pages copied from quillmark.dev are outside it,
//     their Markdown samples being links to nothing.
//   · Every published package keeps its rules in `prose/INVARIANTS.md`, and no other design doc
//     stands beside it, a level up, or at the root's `prose/`.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { ROOT, filesUnder, packages, report } from './workspace.mjs';

/** The sibling repo's qualifier: a pointer under it names a doc this tree does not hold. */
const SIBLING = 'quillmark';
const PACKAGES = packages().map((p) => p.dir);

/** `<DOC> §<Section>`, quoted or bare, with an optional `.md` on the name and an optional
 *  `<package>/` before it. Stops at the first character no heading can carry, so a
 *  reference running on into prose is caught by the word-prefix test rather than here. */
const POINTER = new RegExp(
	`(?:\\b(${[...PACKAGES, SIBLING].join('|')})/)?\\b([A-Z][A-Z_]{2,})(?:\\.md)?\\s*§\\s*(?:"([^"]+)"|([A-Za-z][\\w ;-]*))`,
	'g'
);

const SCANNED = /\.(ts|svelte|css|mjs|md)$/;
const SKIP = ['dist', 'build', 'site', 'static'];

/** A heading or a reference as comparable words: unstyled, unpunctuated, lowercase. */
const words = (text) =>
	text
		.toLowerCase()
		.replace(/[`*"]/g, '')
		.split(/[\s—–-]+/)
		.map((w) => w.replace(/[^\w']+$/, ''))
		.filter(Boolean);

/** True when one word list is a prefix of the other: a reference may name a heading's
 *  opening words, or run on into the sentence around it. */
function aligns(a, b) {
	const [short, long] = a.length <= b.length ? [a, b] : [b, a];
	return short.every((w, i) => w === long[i]);
}

/** The package a repo-relative path sits in, or `null` outside `packages/`. */
const packageOf = (rel) => rel.match(/^packages\/([^/]+)\//)?.[1] ?? null;

const errors = [];
const files = filesUnder(ROOT, SCANNED, { names: SKIP });

/** Each doc's sections, as word lists: its headings, and the bold lead a rule opens on. */
const docs = files
	.filter((f) => f.endsWith('.md'))
	.map((abs) => {
		const rel = relative(ROOT, abs);
		const text = readFileSync(abs, 'utf8');
		const sections = [
			...text.matchAll(/^#+\s+(.+)$/gm),
			...text.matchAll(/^(?:- )?\*\*(.+?)\*\*/gm)
		].map((m) => words(m[1]));
		return { name: basename(abs, '.md'), rel, pkg: packageOf(rel), sections };
	});

/** The one doc a pointer names, or the reason it names none. */
function resolve(doc, qualifier, from) {
	const named = docs.filter((d) => d.name === doc);
	if (!named.length) return `\`${doc} §…\` — no such doc in this workspace`;
	const scope = qualifier ?? from;
	const scoped = scope ? named.filter((d) => d.pkg === scope) : [];
	if (qualifier && !scoped.length)
		return `\`${qualifier}/${doc} §…\` — ${qualifier} carries no ${doc}.md`;
	const candidates = scoped.length ? scoped : named;
	if (candidates.length > 1)
		return (
			`\`${doc} §…\` names ${candidates.length} files (${candidates.map((d) => d.rel).join(', ')}); ` +
			`qualify it with the package, as \`<package>/${doc} §…\``
		);
	return candidates[0];
}

/** A relative markdown link target, anchor stripped. */
const REL_LINK = /\]\((?!https?:|#|mailto:)([^)\s#]+)/g;
const COPIED = 'packages/cli/skill/reference/';

for (const { rel } of docs.filter(({ rel }) => !rel.startsWith(COPIED)))
	for (const [, target] of readFileSync(join(ROOT, rel), 'utf8').matchAll(REL_LINK))
		if (!existsSync(join(ROOT, dirname(rel), target)))
			errors.push(`${rel}: link target \`${target}\` does not resolve`);

const PAGE = 'INVARIANTS.md';
if (existsSync(join(ROOT, 'prose'))) errors.push('prose/: a rule lives in its package');
for (const { dir, at, json } of packages()) {
	const prose = existsSync(join(at, 'prose')) ? readdirSync(join(at, 'prose')) : [];
	if (!json.private && !prose.includes(PAGE)) errors.push(`packages/${dir}: no prose/${PAGE}`);
	const kept = ['README.md', 'CHANGELOG.md', ...(json.files ?? [])];
	const stray = [
		...prose.filter((name) => name !== PAGE).map((name) => `prose/${name}`),
		...readdirSync(at).filter((name) => name.endsWith('.md') && !kept.includes(name))
	];
	for (const name of stray) errors.push(`packages/${dir}/${name}: a rule goes in prose/${PAGE}`);
}

let pointers = 0;
for (const abs of files) {
	const rel = relative(ROOT, abs);
	readFileSync(abs, 'utf8')
		.split('\n')
		.forEach((line, i) => {
			for (const [, qualifier, doc, quoted, bare] of line.matchAll(POINTER)) {
				if (qualifier === SIBLING) continue;
				const target = resolve(doc, qualifier, packageOf(rel));
				if (typeof target === 'string') {
					errors.push(`${rel}:${i + 1}: ${target}`);
					continue;
				}
				pointers++;
				const ref = words(quoted ?? bare);
				if (!target.sections.some((h) => aligns(ref, h)))
					errors.push(
						`${rel}:${i + 1}: ${target.rel} has no section \`${(quoted ?? bare).trim()}\``
					);
			}
		});
}

report(
	'Docs check',
	errors,
	`Docs OK — ${pointers} section pointers resolved across ${docs.length} docs.`
);
