import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { README, REFERENCE, SKILL } from '../quill/paths.js';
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

/** The README's sections on running the app, by page name: an agent reading the tool learns
 *  `serve` from the one text a person reads. */
const APP_PAGES: Record<string, string> = {
	serve: '## Running the app',
	api: '### The API',
	'app-yaml': '### app.yaml',
	'app-css': '### app.css'
};

/** The section of `markdown` under `heading`, up to the next heading of any level. */
function section(markdown: string, heading: string): string {
	const start = markdown.indexOf(`\n${heading}\n`);
	if (start === -1) throw new Error(`the README has no ${heading}`);
	const rest = markdown.slice(start + 1);
	const end = rest.slice(heading.length).search(/\n#{2,3} /);
	return `${rest.slice(0, end === -1 ? undefined : heading.length + end).trimEnd()}\n`;
}

async function appPage(name: string): Promise<string> {
	return section(await readFile(README, 'utf8'), APP_PAGES[name]!);
}

/** A page's `# ` title. */
const titleOf = async (path: string): Promise<string> =>
	/^# (.+)$/m.exec(await readFile(path, 'utf8'))?.[1] ?? '';

/** One page printed whole, or with none named, the list of them. */
async function docs(args: Args, io: Io): Promise<Outcome> {
	const guide = await pages();
	const reference = new Map(await pagesIn(REFERENCE));
	const all = new Map([...guide, ...reference]);
	const asked = args.words[0];
	if (asked === undefined) {
		const width = Math.max(...[...all.keys(), ...Object.keys(APP_PAGES)].map((n) => n.length)) + 2;
		io.out(`quillmark ${VERSION}: the guide to building a quill, in ${SKILL}`);
		for (const [name, path] of guide) io.out(`  ${name.padEnd(width)}${await titleOf(path)}`);
		io.out("\nThe full reference, quillmark.dev's pages for the engine this release runs:");
		for (const [name, path] of reference) io.out(`  ${name.padEnd(width)}${await titleOf(path)}`);
		io.out('\nRunning the app:');
		for (const name of Object.keys(APP_PAGES))
			io.out(`  ${name.padEnd(width)}${/^#+ (.+)$/m.exec(await appPage(name))![1]}`);
		io.out(
			`\nPrint one with \`npx quillmark docs <page>\`. The scripts are in ${join(SKILL, 'scripts')}.`
		);
		return { code: EXIT.ok, report: { ok: true, files: [], diagnostics: [] } };
	}
	const name = asked.replace(/\.md$/i, '');
	if (Object.hasOwn(APP_PAGES, name)) {
		process.stdout.write(await appPage(name));
		return { code: EXIT.ok, report: { ok: true, files: [README], diagnostics: [] } };
	}
	const path = all.get(name) ?? all.get(name.toUpperCase());
	if (path === undefined)
		throw new Usage(
			`quillmark docs has no page ${asked}: ${[...all.keys(), ...Object.keys(APP_PAGES)].join(', ')}`
		);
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
		'  quillmark docs from-typst\n  quillmark docs quill-yaml-reference\n  quillmark docs app-yaml'
	].join('\n')
};
