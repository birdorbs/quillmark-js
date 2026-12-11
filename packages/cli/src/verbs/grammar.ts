/** What every verb is made of: its argument grammar, the `Io` it writes through, and the
 *  shared helpers two or more verbs call. */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Diagnostic } from '@quillmark/wasm';
import type { Source } from '../app/lay.js';
import type { Report } from '../report.js';
import { collapsed } from '../report.js';
import { Usage, resolveTarget, type Target } from '../quill/target.js';

export const VERSION = (
	JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
		version: string;
	}
).version;

/** The other spellings of a flag: its short one, and the native CLI's long one. */
const SHORT: Record<string, string> = {
	'-o': '--out',
	'--output': '--out',
	'-p': '--port',
	'-D': '--drafts',
	'-f': '--format'
};

export interface Spec {
	/** Flags taking a value, spelled `--name value` or `--name=value`. */
	values?: string[];
	/** Flags taking a value that may be given more than once. */
	repeated?: string[];
	/** Flags taking none. */
	switches?: string[];
	/** How many bare words the verb takes after it. */
	words: number;
	/** Spellings this verb no longer takes, each with the line naming its replacement. */
	gone?: Record<string, string>;
}

export interface Args {
	words: string[];
	values: Map<string, string>;
	repeated: Map<string, string[]>;
	switches: Set<string>;
}

/** The verb's own arguments, refused where they name a flag it does not take or more words
 *  than it reads: read as absent, either would run the verb without what was asked. */
export function parse(verb: string, args: string[], spec: Spec): Args {
	const { values = [], repeated = [], switches = [], words, gone = {} } = spec;
	const out: Args = { words: [], values: new Map(), repeated: new Map(), switches: new Set() };
	for (let i = 0; i < args.length; i++) {
		const arg = args[i]!;
		// `-o -` is stdout, and a lone `-` is a word.
		if (!arg.startsWith('-') || arg === '-') {
			out.words.push(arg);
			continue;
		}
		const eq = arg.indexOf('=');
		const said = eq === -1 ? arg : arg.slice(0, eq);
		const name = SHORT[said] ?? said;
		if (Object.hasOwn(gone, name))
			throw new Usage(`quillmark ${verb} takes no ${said}: ${gone[name]}`);
		if (name === '--json' && eq === -1) continue;
		if (switches.includes(name) && eq === -1) {
			out.switches.add(name);
			continue;
		}
		if (!values.includes(name) && !repeated.includes(name))
			throw new Usage(`quillmark ${verb} takes no ${said}`);
		const value = eq === -1 ? args[++i] : arg.slice(eq + 1);
		if (value === undefined || value === '' || (value.startsWith('-') && value !== '-'))
			throw new Usage(`${said} takes a value`);
		if (repeated.includes(name)) out.repeated.set(name, [...(out.repeated.get(name) ?? []), value]);
		else out.values.set(name, value);
	}
	if (out.words.length > words)
		throw new Usage(
			`quillmark ${verb} takes ${words === 0 ? 'no argument' : `at most ${words} argument${words === 1 ? '' : 's'}`}`
		);
	return out;
}

/** How a verb exits, and the report it prints under `--json`; the text a person reads is
 *  written through `Io` as it goes. */
export interface Outcome {
	report: Report;
	code: number;
}

export interface Io {
	json: boolean;
	cwd: string;
	out(line: string): void;
	err(line: string): void;
}

export interface Verb {
	run(args: Args, io: Io): Promise<Outcome | undefined>;
	spec: Spec;
	/** Its line in the top-level help: the words after `quillmark`, and what it does. */
	summary: [string, string];
	/** Its own help, every argument and option, one line each. */
	help: string;
}

export const HOST = 'localhost';

export const frontDoor = (port: number): string => `http://${HOST}:${port}/`;

export function portOf(args: Args, fallback: number): number {
	const said = args.values.get('--port');
	const port = Number(said ?? fallback);
	if (!Number.isInteger(port) || port < 0 || port > 65535)
		throw new Usage(`--port must be a port number, got "${said}"`);
	return port;
}

