import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { REFERENCE, SKILL } from '../quill/paths.js';
import { EXIT } from '../report.js';
import { Usage } from '../quill/target.js';
import { VERSION, type Args, type Io, type Outcome, type Verb } from './grammar.js';

/** The `.md` pages in `dir`, by file name without `.md`, sorted. */
async function pagesIn(dir: string): Promise<(readonly [string, string])[]> {
	const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
	return files.map((f) => [f.slice(0, -3), join(dir, f)] as const);
}

/** The guide's pages under `skill/`, `README` first. */
async function pages(): Promise<Map<string, string>> {
	const named = await pagesIn(SKILL);
	return new Map([
		...named.filter(([n]) => n === 'README'),
		...named.filter(([n]) => n !== 'README')
	]);
}

/** Page names an earlier release printed, by the page that now holds what each said. */
const RENAMED: Record<string, string> = {
	'from-typst': 'wrapping-typst-templates',
	'quill-yaml': 'quill-yaml-reference',
	'plate-patterns': 'typst-backend',
	serve: 'app',
	api: 'app-api',
	'app-yaml': 'app-config',
	'app-css': 'app-config',
	'editor-regions': 'typst-backend',
	'card-yaml': 'markdown-syntax'
};

/** A page an earlier release printed that lives on GitHub alone. */
const GONE: Record<string, string> = {
	'diagnostic-codes':
		'https://github.com/birdorbs/quillmark/blob/main/prose/references/diagnostic-codes.md'
};

/** A page's `# ` title, its `> ` description and the commit its stamp names, if any. */
async function head(path: string): Promise<{ title: string; about?: string; commit?: string }> {
	const text = await readFile(path, 'utf8');
	return {
		title: /^# (.+)$/m.exec(text)?.[1] ?? '',
		about: /^> (.+)$/m.exec(text)?.[1],
		commit: /^<!-- birdorbs\/quillmark ([0-9a-f]+),/m.exec(text)?.[1]
	};
}

/** One page printed whole, or with none named, the list of them. */
async function docs(args: Args, io: Io): Promise<Outcome> {
	const guide = await pages();
	const reference = new Map(await pagesIn(REFERENCE));
	const all = new Map([...guide, ...reference]);
	const asked = args.words[0];
	if (asked === undefined) {
		const width = Math.max(...[...all.keys()].map((n) => n.length)) + 2;
		io.out(`quillmark ${VERSION}: the guide to building a quill, in ${SKILL}`);
		for (const [name, path] of guide) io.out(`  ${name.padEnd(width)}${(await head(path)).title}`);
		const heads = await Promise.all(
			[...reference].map(async ([n, p]) => [n, await head(p)] as const)
		);
		const commit = heads[0]?.[1].commit?.slice(0, 12);
		io.out(`\nquillmark.dev's pages, as birdorbs/quillmark ${commit} has them:`);
		for (const [name, { title, about }] of heads)
			io.out(`  ${name.padEnd(width)}${title}${about ? `: ${about}` : ''}`);
		io.out(
			`\nPrint one with \`npx quillmark docs <page>\`. The scripts are in ${join(SKILL, 'scripts')}.`
		);
		return { code: EXIT.ok, report: { ok: true, files: [], diagnostics: [] } };
	}
	const name = asked.replace(/\.md$/i, '');
	if (Object.hasOwn(RENAMED, name))
		throw new Usage(`quillmark docs ${name} is now \`quillmark docs ${RENAMED[name]}\``);
	const path = all.get(name) ?? all.get(name.toUpperCase());
	if (path === undefined && Object.hasOwn(GONE, name))
		throw new Usage(`quillmark docs has no page ${name}: it is at ${GONE[name]}`);
	if (path === undefined)
		throw new Usage(`quillmark docs has no page ${asked}: ${[...all.keys()].join(', ')}`);
	process.stdout.write(await readFile(path, 'utf8'));
	return { code: EXIT.ok, report: { ok: true, files: [path], diagnostics: [] } };
}

export const docsVerb: Verb = {
	run: docs,
	spec: { words: 1 },
	summary: [
		'docs [<page>]',
		'Print the guide and reference for building a quill and running the app'
	],
	help: [
		'quillmark docs: print the guide and reference for building a quill and running the app.',
		'',
		'Usage: quillmark docs [<page>]',
		'',
		'  <page>                A page to print. Default: list them.',
		'',
		'Examples:',
		'  quillmark docs wrapping-typst-templates\n  quillmark docs quill-yaml-reference\n  quillmark docs app-config'
	].join('\n')
};
