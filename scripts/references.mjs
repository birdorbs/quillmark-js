// The engine's own reference pages, shipped in quillmark's `skill/reference/` so that
// `npx quillmark docs` prints them with no network, matched to the engine the bin runs.
// Zero deps.
//
// One source. The pages are quillmark.dev's, written once under `docs/quills/` in the
// quillmark repository, and copied here from the tag of the `@quillmark/wasm` release
// quillmark pins, never by hand: a release is cut from the pin, so the pages are that
// release's text rather than whatever the site shows today. Under each page's title a
// comment names the tag it came from, which the suite holds to the pin, and `--check`
// refetches the tag and compares every byte, so neither a moved pin nor an edit here passes
// CI.
//
// What changes on the way is only what a terminal cannot use: the site's front matter
// becomes the page's `# ` title, an aside becomes a bold lead, a link to another copied
// page stays relative, and any other link into the site's docs becomes its address on
// quillmark.dev. Code is never touched.
//
//   node scripts/references.mjs                 write the pages from the pinned tag
//   node scripts/references.mjs --check         refetch and compare; exit 1 on a difference
//   node scripts/references.mjs --from <repo>   read a quillmark checkout instead of fetching

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './workspace.mjs';

/** The pages copied, by their file name under `docs/quills/` in the quillmark repository. */
export const PAGES = ['quill-yaml-reference', 'typst-backend', 'acroform-backend'];

export const OUT = join(ROOT, 'packages/cli/skill/reference');
const REPO = 'birdorbs/quillmark';
const SITE = 'https://quillmark.dev';
/** The directory of `docs/` the site leaves on GitHub (its `web/scripts/sync.mjs`). */
const OFF_SITE = 'migrations';
const WASM = '@quillmark/wasm';

/** The engine release quillmark pins, as the quillmark repository tags it. */
export function pinnedTag() {
	const cli = JSON.parse(readFileSync(join(ROOT, 'packages/cli/package.json'), 'utf8'));
	const version = cli.dependencies?.[WASM];
	if (!/^\d+\.\d+\.\d+$/.test(version ?? ''))
		throw new Error(`packages/cli/package.json pins ${WASM} at "${version}", not an exact version`);
	return `v${version}`;
}

/** The line under a copied page's title: where it came from, and where to change it. */
export const stamp = (tag, name) =>
	`<!-- ${REPO} ${tag}, docs/quills/${name}.md, copied by scripts/references.mjs: change it there -->`;

/** A relative link target in `docs/quills/`, as the copied page writes it. */
function target(link, tag) {
	const [path, hash = ''] = link.split(/(?=#)/);
	const at = posix.normalize(posix.join('quills', path));
	const name = posix.basename(at, '.md');
	if (posix.dirname(at) === 'quills' && PAGES.includes(name)) return `${name}.md${hash}`;
	if (at.startsWith(`${OFF_SITE}/`))
		return `https://github.com/${REPO}/blob/${tag}/docs/${at}${hash}`;
	if (!/\.mdx?$/.test(at)) return `${SITE}/${at}${hash}`;
	return `${SITE}/${at.replace(/(^|\/)index\.mdx?$/, '$1').replace(/\.mdx?$/, '/')}${hash}`;
}

/** `line`'s links outside its code spans, rewritten by `target`. */
function links(line, tag) {
	return line
		.split(/(`+[^`]*`+)/)
		.map((part, i) =>
			i % 2 === 1
				? part
				: part.replace(
						/\]\((?![a-z][a-z0-9+.-]*:|#|\/)([^)\s]+)\)/gi,
						(_, link) => `](${target(link, tag)})`
					)
		)
		.join('');
}

/** The site's page `source` as the terminal prints it. */
export function transform(source, name, tag) {
	const front = /^---\n([\s\S]*?)\n---\n/.exec(source);
	if (front === null) throw new Error(`docs/quills/${name}.md: no front matter`);
	const title = /^title:\s*"?(.*?)"?\s*$/m.exec(front[1])?.[1];
	if (!title) throw new Error(`docs/quills/${name}.md: no title in its front matter`);

	const out = [`# ${title}`, '', stamp(tag, name)];
	let fence = null;
	let aside = null;
	for (const line of source.slice(front[0].length).replace(/^\n+/, '\n').split('\n')) {
		const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
		if (fence) {
			out.push(line);
			if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
			continue;
		}
		if (marker) {
			fence = marker;
			out.push(line);
			continue;
		}
		const open = /^:::(\w+)(?:\[(.*)\])?\s*$/.exec(line);
		if (open) {
			aside = `**${open[2] ?? open[1][0].toUpperCase() + open[1].slice(1)}.**`;
			continue;
		}
		if (line.trim() === ':::' && aside !== null) {
			if (aside !== '') throw new Error(`docs/quills/${name}.md: an empty aside`);
			aside = null;
			continue;
		}
		if (aside && line.trim() !== '') {
			out.push(`${aside} ${links(line, tag)}`);
			aside = '';
			continue;
		}
		out.push(links(line, tag));
	}
	if (fence || aside !== null) throw new Error(`docs/quills/${name}.md: an unclosed block`);
	return `${out.join('\n').trimEnd()}\n`;
}

/** Each page's source at `tag`, from a checkout or from GitHub. */
async function sources(tag, from) {
	const out = new Map();
	for (const name of PAGES) {
		const path = `docs/quills/${name}.md`;
		if (from !== undefined) {
			out.set(name, readFileSync(join(from, path), 'utf8'));
			continue;
		}
		const url = `https://raw.githubusercontent.com/${REPO}/${tag}/${path}`;
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${url}: ${res.status} ${res.statusText}`);
		out.set(name, await res.text());
	}
	return out;
}

/** The pages as they should stand, by file name. */
export async function expected({ tag = pinnedTag(), from } = {}) {
	const out = new Map();
	for (const [name, source] of await sources(tag, from))
		out.set(`${name}.md`, transform(source, name, tag));
	return out;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const args = process.argv.slice(2);
	const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : undefined;
	const tag = pinnedTag();
	const pages = await expected({ tag, from });
	if (args.includes('--check')) {
		const held = existsSync(OUT) ? readdirSync(OUT).sort() : [];
		const errors = [];
		for (const file of held)
			if (!pages.has(file)) errors.push(`${file}: not one of the copied pages`);
		for (const [file, text] of pages) {
			const at = join(OUT, file);
			if (!existsSync(at)) errors.push(`${file}: missing`);
			else if (readFileSync(at, 'utf8') !== text)
				errors.push(`${file}: differs from ${REPO} ${tag}`);
		}
		if (errors.length > 0) {
			for (const error of errors) console.error(`packages/cli/skill/reference/${error}`);
			console.error(`Run \`node scripts/references.mjs\` to copy them from ${REPO} ${tag}.`);
			process.exit(1);
		}
		console.log(`references: ${pages.size} pages match ${REPO} ${tag}`);
	} else {
		rmSync(OUT, { recursive: true, force: true });
		mkdirSync(OUT, { recursive: true });
		for (const [file, text] of pages) writeFileSync(join(OUT, file), text);
		console.log(`references: wrote ${pages.size} pages from ${REPO} ${tag}`);
	}
}
