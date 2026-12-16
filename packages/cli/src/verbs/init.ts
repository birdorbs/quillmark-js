import { join, resolve } from 'node:path';
import { layStarter } from '../quill/starter.js';
import { EXIT } from '../report.js';
import { JSON_OPTION, type Args, type Io, type Outcome, type Verb } from './grammar.js';

/** A new quill in the named directory, else the working one, named after it, or at
 *  `<name>/<x.y.z>/` named and versioned after that path: `Quill.yaml` and `plate.typ`, which pass
 *  `check` and open under `serve --watch`. It refuses a directory already holding either rather
 *  than merging into it. */
async function init(args: Args, io: Io): Promise<Outcome> {
	const dir = args.words[0] ?? '.';
	const { at, name, version, files } = await layStarter(resolve(io.cwd, dir));
	const steps = [
		...(resolve(io.cwd, dir) === io.cwd ? [] : [`cd ${JSON.stringify(dir)}`]),
		'npx quillmark serve --watch --open'
	];
	const next = steps.join(' && ');
	io.out(`quillmark init: quill '${name}@${version}' at ${at}`);
	io.out(`  wrote ${files.join(', ')}`);
	io.out(`\nNext:\n${steps.map((s) => `  ${s}`).join('\n')}`);
	return {
		code: EXIT.ok,
		report: {
			ok: true,
			files: files.map((f) => join(at, f)),
			diagnostics: [],
			next,
			name,
			version
		}
	};
}

export const initVerb: Verb = {
	run: init,
	spec: { words: 1 },
	summary: ['init [<dir>]', 'Start a new quill: Quill.yaml and plate.typ'],
	help: [
		'quillmark init: start a new quill, Quill.yaml and plate.typ.',
		'',
		'Usage: quillmark init [<dir>] [options]',
		'',
		'  <dir>                 Where to lay it, created if missing. Default: here.',
		'                        The quill is named after the directory, or at',
		'                        <name>/<x.y.z>/ named and versioned after the path.',
		'',
		'Options:',
		JSON_OPTION,
		'',
		'A directory already holding Quill.yaml or plate.typ is refused.',
		'',
		'Examples:',
		'  quillmark init my-letter            A quill named my_letter in my-letter/',
		'  quillmark init quills/memo/0.0.1    A draft memo@0.0.1 in a quills/ folder'
	].join('\n')
};
