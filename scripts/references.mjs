// quillmark.dev's pages for building a quill and running the app, shipped in quillmark's
// `skill/reference/` so that `npx quillmark docs` prints them with no network. Zero deps.
//
// One source. The pages are written once under `docs/` in the quillmark repository and
// copied here from a commit of its `main`, never by hand. Preparing a quillmark release runs
// this script, so each release carries the site's text as it stood when the release was cut.
// Under each page's title a comment names the commit it came from, and `--check` refetches
// that commit and compares every byte, so an edit here never passes CI.
//
// What changes on the way is only what a terminal cannot use: the front matter becomes the
// page's `# ` title and its description a quote under it, an aside becomes a bold lead, a tab
// a bold label, a link to another copied page stays relative, and any other link into the
// site's docs becomes its address on quillmark.dev. Code is never touched.
//
//   node scripts/references.mjs                 write the pages from quillmark's main
//   node scripts/references.mjs --check         refetch the stamped commit and compare
//   node scripts/references.mjs --from <repo>   read a quillmark checkout at its HEAD instead

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './workspace.mjs';

/** The pages copied: the name `docs` prints each under, and its path under `docs/`. */
export const PAGES = {
	'creating-quills': 'quills/creating-quills.md',
	'wrapping-typst-templates': 'quills/wrapping-typst-templates.md',
	'typst-backend': 'quills/typst-backend.md',
	'acroform-backend': 'quills/acroform-backend.md',
	'quill-yaml-reference': 'quills/quill-yaml-reference.md',
	'editor-regions': 'quills/editor-regions.md',
	versioning: 'quills/versioning.md',
	'markdown-syntax': 'authoring/markdown-syntax.md',
	'card-yaml': 'authoring/card-yaml.md',
	'diagnostic-codes': 'reference/diagnostic-codes.md',
	app: 'app/index.md',
	'app-deploy': 'app/deploy.mdx',
	'app-api': 'app/api.md',
	'app-config': 'app/config.md'
};

export const OUT = join(ROOT, 'packages/cli/skill/reference');
const REPO = 'birdorbs/quillmark';
const SITE = 'https://quillmark.dev';
/** The directory of `docs/` the site leaves on GitHub (its `web/scripts/sync.mjs`). */
const OFF_SITE = 'migrations';

const STAMP =
	/^<!-- birdorbs\/quillmark ([0-9a-f]{40}), docs\/\S+, copied by scripts\/references\.mjs: change it there -->$/;

/** The line under a copied page's title: where it came from, and where to change it. */
export const stamp = (commit, name) =>
	`<!-- ${REPO} ${commit}, docs/${PAGES[name]}, copied by scripts/references.mjs: change it there -->`;

/** The one commit the copied pages are stamped with. */
export function stampedCommit() {
	const commits = new Set(
		Object.keys(PAGES).map((name) => {
			const at = join(OUT, `${name}.md`);
			const line = existsSync(at) ? readFileSync(at, 'utf8').split('\n')[2] : '';
			const commit = STAMP.exec(line ?? '')?.[1];
			if (!commit)
				throw new Error(`packages/cli/skill/reference/${name}.md: no stamp under its title`);
			return commit;
		})
	);
	if (commits.size !== 1)
		throw new Error(`the copied pages name ${commits.size} commits: ${[...commits].join(', ')}`);
	return [...commits][0];
}

const byPath = new Map(Object.entries(PAGES).map(([name, path]) => [path, name]));

