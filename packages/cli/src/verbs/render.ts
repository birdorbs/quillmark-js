import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { RenderFailed, located, render as renderQuill } from '../render.js';
import { EXIT, toReport } from '../report.js';
import {
	Usage,
	namesDocument,
	quillOfDocument,
	resolveTarget,
	type QuillAt
} from '../quill/target.js';
import {
	formatter,
	printed,
	JSON_OPTION,
	type Args,
	type Io,
	type Outcome,
	type Verb
} from './grammar.js';
import type { Diagnostic } from '@quillmark/wasm';

const RENDER_GONE: Record<string, string> = {
	'--seed': 'the blank form is --blank',
	'--example': "the example is render's default where the quill declares one: drop --example",
	'--png': 'give -f png, or -o <file>.png',
	'--docx': 'give -f docx, or -o <file>.docx',
	'--stdout': 'give -o -'
};

async function render(args: Args, io: Io): Promise<Outcome> {
	const [first, second] = args.words;
	let quill: QuillAt;
	let document: string | undefined;
	let typed: string | undefined;
	if (first !== undefined && namesDocument(first)) {
		typed = first;
		if (second !== undefined)
			throw new Usage(`quillmark render takes one document, got ${first} and ${second}`);
		document = resolve(io.cwd, first);
	} else {
		const target = await resolveTarget(first, io.cwd);
		if (target.kind === 'quills')
			throw new Usage(
				`${first ?? target.root} holds a quills/ folder, and render takes one quill: name one of ${target.quiver.quillNames().join(', ')}`
			);
		if (target.kind === 'document') {
			typed = first;
			document = target.path;
		} else quill = target.quill;
		if (second !== undefined) {
			if (document !== undefined)
				throw new Usage(`quillmark render takes one document, got ${first} and ${second}`);
			typed = second;
			document = resolve(io.cwd, second);
		}
	}
	const blank = args.switches.has('--blank');
	if (blank && document !== undefined)
		throw new Usage('--blank renders the blank form, and a document was named');
	if (document !== undefined && !existsSync(document))
		throw new Usage(`${typed ?? document} does not exist`);
	quill ??= await quillOfDocument(document!, await readFile(document!, 'utf8'), io.cwd);

	const out = args.values.get('--out');
	if (out === '-' && io.json) throw new Usage('--json and -o - both write to stdout: drop one');
	const ppiSaid = args.values.get('--ppi');
	const ppi = ppiSaid === undefined ? undefined : Number(ppiSaid);
	if (ppi !== undefined && !(ppi > 0))
		throw new Usage(`--ppi takes a positive number, got "${ppiSaid}"`);
	const today = args.values.get('--today');
	if (today !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(today))
		throw new Usage(`--today takes a YYYY-MM-DD date, got "${today}"`);

	const format = await formatter();
	try {
		const rendered = await renderQuill({
			quill,
			document,
			blank,
			out,
			format: args.values.get('--format'),
			fonts: args.repeated.get('--font') ?? [],
			today,
			ppi,
			title: args.values.get('--title'),
			attachments: args.values.get('--attachments'),
			cwd: io.cwd
		});
		const at = (d: Diagnostic) => format(located(d, quill.locate(), io.cwd));
		for (const line of printed(rendered.diagnostics, at)) io.err(line);
		if (rendered.stdout !== undefined) process.stdout.write(rendered.stdout);
		for (const file of rendered.files) io.out(file);
		const { others } = rendered;
		if (others.length > 0)
			io.err(
				`note: this render did not write ${others[0]}${others.length > 1 ? ` to ${others.at(-1)}` : ''}, beside its pages`
			);
		return {
			code: EXIT.ok,
			report: { ok: true, files: rendered.files, diagnostics: rendered.diagnostics.map(toReport) }
		};
	} catch (err) {
		if (!(err instanceof RenderFailed)) throw err;
		io.err(`error: ${err.message}`);
		for (const line of printed(err.diagnostics, (d) => format(located(d, quill.locate(), io.cwd))))
			io.err(line);
		return {
			code: EXIT.wrong,
			report: { ok: false, files: [], diagnostics: err.diagnostics.map(toReport) }
		};
	}
}

export const renderVerb: Verb = {
	run: render,
	spec: {
		values: ['--out', '--format', '--today', '--ppi', '--title', '--attachments'],
		repeated: ['--font'],
		switches: ['--blank'],
		words: 2,
		gone: RENDER_GONE
	},
	summary: ['render', 'Render the quill, or a document, to PDF, Word, PNG or SVG'],
	help: [
		'quillmark render: render a quill, or a document, to PDF, Word, PNG or SVG.',
		'',
		'Usage: quillmark render [<quill>] [<document.md>] [options]',
		'',
		'  <quill>               A directory holding Quill.yaml, a .quill file, or a',
		"                        quill's name in the quills/ folder. Default: the",
		'                        quill you are in.',
		'  <document.md>         A document to fill the quill with. Default: the',
		"                        quill's example, else its blank form.",
		'',
		'Options:',
		'  -o, --out <file>      The file to write; its extension picks the format,',
		'                        and - writes to stdout. Default: out/<quill>.pdf',
		'                        in the quill you are in, else <quill>.pdf here; a',
		'                        document, <document>.pdf beside it, or in the',
		"                        quill's out/ when that is inside the quill.",
		'  -f, --format <fmt>    pdf, docx, png or svg, for when -o names none.',
		'      --blank           Render the blank form rather than the example.',
		'      --font <file>     Add a font file; repeat for more.',
		'      --today <date>    The date a today field renders as, YYYY-MM-DD.',
		'      --ppi <n>         Pixels per inch for png. Default: 144.',
		"      --title <text>    The PDF or Word document's title.",
		"      --attachments <dir>  The directory an image's src names a file in.",
		"                        Default: the document's directory; the example",
		'                        and the blank form read none.',
		JSON_OPTION,
		'',
		'PNG and SVG write one file a page: paper-1.png, paper-2.png.',
		'',
		'Examples:',
		'  quillmark render -f docx            The quill you are in, as a Word file',
		'  quillmark render letter.md          A document, to letter.pdf beside it',
		'  quillmark render --blank -f png     The blank form, a PNG per page'
	].join('\n')
};
