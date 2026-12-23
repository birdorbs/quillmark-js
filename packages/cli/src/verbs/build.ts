import { readApp } from '../app/config.js';
import { pageOf } from '../app/page.js';
import { join, resolve } from 'node:path';
import {
	draftsLeftOut,
	draftsNote,
	isQuillDir,
	layOut,
	printedNote,
	quiverYamlNote,
	rootOf
} from '../app/lay.js';
import { layFile } from '../app/single.js';
import { EMPTY_OUT_DIR } from '../app/out.js';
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

/** The app as a static site, the client, its theme and the packed quills, laid into `-o`, else
 *  `dist/` at a `quills/` folder's root or in the working directory; with `--single-file`, as
 *  one `index.html` there that opens from disk. Of `app.yaml` it reads the name, the quills,
 *  `drafts` and the `web` keys. */
async function build(args: Args, io: Io): Promise<Outcome> {
	const app = await readApp(io.cwd, args.values.get('--config'));
	const source = await sourceOf('build', args.words[0], io.cwd, { app: app.quills });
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
	const drafts = args.switches.has('--drafts') || app.drafts;
	const left = source.kind === 'quills' ? await draftsLeftOut(source.root, 'build', drafts) : [];
	const lay = args.switches.has('--single-file') ? layFile : layOut;
	const at = await lay({
		source,
		out,
		drafts,
		emptyOutDir: args.switches.has(EMPTY_OUT_DIR),
		page: await pageOf(app, source, io.cwd)
	});
	const notes = [
		...(source.kind === 'quills' ? quiverYamlNote('build', source.root, io.cwd) : []),
		...(left.length === 0 ? [] : [draftsNote('build', left)])
	];
	for (const note of notes) io.err(printedNote(note));
	io.out(`quillmark build: ${at}`);
	return { code: EXIT.ok, report: { ok: true, files: [at], diagnostics: notes } };
}

export const buildVerb: Verb = {
	run: build,
	spec: {
		values: ['--out', '--config'],
		switches: ['--drafts', '--single-file', EMPTY_OUT_DIR],
		words: 1
	},
	summary: ['build', 'Write the app as a static site; serve needs no build'],
	help: [
		'quillmark build: write the app as a static site, for a host that serves files.',
		'serve needs no build.',
		'',
		'Usage: quillmark build [<quill>] [options]',
		'',
		...QUILL_OR_FOLDER,
		'',
		'Options:',
		'  -o, --out <dir>       Default: dist/ beside quills/, out/dist/ in a quill,',
		'                        or dist/ here. Cleared first, if quillmark wrote it.',
		'      --empty-out-dir   Clear -o even when it holds files quillmark did not',
		'                        write, which is refused without it.',
		'  -D, --drafts          From a quills/ folder, include versions below 0.1.0.',
		'      --single-file     Write the app as one index.html that opens from disk,',
		'                        with no server.',
		"      --config <file>   The app's app.yaml. Default: app.yaml here, if any.",
		JSON_OPTION,
		'',
		'It does not check the quill: run quillmark check first. Serve what it writes',
		'over http: opened from disk the page is blank, unless --single-file wrote it.',
		'',
		'Examples:',
		'  quillmark check && quillmark build -o ../site'
	].join('\n')
};