/** A relative link target in the page at `from`, as the copied page writes it. */
function target(link, from, commit) {
	const [path, hash = ''] = link.split(/(?=#)/);
	const at = posix.normalize(posix.join(posix.dirname(from), path));
	if (byPath.has(at)) return `${byPath.get(at)}.md${hash}`;
	if (at.startsWith(`${OFF_SITE}/`))
		return `https://github.com/${REPO}/blob/${commit}/docs/${at}${hash}`;
	if (!/\.mdx?$/.test(at)) return `${SITE}/${at}${hash}`;
	return `${SITE}/${at.replace(/(^|\/)index\.mdx?$/, '$1').replace(/\.mdx?$/, '/')}${hash}`;
}

/** `line`'s links outside its code spans, rewritten by `target`. */
function links(line, from, commit) {
	return line
		.split(/(`+[^`]*`+)/)
		.map((part, i) =>
			i % 2 === 1
				? part
				: part.replace(
						/\]\((?![a-z][a-z0-9+.-]*:|#|\/)([^)\s]+)\)/gi,
						(_, link) => `](${target(link, from, commit)})`
					)
		)
		.join('');
}

/** A front matter value, unquoted. */
function value(front, key) {
	const raw = new RegExp(`^${key}:\\s*(.*?)\\s*$`, 'm').exec(front)?.[1];
	if (raw === undefined || raw === '') return undefined;
	if (raw.startsWith('"')) return JSON.parse(raw);
	if (raw.startsWith("'")) return raw.slice(1, -1).replaceAll("''", "'");
	return raw;
}

/** The site's page `source` as the terminal prints it. */
export function transform(source, name, commit) {
	const path = PAGES[name];
	const front = /^---\n([\s\S]*?)\n---\n/.exec(source);
	if (front === null) throw new Error(`docs/${path}: no front matter`);
	const title = value(front[1], 'title');
	if (!title) throw new Error(`docs/${path}: no title in its front matter`);
	const description = value(front[1], 'description');

	const out = [`# ${title}`, '', stamp(commit, name)];
	if (description) out.push('', `> ${description}`);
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
			if (aside !== '') throw new Error(`docs/${path}: an empty aside`);
			aside = null;
			continue;
		}
		if (aside && line.trim() !== '') {
			out.push(`${aside} ${links(line, path, commit)}`);
			aside = '';
			continue;
		}
		if (
			/^import .* from '[^']*';?$/.test(line) ||
			/^<\/?Tabs>$/.test(line) ||
			line === '</TabItem>'
		)
			continue;
		const tab = /^<TabItem label="([^"]*)">$/.exec(line);
		if (tab) {
			out.push(`**${tab[1]}**`);
			continue;
		}
		if (/^\s*<\/?[A-Z]/.test(line))
			throw new Error(`docs/${path}: a component a terminal cannot print: ${line.trim()}`);
		out.push(links(line, path, commit));
	}
	if (fence || aside !== null) throw new Error(`docs/${path}: an unclosed block`);
	return `${out
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trimEnd()}\n`;
}

/** The commit `main` names, from a checkout's HEAD or from GitHub. */
async function head(from) {
	if (from !== undefined)
		return execFileSync('git', ['-C', from, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
	const url = `https://api.github.com/repos/${REPO}/commits/main`;
	const res = await fetch(url, { headers: { accept: 'application/vnd.github.sha' } });
	if (!res.ok) throw new Error(`${url}: ${res.status} ${res.statusText}`);
	return (await res.text()).trim();
}

/** Each page's source at `commit`, from a checkout or from GitHub. */
async function sources(commit, from) {
	const out = new Map();
	for (const [name, path] of Object.entries(PAGES)) {
		if (from !== undefined) {
			const show = ['-C', from, 'show', `${commit}:docs/${path}`];
			out.set(name, execFileSync('git', show, { encoding: 'utf8' }));
			continue;
		}
		const url = `https://raw.githubusercontent.com/${REPO}/${commit}/docs/${path}`;
		const res = await fetch(url);
		if (!res.ok) throw new Error(`${url}: ${res.status} ${res.statusText}`);
		out.set(name, await res.text());
	}
	return out;
}

/** The pages as they stand at `commit`, by file name. */
export async function expected({ commit, from }) {
	const out = new Map();
	for (const [name, source] of await sources(commit, from))
		out.set(`${name}.md`, transform(source, name, commit));
	return out;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const args = process.argv.slice(2);
	const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : undefined;
	if (args.includes('--check')) {
		const commit = stampedCommit();
		const pages = await expected({ commit, from });
		const held = existsSync(OUT) ? readdirSync(OUT).sort() : [];
		const errors = [];
		for (const file of held)
			if (!pages.has(file)) errors.push(`${file}: not one of the copied pages`);
		for (const [file, text] of pages) {
			const at = join(OUT, file);
			if (!existsSync(at)) errors.push(`${file}: missing`);
			else if (readFileSync(at, 'utf8') !== text)
				errors.push(`${file}: differs from ${REPO} ${commit}`);
		}
		if (errors.length > 0) {
			for (const error of errors) console.error(`packages/cli/skill/reference/${error}`);
			console.error('Run `node scripts/references.mjs` to copy them from quillmark again.');
			process.exit(1);
		}
		console.log(`references: ${pages.size} pages match ${REPO} ${commit}`);
	} else {
		const commit = await head(from);
		const pages = await expected({ commit, from });
		rmSync(OUT, { recursive: true, force: true });
		mkdirSync(OUT, { recursive: true });
		for (const [file, text] of pages) writeFileSync(join(OUT, file), text);
		console.log(`references: wrote ${pages.size} pages from ${REPO} ${commit}`);
	}
}
