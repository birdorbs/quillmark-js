import { stat } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { adopt as adoptProject, type Converted } from '../quill/adopt.js';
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

/** What a PDF form became, as a line. */
function described(form: Converted): string {
	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	const fields = Object.values(form.fields).reduce((sum, n) => sum + n, 0);
	const types = Object.entries(form.fields).map(([type, n]) => `${n} ${type}`);
	const held = [
		count(form.pages, 'page', 'pages'),
		`${count(fields, 'field', 'fields')}${types.length > 0 ? ` (${types.join(', ')})` : ''}`,
		count(form.boxes, 'box', 'boxes'),
		...(form.signatures > 0 ? [count(form.signatures, 'signature box', 'signature boxes')] : [])
	];
	const kind =
		form.kind === 'xfa'
			? 'an XFA form, its background drawn from its layout'
			: 'a fillable form, its pages kept';
	return `  ${kind}; ${held.join(', ')}`;
}

/** A quill around a Typst project, around a Typst Universe template's example, or filling a
 *  PDF form, laid where `--out` names, else where `AdoptOptions.out` says. */
async function adopt(args: Args, io: Io): Promise<Outcome> {
	const adopted = await adoptProject({
		source: args.words[0],
		out: args.values.get('--out'),
		name: args.values.get('--name'),
		cwd: io.cwd
	});
	const format = await formatter();
	for (const said of adopted.warnings) io.err(format(said));
	const { quill, packages, fonts, form } = adopted;
	io.out(`quillmark adopt ${adopted.source}: quill '${quill.name}' at ${quill.path}`);
	if (form !== undefined) {
		io.out(described(form));
		for (const note of form.notes) io.out(`  ${note}`);
	}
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
	summary: ['adopt <main.typ | form.pdf>', 'Make a Typst project or a PDF form a quill'],
	help: [
		'quillmark adopt: make a Typst project, a Typst Universe template, or a PDF form a quill.',
		'',
		'Usage: quillmark adopt [<main.typ> | <form.pdf> | <quill> | @preview/<name>[:<version>]] [options]',
		'',
		"  <main.typ>            The project's main file. The quill is the directory",
		'                        holding it, adopted where it stands: adopt adds',
		'                        Quill.yaml, the packages it imports and the fonts it',
		'                        needs, and changes no file of yours.',
		'  <quill>               A quill adopt made: adds what its plate has come to',
		'                        import. Default: the quill you are in.',
		'  <form.pdf>            A PDF form, fillable or XFA, as an acroform quill that',
		"                        fills the form's own fields, laid in a new directory",
		'                        named after the file. Needs the PDF packages',
		'                        `npx quillmark docs README` installs.',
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
		'Run it again after adding an import or a font, and it adds what is missing;',
		'Quill.yaml is kept as it is, and nothing is removed.',
		'',
		'Examples:',
		'  quillmark adopt main.typ            This project, here',
		'  quillmark adopt form.pdf -o quills/leave/0.1.0 --name leave',
		'  quillmark adopt @preview/charged-ieee'
	].join('\n')
};
