import { join, relative, resolve } from 'node:path';
import { inPath, openIn } from '../quill/paths.js';
import { layFrom } from '../quill/gallery.js';
import { layStarter } from '../quill/starter.js';
import { EXIT } from '../report.js';
import { JSON_OPTION, type Args, type Io, type Outcome, type Verb } from './grammar.js';

/** A new quill in the named directory, else the working one, named after it, or at
 *  `<name>/<x.y.z>/` named and versioned after that path: `Quill.yaml` and `plate.typ`, which pass
 *  `check` and open under `serve --watch`. It refuses a directory already holding either rather
 *  than merging into it. `--from` lays a quill of the gallery instead, whole. */
async function init(args: Args, io: Io): Promise<Outcome> {
	const dir = args.words[0];
	const from = args.values.get('--from');
	const laid = from === undefined ? undefined : await layFrom(from, dir, io.cwd);
	const { at, name, version, files } = laid ?? (await layStarter(resolve(io.cwd, dir ?? '.')));
	const path = relative(io.cwd, at) || '.';
	const next = openIn(path);
	io.out(
		`quill ${name}@${version} ${inPath(path)}${laid === undefined ? '' : `, from ${laid.source} in the gallery`}`
	);
	if (laid === undefined) io.out(`  wrote ${files.join(', ')}`);
	else
		io.out(
			`  wrote ${files.length} files${laid.license === undefined ? '' : `, licensed ${laid.license}`}`
		);
	io.out(`\nNext:\n  ${next}`);
	io.out('\nWorking with a coding agent? Have it run `npx quillmark docs make-quill`');
	return {
		code: EXIT.ok,
		report: {
			ok: true,
			files: files.map((f) => join(at, f)),
			diagnostics: [],
			next,
			name,
			version,
			...(laid === undefined ? {} : { source: laid.source, license: laid.license })
		}
	};
}

export const initVerb: Verb = {
	run: init,
	spec: { values: ['--from'], words: 1 },
	summary: 'Start a new quill',
	help: [
		'quillmark init: start a new quill, from a one-page letter or from the gallery.',
		'',
		'Usage: quillmark init [<dir>] [options]',
		'',
		'  <dir>                 Where to lay it, created if missing. Default: here.',
		'                        The quill is named after the directory, or at',
		'                        <name>/<x.y.z>/ named and versioned after the path;',
		'                        quills/<name> is laid at quills/<name>/0.1.0/.',
		'',
		'Options:',
		'      --from <name>     Start from a quill in the gallery, such as invoice or',
		'                        invoice@0.1.0: https://gallery.quillmark.dev/. Default',
		'                        <dir>: a new directory named after it.',
		JSON_OPTION,
		'',
		'A directory already holding Quill.yaml or plate.typ is refused, and with',
		'--from one holding anything.',
		'',
		'Examples:',
		'  quillmark init my-letter            A quill named my_letter in my-letter/',
		'  quillmark init quills/memo          A quill memo@0.1.0 in a quills/ folder',
		'  quillmark init my-invoice --from invoice'
	].join('\n')
};
