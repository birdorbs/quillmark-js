import { readFile } from 'node:fs/promises';
import { quillOfDocument, resolveTarget, Usage } from '../quill/target.js';
import { EXIT } from '../report.js';
import type { Args, Io, Outcome, Verb } from './grammar.js';

/** A quill's authoring schema on stdout, and nothing else there: its reader is a program. */
async function schema(args: Args, io: Io): Promise<Outcome> {
	const word = args.words[0];
	const target = await resolveTarget(word, io.cwd);
	if (target.kind === 'quills')
		throw new Usage(
			`${word ?? target.root} holds a quills/ folder, and schema takes one quill: name one of ${target.quiver.quillNames().join(', ')}`
		);
	const at =
		target.kind === 'quill'
			? target.quill
			: await quillOfDocument(target.path, await readFile(target.path, 'utf8'), io.cwd);
	const quill = await at.load();
	process.stdout.write(`${JSON.stringify(quill.authoringSchema, null, 2)}\n`);
	return { code: EXIT.ok, report: { ok: true, files: [], diagnostics: [] } };
}

export const schemaVerb: Verb = {
	run: schema,
	spec: { words: 1 },
	summary: ['schema', "Print the quill's fields as a JSON Schema"],
	help: [
		"quillmark schema: print a quill's fields as a JSON Schema, for a program or a",
		'language model that writes documents for it.',
		'',
		'Usage: quillmark schema [<quill>]',
		'',
		'  <quill>               A directory holding Quill.yaml, a .quill file, or a',
		"                        quill's name in the quills/ folder. Default: the",
		'                        quill you are in.',
		'',
		'Examples:',
		'  quillmark schema                    The quill you are in',
		'  quillmark schema letter@1.0         One quill of a quills/ folder'
	].join('\n')
};
