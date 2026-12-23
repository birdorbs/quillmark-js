#!/usr/bin/env node
/**
 * The Quillmark CLI, one bin over a quill's whole lifecycle and the app that runs quills.
 * `render` and `check` share their grammar with the native `qmcli` binary and accept every
 * native invocation with the same result (INVARIANTS §"The shared grammar"); every other verb
 * is quillmark's own. Each verb's spelling, flags and help are its module under `src/verbs/`.
 */

import type { Diagnostic } from '@quillmark/wasm';
import { message } from '../check.js';
import { Usage } from '../quill/target.js';
import { EXIT, toReport, type Report } from '../report.js';
import { VERSION, formatter, parse, type Io } from '../verbs/grammar.js';
import { GROUPS, JSON_VERBS, VERBS, VERB_GONE, VERB_HABIT } from '../verbs/index.js';

function usage(verb?: string): string {
	if (verb !== undefined && Object.hasOwn(VERBS, verb)) return VERBS[verb]!.help;
	const verbs = GROUPS.map(([title, names]) =>
		[
			title,
			...names.map((name) => {
				const [said, does] = VERBS[name]!.summary;
				return `  ${said.padEnd(20)}${does}`;
			})
		].join('\n')
	);
	return [
		`quillmark ${VERSION}: build fill-in document forms, render them to PDF or Word,`,
		'and serve them as an app.',
		'',
		'Usage: quillmark <verb> [<quill>] [options]',
		'',
		verbs.join('\n\n'),
		'',
		'A verb works on the quill you are in unless you name one: a directory',
		'holding Quill.yaml, a .quill file, a directory holding quills/, or a',
		"quill's name there, the quill at quills/<name>/<version>/. letter and",
		'letter@0.1 are names, ./letter is a path.',
		'',
		'Exit 0 when it is done, 1 when the quill or the document is wrong, 2 when',
		'the command is wrong.',
		'',
		'Run quillmark <verb> --help for its options.',
		'',
		'Give us a star if this was useful: https://github.com/birdorbs/quillmark',
		'',
		'Example: a Typst project as a quill, rendered to Word',
		'  quillmark adopt main.typ',
		'  quillmark render -f docx'
	].join('\n');
}

/** What a refusal of the command line says after its own line: where the verb's options
 *  are, unless the line already names the command to run. */
const pointer = (verb: string | undefined, said: string): string[] =>
	said.includes('`')
		? []
		: [
				verb !== undefined && Object.hasOwn(VERBS, verb)
					? `Run \`npx quillmark ${verb} --help\` for its options.`
					: 'Run `npx quillmark --help` for the verbs.'
			];

/** The verb `word` is likeliest a slip of: one within two edits, where there is one. */
function nearest(word: string): string | undefined {
	const distance = (a: string, b: string): number => {
		let row = Array.from({ length: b.length + 1 }, (_, i) => i);
		for (let i = 1; i <= a.length; i++) {
			const next = [i];
			for (let j = 1; j <= b.length; j++)
				next[j] = Math.min(
					row[j]! + 1,
					next[j - 1]! + 1,
					row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
				);
			row = next;
		}
		return row[b.length]!;
	};
	const [best] = Object.keys(VERBS)
		.map((verb) => [verb, distance(word, verb)] as const)
		.filter(([, d]) => d <= 2)
		.sort((a, b) => a[1] - b[1]);
	return best?.[0];
}

async function main(argv: string[]): Promise<number> {
	// `help <verb>` is that verb's help, and `help <unknown>` the unknown verb's refusal.
	if (argv[0] === 'help' && argv[1] !== undefined && !Object.hasOwn(VERBS, argv[1]))
		argv = argv.slice(1).filter((arg) => arg !== '--help' && arg !== '-h');
	const [verb, ...rest] = argv;
	if (verb === '--version' || verb === '-V') {
		console.log(`quillmark ${VERSION}`);
		return EXIT.ok;
	}
	const asksHelp = verb === 'help' || argv.some((arg) => arg === '--help' || arg === '-h');
	// Own keys only: `in` reaches `Object.prototype`, and `quillmark toString` is a usage line
	// rather than a call onto whatever it found.
	const known = verb !== undefined && Object.hasOwn(VERBS, verb);
	// An unknown verb is refused with or without `--help`: the help printed for it would be the
	// top level's, read as success at what was not asked.
	if (asksHelp && (known || verb === 'help' || verb!.startsWith('-'))) {
		console.log(usage(verb === 'help' ? rest[0] : known ? verb : undefined));
		return EXIT.ok;
	}
	if (!known) {
		const near = verb === undefined ? undefined : nearest(verb);
		const said =
			verb === undefined
				? undefined
				: Object.hasOwn(VERB_GONE, verb)
					? VERB_GONE[verb]!
					: Object.hasOwn(VERB_HABIT, verb)
						? `quillmark has no verb ${verb}: ${VERB_HABIT[verb]!}`
						: `quillmark has no verb "${verb}"${near === undefined ? '' : `: did you mean ${near}?`}`;
		if (said !== undefined && rest.includes('--json')) {
			const report: Report = {
				ok: false,
				files: [],
				diagnostics: [{ severity: 'error', code: 'quillmark::usage', message: said }]
			};
			console.log(JSON.stringify(report, null, 2));
			return EXIT.usage;
		}
		if (said === undefined) console.error(usage());
		else for (const line of [`error: ${said}`, ...pointer(undefined, said)]) console.error(line);
		return EXIT.usage;
	}
	const json = rest.includes('--json');
	const io: Io = {
		json,
		cwd: process.cwd(),
		out: json ? () => {} : (line) => console.log(line),
		err: json ? () => {} : (line) => console.error(line)
	};
	try {
		if (json && !JSON_VERBS.has(verb)) throw new Usage(`quillmark ${verb} takes no --json`);
		const { run, spec } = VERBS[verb]!;
		const outcome = await run(parse(verb, rest, spec), io);
		if (outcome === undefined) return -1;
		if (json) console.log(JSON.stringify(outcome.report, null, 2));
		return outcome.code;
	} catch (err) {
		const code = err instanceof Usage ? EXIT.usage : EXIT.wrong;
		const { isQuillmarkError } = await import('@quillmark/wasm');
		const diagnostics: Diagnostic[] = isQuillmarkError(err)
			? err.diagnostics
			: [
					{
						severity: 'error',
						code: code === EXIT.usage ? 'quillmark::usage' : 'quillmark::failed',
						message: message(err)
					} as Diagnostic
				];
		if (json) {
			const report: Report = { ok: false, files: [], diagnostics: diagnostics.map(toReport) };
			console.log(JSON.stringify(report, null, 2));
		} else if (isQuillmarkError(err)) {
			const format = await formatter();
			for (const d of diagnostics) console.error(format(d));
		} else {
			console.error(`error: ${message(err)}`);
			if (err instanceof Usage && err.helps)
				for (const line of pointer(verb, message(err))) console.error(line);
		}
		return code;
	}
}

main(process.argv.slice(2)).then((code) => {
	// A server returns -1 and keeps the process alive.
	if (code >= 0) process.exitCode = code;
});
