import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { build as packQuills, buildQuill } from '@quillmark/quiver/node';
import {
	assertSafeOut,
	draftsLeftOut,
	draftsNote,
	isQuillDir,
	printedNote,
	quiverYamlNote,
	rootOf
} from '../app/lay.js';
import { EMPTY_OUT_DIR, assertClearable, mark } from '../app/out.js';
import { OUT, inQuill, within } from '../quill/paths.js';
import { EXIT } from '../report.js';
import { Usage } from '../quill/target.js';
import {
	sourceOf,
	JSON_OPTION,
	type Args,
	type Io,
	type Outcome,
	type Verb,
	QUILL_OR_FOLDER
} from './grammar.js';

/** `12 files, 3.4 MB`: what a pack carried, so a file that should not ride in it shows. */
function held(files: number, bytes: number): string {
	const size =
		bytes < 1000
			? `${bytes} B`
			: bytes < 1e6
				? `${(bytes / 1e3).toFixed(1)} kB`
				: `${(bytes / 1e6).toFixed(1)} MB`;
	return `${files} ${files === 1 ? 'file' : 'files'}, ${size}`;
}

/**
 * One quill packed into a `.quill` file, or a `quills/` folder packed into the built quiver
 * `-o` names: `quiver.json` and a bundle per quill, what a web app loads with
 * `Quiver.fromBuiltUrl`.
 */
async function runPack(args: Args, io: Io): Promise<Outcome> {
	const source = await sourceOf('pack', args.words[0], io.cwd);
	const said = args.values.get('--out');
	if (source.kind === 'quills') {
		if (said === undefined)
			throw new Usage(
				`quillmark pack writes the quills in ${source.root} as a directory: name it with -o <dir>`
			);
		const out = resolve(io.cwd, said);
		const drafts = args.switches.has('--drafts');
		assertSafeOut(source, out, 'pack');
		await assertClearable(out, 'pack', args.switches.has(EMPTY_OUT_DIR));
		const left = await draftsLeftOut(source.root, 'pack', drafts);
		const packed = await packQuills(source.root, out, { drafts });
		await mark(out, 'pack');
		const notes = [
			...quiverYamlNote('pack', source.root, io.cwd),
			...(left.length === 0 ? [] : [draftsNote('pack', left)])
		];
		for (const note of notes) io.err(printedNote(note));
		io.out(
			`quillmark pack: ${packed.length} ${packed.length === 1 ? 'quill' : 'quills'}, ${held(
				packed.reduce((sum, q) => sum + q.files, 0),
				packed.reduce((sum, q) => sum + q.bytes, 0)
			)}, to ${relative(io.cwd, out) || out}`
		);
		return { code: EXIT.ok, report: { ok: true, files: [out], diagnostics: notes } };
	}
	if (said !== undefined && !said.endsWith('.quill'))
		throw new Usage(`-o names the .quill file pack writes, and ${said} is not one`);
	const work = await mkdtemp(join(tmpdir(), 'quillmark-pack-'));
	try {
		const { name, version, bundle, files, bytes } = await buildQuill(rootOf(source), work);
		const quill = rootOf(source);
		// Into the quill's out/ rather than in it where the working directory is the quill: a
		// file written anywhere else there would be carried by its next pack (INVARIANTS §"A
		// build or a pack lands outside a quill").
		const into = isQuillDir(source) && within(quill, io.cwd) ? join(quill, OUT) : io.cwd;
		const out = said === undefined ? join(into, `${name}-${version}.quill`) : resolve(io.cwd, said);
		if (isQuillDir(source) && inQuill(quill, out))
			throw new Usage(
				`${said} is inside the quill it packs: name a file outside ${quill}, or in its ${OUT}/`
			);
		await mkdir(dirname(out), { recursive: true });
		await copyFile(join(work, bundle), out);
		io.out(
			`quillmark pack: quill '${name}@${version}', ${held(files, bytes)}, to ${relative(io.cwd, out) || out}`
		);
		return {
			code: EXIT.ok,
			report: { ok: true, files: [out], diagnostics: [], quill: { name, version } }
		};
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

export const packVerb: Verb = {
	run: runPack,
	spec: { values: ['--out'], switches: ['--drafts', EMPTY_OUT_DIR], words: 1 },
	summary: ['pack', 'Pack the quill into one .quill file'],
	help: [
		'quillmark pack: pack a quill into one .quill file.',
		'',
		'Usage: quillmark pack [<quill>] [options]',
		'',
		...QUILL_OR_FOLDER,
		'',
		'Options:',
		'  -o, --out <path>      A quill: the .quill file. Default: <name>-<version>.quill',
		"                        here, in the quill's out/ when run inside it.",
		'                        A quills/ folder: the directory to write, needed,',
		'                        cleared first if quillmark wrote it.',
		'      --empty-out-dir   From a quills/ folder, clear -o even when it holds',
		'                        files quillmark did not write.',
		'  -D, --drafts          From a quills/ folder, include versions below 0.1.0.',
		JSON_OPTION,
		'',
		'A quill holds at most 2048 files, 32 MiB each and 64 MiB in all.',
		'',
		'Examples:',
		'  quillmark pack                      out/letter-1.0.0.quill, in a quill',
		'  quillmark pack . -o public/quills   Every quill in quills/, for a web app'
	].join('\n')
};
