import { join, resolve } from 'node:path';
import { isQuillDir, layOut, rootOf } from '../app/lay.js';
import { OUT, within } from '../quill/paths.js';
import { EXIT } from '../report.js';
import {
	sourceOf,
	JSON_OPTION,
	type Args,
	type Io,
	type Outcome,
	type Verb,
	QUILL_OR_FOLDER
} from './grammar.js';

/** The studio site, client and packed quills, laid into `-o`, else `dist/` at a `quills/`
 *  folder's root or in the working directory. */
async function build(args: Args, io: Io): Promise<Outcome> {
	const source = await sourceOf('build', args.words[0], io.cwd);
	const said = args.values.get('--out');
	const dist = join(source.kind === 'quills' ? source.root : io.cwd, 'dist');
	// Into the quill's out/ rather than in it where the working directory is the quill
	// (INVARIANTS §"A build or a pack lands outside a quill").
	const out =
		said !== undefined
			? resolve(io.cwd, said)
			: isQuillDir(source) && within(rootOf(source), dist)
				? join(rootOf(source), OUT, 'dist')
				: dist;
	const at = await layOut({ source, out, drafts: args.switches.has('--drafts') });
	io.out(`quillmark build: ${at}`);
	return { code: EXIT.ok, report: { ok: true, files: [at], diagnostics: [] } };
}

export const buildVerb: Verb = {
	run: build,
	spec: { values: ['--out'], switches: ['--drafts'], words: 1 },
	summary: ['build', 'Build a static site that fills in and renders the quill'],
	help: [
		'quillmark build: build a static site that fills in and renders the quill.',
		'',
		'Usage: quillmark build [<quill>] [options]',
		'',
		...QUILL_OR_FOLDER,
		'',
		'Options:',
		'  -o, --out <dir>       Default: dist/ beside quills/, out/dist/ in a quill,',
		'                        or dist/ here.',
		'  -D, --drafts          From a quills/ folder, include versions below 0.1.0.',
		JSON_OPTION,
		'',
		'It does not check the quill: run quillmark check first.',
		'',
		'Examples:',
		'  quillmark build -o ../site && quillmark preview -o ../site'
	].join('\n')
};
