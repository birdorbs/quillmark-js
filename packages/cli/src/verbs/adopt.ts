import { stat } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { adopt as adoptProject } from '../quill/adopt.js';
import { EXIT, toReport } from '../report.js';
import { formatter, JSON_OPTION, type Args, type Io, type Outcome, type Verb } from './grammar.js';

/** What adopt laid in the quill, by its top-level entry, and their size: an adopted project
 *  is the user's own directory, and what it gained is theirs to commit or ignore. */
async function wrote(files: string[], quill: string, cwd: string): Promise<string> {
	const groups = new Map<string, string[][]>();
	let bytes = 0;
	for (const file of files) {
		bytes += (await stat(resolve(cwd, file))).size;
		const parts = relative(resolve(cwd, quill), resolve(cwd, file)).split(/[\\/]/);
		groups.set(parts[0]!, [...(groups.get(parts[0]!) ?? []), parts]);
	}
	const entries = [...groups.values()].map((paths) => {
		if (paths.length === 1 && paths[0]!.length === 1) return paths[0]![0]!;
		const dirs = paths.map((parts) => parts.slice(0, -1));
		let depth = 0;
		while (dirs.every((dir) => dir.length > depth && dir[depth] === dirs[0]![depth])) depth++;
		return `${dirs[0]!.slice(0, depth).join('/')}/ (${paths.length} files)`;
	});
	const size =
		bytes < 1 << 20 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1 << 20)).toFixed(1)} MB`;
	return `  wrote ${entries.join(', ')}: ${size}`;
}

/** A quill around a Typst project, or around a Typst Universe template's example, laid
 *  where `--out` names, else where `AdoptOptions.out` says. */
async function adopt(args: Args, io: Io): Promise<Outcome> {
	const adopted = await adoptProject({
		source: args.words[0],
		out: args.values.get('--out'),
		name: args.values.get('--name'),
		cwd: io.cwd
	});
	const format = await formatter();
	for (const said of adopted.warnings) io.err(format(said));
	const { quill, packages, fonts } = adopted;
	io.out(`quillmark adopt ${adopted.source}: quill '${quill.name}' at ${quill.path}`);
	for (const { spec, license } of packages)
		io.out(`  vendored ${spec} (${license ?? 'no licence named'})`);
	for (const family of fonts) io.out(`  carried ${family}`);
	io.out(
		adopted.files.length > 0
			? await wrote(adopted.files, quill.path, io.cwd)
			: '  wrote nothing: every package and font it reaches is in place'
	);
	io.out(`\nNext:\n  ${adopted.next}`);
	const { warnings, files, next, ...rest } = adopted;
	return {
		code: EXIT.ok,
		report: { ok: true, files, diagnostics: warnings.map(toReport), next, ...rest }
	};
}

export const adoptVerb: Verb = {
	run: adopt,
	spec: { values: ['--out', '--name'], words: 1 },
	summary: ['adopt <main.typ>', 'Make a Typst project a quill where it stands'],
	help: [
		'quillmark adopt: make a Typst project, or a Typst Universe template, a quill.',
		'',
		'Usage: quillmark adopt [<main.typ> | <quill> | @preview/<name>[:<version>]] [options]',
		'',
		"  <main.typ>            The project's main file. The quill is the directory",
		'                        holding it, adopted where it stands: adopt adds',
		'                        Quill.yaml, the packages it imports and the fonts it',
		'                        needs, and changes no file of yours.',
		'  <quill>               A quill adopt made: adds what its plate has come to',
		'                        import. Default: the quill you are in.',
		'  @preview/<name>       A template on Typst Universe, laid in a new directory',
		'                        named after it.',
		'',
		'Options:',
		'  -o, --out <dir>       Lay the quill in <dir> instead, an empty or new',
		'                        directory.',
		"      --name <name>     The quill's name, snake_case. Default: the",
		"                        directory's name.",
		JSON_OPTION,
		'',
		'Everything in the directory becomes the quill: move out what is not part of it.',
		'Run it again after adding an import or a font, and it adds what is missing;',
		'Quill.yaml is kept as it is, and nothing is removed.',
		'',
		'Examples:',
		'  quillmark adopt main.typ            This project, here',
		'  quillmark adopt @preview/charged-ieee'
	].join('\n')
};
