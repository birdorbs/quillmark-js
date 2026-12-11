import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { SKILL } from '../quill/paths.js';
import { EXIT } from '../report.js';
import { Usage } from '../quill/target.js';
import { VERSION, type Args, type Io, type Outcome, type Verb } from './grammar.js';

/** The reference pages under `skill/`, by name: `README` and each other page's file name
 *  without `.md`. */
async function pages(): Promise<Map<string, string>> {
	const files = (await readdir(SKILL)).filter((f) => f.endsWith('.md')).sort();
	const named = files.map((f) => [f.slice(0, -3), join(SKILL, f)] as const);
	return new Map([
		...named.filter(([n]) => n === 'README'),
		...named.filter(([n]) => n !== 'README')
	]);
}

/** One reference page printed whole, or with none named, the list of them. */
async function docs(args: Args, io: Io): Promise<Outcome> {
	const all = await pages();
	const asked = args.words[0];
	if (asked === undefined) {
		io.out(`quillmark ${VERSION}: the reference for building a quill, in ${SKILL}`);
		for (const [name, path] of all) {
			const title = /^# (.+)$/m.exec(await readFile(path, 'utf8'))?.[1] ?? '';
			io.out(`  ${name.padEnd(16)}${title}`);
		}
		io.out(
			`\nPrint one with \`npx quillmark docs <page>\`. The scripts are in ${join(SKILL, 'scripts')}.`
		);
		return { code: EXIT.ok, report: { ok: true, files: [], diagnostics: [] } };
	}
	const name = asked.replace(/\.md$/i, '');
	const path = all.get(name) ?? all.get(name.toUpperCase());
	if (path === undefined)
		throw new Usage(`quillmark docs has no page ${asked}: ${[...all.keys()].join(', ')}`);
	process.stdout.write(await readFile(path, 'utf8'));
	return { code: EXIT.ok, report: { ok: true, files: [path], diagnostics: [] } };
}

export const docsVerb: Verb = {
	run: docs,
	spec: { words: 1 },
	summary: ['docs [<page>]', 'Print the guide to building a quill'],
	help: [
		'quillmark docs: print the guide to building a quill.',
		'',
		'Usage: quillmark docs [<page>]',
		'',
		'  <page>                A page to print. Default: list them.',
		'',
		'Examples:',
		'  quillmark docs from-typst'
	].join('\n')
};