/** The names `--allow-host` adds to the ones a server answers. */
export const allowHosts = (args: Args): string[] => args.repeated.get('--allow-host') ?? [];

/** `url` in the platform's browser. Best effort: a machine with no opener, a CI runner
 *  above all, serves on and says where. */
export function openBrowser(url: string): void {
	const [command, args] =
		process.platform === 'darwin'
			? ['open', [url]]
			: process.platform === 'win32'
				? ['cmd', ['/c', 'start', '""', url]]
				: ['xdg-open', [url]];
	try {
		const child = spawn(command, args, { stdio: 'ignore', detached: true });
		child.on('error', () => console.error(`  no browser opener here: open ${url} yourself.`));
		child.unref();
	} catch {
		console.error(`  no browser opener here: open ${url} yourself.`);
	}
}

/** The words `studio` and `build` once took as a target, each with what replaces it. A bare
 *  word is a quill's name now, so one of these is read as a target only where it names no
 *  quill. */
const TARGET_GONE: Record<string, Record<string, string>> = {
	build: {
		studio: 'build always lays the studio site: drop the word',
		quiver: 'the packed quills alone are `quillmark pack -o <dir>`'
	},
	studio: {
		studio: 'studio takes a quill or a quills/ folder: drop the word',
		quiver:
			'studio always serves the studio client; the packed quills alone are `quillmark pack -o <dir>`'
	}
};

/** The file a built quiver holds at its root. */
const QUIVER_JSON = 'quiver.json';

/**
 * What a site-making verb acts on: the target `word` names, else the one `app.yaml`'s `quills`
 * names, else the working directory's, as a quill or a `quills/` folder. `built` takes a
 * directory `pack` wrote, served as it is. A document is `check`'s and `render`'s alone.
 */
export async function sourceOf(
	verb: string,
	word: string | undefined,
	cwd: string,
	{ app, built = false }: { app?: string; built?: boolean } = {}
): Promise<Source> {
	const named = word ?? app;
	if (built && named !== undefined && existsSync(join(resolve(cwd, named), QUIVER_JSON)))
		return { kind: 'built', root: resolve(cwd, named) };
	let target: Target;
	let source: Source | undefined;
	try {
		target = await resolveTarget(named, cwd);
		if (target.kind === 'quills') source = { kind: 'quills', root: target.root };
		else if (target.kind === 'quill') source = { kind: 'quill', path: target.quill.locate() };
	} catch (err) {
		const gone = word === undefined ? undefined : TARGET_GONE[verb]?.[word];
		if (gone !== undefined) throw new Usage(`quillmark ${verb} takes no target ${word}: ${gone}`);
		throw err;
	}
	if (source !== undefined) return source;
	throw new Usage(
		`quillmark ${verb} takes a quill or a quills/ folder, and ${named} is a document: \`npx quillmark render ${named}\` renders it`
	);
}

export async function formatter(): Promise<(d: Diagnostic) => string> {
	const { init } = await import('@quillmark/wasm');
	const { formatDiagnostic } = await init();
	return (d) => formatDiagnostic(d);
}

export const indent = (text: string): string => text.replace(/^/gm, '  ');

/** `diagnostics` as text, one entry for each warning repeated (`collapsed`). */
export const printed = (diagnostics: Diagnostic[], format: (d: Diagnostic) => string): string[] =>
	collapsed(diagnostics).map(({ diagnostic, count }) =>
		count === 1 ? format(diagnostic) : `${format(diagnostic)}\n  ${count} times; --json lists each`
	);

export const JSON_OPTION =
	'      --json            Print one JSON report on stdout and nothing else.';
export const QUILL_OR_FOLDER = [
	'  <quill>               A directory holding Quill.yaml, a .quill file, a',
	"                        quills/ folder, or a quill's name in it. Default: the",
	'                        quill or quills/ folder you are in.'
];
