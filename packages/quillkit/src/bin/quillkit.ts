#!/usr/bin/env node
/**
 * The Quillmark CLI, one bin over a quill's whole lifecycle. `render` and `check` share their
 * grammar with the native `quillmark` binary and accept every native invocation with the same
 * result (INVARIANTS §"The shared grammar"); every other verb is quillkit's own. `VERBS` below
 * is the spelling of every verb and its flags.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import type { Diagnostic } from 'quillmark';
import { build as pack } from '@quillmark/quiver/node';
import { adopt as adoptProject } from '../adopt.js';
import { checkDocument, checkQuill, failed, message, relocate, type Checked } from '../check.js';
import {
	CLIENTS,
	assertClient,
	layOut,
	siteOf,
	targetOf,
	writeSite,
	type Target as Deploy
} from '../deploy.js';
import { layStarter } from '../init.js';
import { RenderFailed, render as renderQuill } from '../render.js';
import { EXIT, said, toReport, type Report } from '../report.js';
import { EventStream, createStaticServer, listen, type Mount } from '../serve.js';
import {
	Usage,
	enclosingQuills,
	namesDocument,
	quillOfDocument,
	resolveTarget,
	type QuillAt,
	type Target
} from '../target.js';
import { serialize, watchCollection } from '../watch.js';

const HOST = 'localhost';
/** What the loop's stream says after each repack lands. Studio answers it with the carry
 *  it answers the dev server's signal with (INVARIANTS §"The document survives the quill"). */
const REPACKED = 'repacked';
/** The live loop's port, and a built deploy's beside it, so both can run at once. */
const PORTS = { serve: 5174, preview: 4174 };

const VERSION = (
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

interface Spec {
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

interface Args {
	words: string[];
	values: Map<string, string>;
	repeated: Map<string, string[]>;
	switches: Set<string>;
}

/** The verb's own arguments, refused where they name a flag it does not take or more words
 *  than it reads: read as absent, either would run the verb without what was asked. */
function parse(verb: string, args: string[], spec: Spec): Args {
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
			throw new Usage(`quillkit ${verb} takes no ${said}: ${gone[name]}`);
		if (name === '--json' && eq === -1) continue;
		if (switches.includes(name) && eq === -1) {
			out.switches.add(name);
			continue;
		}
		if (!values.includes(name) && !repeated.includes(name))
			throw new Usage(`quillkit ${verb} takes no ${said}`);
		const value = eq === -1 ? args[++i] : arg.slice(eq + 1);
		if (value === undefined || value === '' || (value.startsWith('-') && value !== '-'))
			throw new Usage(`${name} takes a value`);
		if (repeated.includes(name)) out.repeated.set(name, [...(out.repeated.get(name) ?? []), value]);
		else out.values.set(name, value);
	}
	if (out.words.length > words)
		throw new Usage(
			`quillkit ${verb} takes ${words === 0 ? 'no argument' : `at most ${words} argument${words === 1 ? '' : 's'}`}`
		);
	return out;
}

/** How a verb exits, and the report it prints under `--json`; the text a person reads is
 *  written through `Io` as it goes. */
interface Outcome {
	report: Report;
	code: number;
}

interface Io {
	json: boolean;
	cwd: string;
	out(line: string): void;
	err(line: string): void;
}

function portOf(args: Args, fallback: number): number {
	const said = args.values.get('--port');
	const port = Number(said ?? fallback);
	if (!Number.isInteger(port) || port < 0 || port > 65535)
		throw new Usage(`--port must be a port number, got "${said}"`);
	return port;
}

/** The address a target's front door is at: a client's page, or the quiver's index where
 *  there is no client. */
const frontDoor = (target: Deploy, port: number): string =>
	`http://${HOST}:${port}/${target === 'quiver' ? 'quiver/quiver.json' : ''}`;

/** `url` in the platform's browser. Best effort: a machine with no opener, a CI runner
 *  above all, serves on and says where. */
function openBrowser(url: string): void {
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

/** The quiver a serving or building verb runs over: the nearest one at or above the working
 *  directory. */
function quiverRoot(cwd: string): string {
	const root = enclosingQuills(cwd);
	if (root === undefined) throw new Usage(`${cwd} is in no quills/ folder, here or above`);
	return root;
}

async function formatter(): Promise<(d: Diagnostic) => string> {
	const { init } = await import('quillmark');
	const { formatDiagnostic } = await init();
	return (d) => formatDiagnostic(d);
}

const indent = (text: string): string => text.replace(/^/gm, '  ');

/** A new quiver in the named directory, else the working one: one quill that passes `check`
 *  and opens in `serve`. It refuses a directory that already holds a quiver rather than
 *  merging into it. */
async function init(args: Args, io: Io): Promise<Outcome> {
	const dir = args.words[0] ?? '.';
	const { at, wrotePackage, install } = await layStarter(resolve(io.cwd, dir));
	const steps = [
		...(resolve(io.cwd, dir) === io.cwd ? [] : [`cd ${JSON.stringify(dir)}`]),
		wrotePackage ? 'npm install' : `npm install --save-dev ${install}`,
		'npx quillkit serve --open'
	];
	const next = steps.join(' && ');
	io.out(`quillkit init: ${at}`);
	io.out('  quills/letter/0.1.0/ is the quill: Quill.yaml and plate.typ.');
	io.out(`\nNext:\n${steps.map((s) => `  ${s}`).join('\n')}`);
	return { code: EXIT.ok, report: { ok: true, files: [at], diagnostics: [], next } };
}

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
 *  where `--out` names; a local project is adopted where it stands without one. */
async function adopt(args: Args, io: Io): Promise<Outcome> {
	const source = args.words[0];
	if (source === undefined)
		throw new Usage('quillkit adopt takes a main .typ file or @preview/<name>');
	const adopted = await adoptProject({
		source,
		out: args.values.get('--out'),
		name: args.values.get('--name'),
		cwd: io.cwd
	});
	const format = await formatter();
	for (const said of adopted.warnings) io.err(format(said));
	const { quill, packages, fonts } = adopted;
	io.out(`quillkit adopt ${adopted.source}: quill '${quill.name}' at ${quill.path}`);
	for (const { spec, license } of packages)
		io.out(`  vendored ${spec} (${license ?? 'no licence named'})`);
	for (const family of fonts) io.out(`  carried ${family}`);
	io.out(await wrote(adopted.files, quill.path, io.cwd));
	io.out(`\nNext:\n  ${adopted.next}`);
	const { warnings, files, next, ...rest } = adopted;
	return {
		code: EXIT.ok,
		report: { ok: true, files, diagnostics: warnings.map(toReport), next, ...rest }
	};
}

/** Each quill a target holds, by label. */
function quillsOf(target: Target): QuillAt[] {
	if (target.kind === 'quill') return [target.quill];
	if (target.kind === 'quills') {
		const { quiver, root } = target;
		const names = quiver.quillNames();
		if (names.length === 0) throw new Error(`${join(root, 'quills')} holds no quills`);
		return names.flatMap((name) =>
			quiver.versionsOf(name).map((version) => {
				const ref = `${name}@${version}`;
				return {
					label: ref,
					locate: () => join(root, 'quills', name, version),
					load: () => quiver.getQuill(ref)
				};
			})
		);
	}
	return [];
}

async function check(args: Args, io: Io): Promise<Outcome> {
	const strict = args.switches.has('--strict');
	const regions = args.switches.has('--regions');
	const [first, ...rest] = args.words;
	const target =
		first === undefined || !namesDocument(first) ? await resolveTarget(first, io.cwd) : undefined;
	const documents = (target === undefined ? args.words : rest).map((d) => resolve(io.cwd, d));
	if (target?.kind === 'document') documents.unshift(target.path);
	if (regions && documents.length === 0) throw new Usage('--regions checks documents: name one');

	const { Engine } = await import('quillmark');
	const { loadSuite } = await import('@quillmark/fonts/node');
	// The suite the deployed clients build their engine over.
	const engine = new Engine({ fonts: await loadSuite() });
	const format = await formatter();

	const results: Checked[] = [];
	const notes: Diagnostic[] = [];
	if (target?.kind === 'quills' && existsSync(join(target.root, 'Quiver.yaml')))
		notes.push(
			said(
				'warning',
				'check::quiver_yaml_unread',
				`${relative(io.cwd, join(target.root, 'Quiver.yaml')) || 'Quiver.yaml'} is no longer read`,
				'A directory holding quills/ needs no other file: delete Quiver.yaml.'
			)
		);
	for (const note of notes) io.err(format(note));
	if (documents.length === 0) {
		for (const quill of quillsOf(target!)) results.push(await checkQuill(engine, quill));
	} else {
		for (const path of documents) {
			let quill: QuillAt;
			if (target?.kind === 'quill') quill = target.quill;
			else {
				let markdown: string;
				try {
					markdown = await readFile(path, 'utf8');
				} catch (err) {
					results.push({
						what: relative(io.cwd, path) || path,
						covered: [],
						diagnostics: [
							{
								severity: 'error',
								code: 'check::unreadable_document',
								message: `the document could not be read: ${message(err)}`
							} as Diagnostic
						]
					});
					continue;
				}
				try {
					quill = await quillOfDocument(
						path,
						markdown,
						io.cwd,
						target?.kind === 'quills' ? target : undefined
					);
				} catch (err) {
					const { isQuillmarkError } = await import('quillmark');
					results.push({
						what: relative(io.cwd, path) || path,
						covered: [],
						diagnostics: isQuillmarkError(err)
							? relocate(err.diagnostics, relative(io.cwd, path) || path)
							: [
									{
										severity: 'error',
										code: 'check::unreadable_document',
										message: message(err)
									} as Diagnostic
								]
					});
					continue;
				}
			}
			results.push(await checkDocument(engine, quill, path, io.cwd, regions));
		}
	}

	let passed = 0;
	for (const result of results) {
		const fails = failed(result, strict);
		const covered = result.covered.length > 0 ? ` (${result.covered.join(', ')})` : '';
		const printed = result.diagnostics.map(format).join('\n');
		if (fails) {
			io.err(
				`FAIL  ${result.what}${strict && !result.diagnostics.some((d) => d.severity === 'error') ? ' — warnings under --strict' : ''}`
			);
			io.err(indent(printed));
		} else {
			passed++;
			io.out(`pass  ${result.what}${covered}`);
			if (printed !== '') io.out(indent(printed));
		}
		if (result.regions !== undefined) {
			const { unreachable, coarse } = result.regions;
			io.out(`  ${unreachable.length} unreachable, ${coarse.length} coarse`);
			for (const field of unreachable) io.out(`    unreachable  ${field}`);
			for (const [field, by] of coarse) io.out(`    coarse       ${field} ← ${by}`);
		}
	}
	io.out(`\n${passed}/${results.length} passed`);
	const ok = passed === results.length;
	return {
		code: ok ? EXIT.ok : EXIT.wrong,
		report: {
			ok,
			files: [],
			diagnostics: [...notes, ...results.flatMap((r) => r.diagnostics)].map(toReport),
			checked: results.map((r) => ({
				what: r.what,
				ok: !failed(r, strict),
				covered: r.covered,
				diagnostics: r.diagnostics.map(toReport),
				...(r.regions === undefined ? {} : { regions: r.regions })
			}))
		}
	};
}

async function render(args: Args, io: Io): Promise<Outcome> {
	const [first, second] = args.words;
	let quill: QuillAt;
	let document: string | undefined;
	if (first !== undefined && namesDocument(first)) {
		if (second !== undefined)
			throw new Usage(`quillkit render takes one document, got ${first} and ${second}`);
		document = resolve(io.cwd, first);
	} else {
		const target = await resolveTarget(first, io.cwd);
		if (target.kind === 'quills')
			throw new Usage(
				`${first ?? target.root} holds a quills/ folder, and render takes one quill: name one of ${target.quiver.quillNames().join(', ')}`
			);
		if (target.kind === 'document') document = target.path;
		else quill = target.quill;
		if (second !== undefined) {
			if (document !== undefined)
				throw new Usage(`quillkit render takes one document, got ${first} and ${second}`);
			document = resolve(io.cwd, second);
		}
	}
	const blank = args.switches.has('--blank');
	if (blank && document !== undefined)
		throw new Usage('--blank renders the blank form, and a document was named');
	if (document !== undefined && !existsSync(document))
		throw new Usage(`${document} does not exist`);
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
			cwd: io.cwd
		});
		for (const d of rendered.diagnostics) io.err(format(d));
		if (rendered.stdout !== undefined) process.stdout.write(rendered.stdout);
		for (const file of rendered.files) io.out(file);
		return {
			code: EXIT.ok,
			report: { ok: true, files: rendered.files, diagnostics: rendered.diagnostics.map(toReport) }
		};
	} catch (err) {
		if (!(err instanceof RenderFailed)) throw err;
		io.err(`error: ${err.message}`);
		for (const d of err.diagnostics) io.err(format(d));
		return {
			code: EXIT.wrong,
			report: { ok: false, files: [], diagnostics: err.diagnostics.map(toReport) }
		};
	}
}

async function build(args: Args, io: Io): Promise<Outcome> {
	const target = targetOf(args.words[0], 'build');
	const root = quiverRoot(io.cwd);
	const said = args.values.get('--out');
	const at = await layOut({
		target,
		root,
		out: said === undefined ? join(root, 'dist') : resolve(io.cwd, said),
		drafts: args.switches.has('--drafts')
	});
	io.out(`quillkit build ${target}: ${at}`);
	return { code: EXIT.ok, report: { ok: true, files: [at], diagnostics: [] } };
}

/**
 * The local loop: pack the quiver into a served tree, serve the target's client over it,
 * and repack when the source changes. It always packs the drafts, being the author looking
 * at their own quiver (INVARIANTS §"The local loop").
 */
async function serve(args: Args, io: Io): Promise<Outcome | undefined> {
	const target = targetOf(args.words[0], 'serve');
	const port = portOf(args, PORTS.serve);
	const root = quiverRoot(io.cwd);
	// Under the quiver's `node_modules`, which is both out of the way and already excluded
	// from the watch, and one per target (INVARIANTS §"The local loop").
	const work = join(root, 'node_modules', '.quillkit', target);
	const out = join(work, 'quiver');
	const client = CLIENTS[target];
	if (client !== undefined) assertClient(client);

	const repack = serialize(() => pack(root, out, { drafts: true }));
	// Before the server, so the first request finds a whole generation rather than an empty
	// directory.
	await repack();
	if (client !== undefined) await writeSite(work, await siteOf(root));

	const mounts: Mount[] = [
		{ prefix: '/quiver', root: out },
		...(client === undefined
			? []
			: [
					{ prefix: '', root: work },
					{ prefix: '', root: client }
				])
	];
	// Studio is the one client that follows a repack, so no other target streams one.
	const events = target === 'studio' ? new EventStream() : undefined;
	const bound = await listen(
		createStaticServer(mounts, { cors: target === 'quiver', events }),
		port,
		HOST
	);

	const watcher = watchCollection(root, [work, join(root, 'dist')], () => {
		repack().then(
			() => {
				console.log('repacked');
				events?.send(REPACKED);
			},
			// A quiver mid-edit is invalid as often as not (a half-written `Quill.yaml`). A
			// failed pack never reaches the swap, so the last good generation stays served and
			// the failure is a line rather than an exit.
			(err: unknown) => console.error(`pack failed: ${message(err)}`)
		);
	});
	for (const signal of ['SIGINT', 'SIGTERM'] as const)
		process.on(signal, () => {
			watcher.close();
			process.exit(0);
		});

	const url = frontDoor(target, bound);
	io.out(`quillkit serve ${target}: ${url}`);
	io.out(`  quiver: ${root}`);
	if (target !== 'studio') io.out('  reload the page to pick up a repack.');
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

/** The target a deploy was built for, read off what its build left at the root. */
function builtTarget(dir: string): Deploy {
	if (existsSync(join(dir, 'index.html'))) return 'studio';
	if (existsSync(join(dir, 'quiver', 'quiver.json'))) return 'quiver';
	throw new Error(`${dir} holds no build: run \`quillkit build\` first`);
}

/** A built deploy, served as a static host serves it: at the root, a missing path a 404, and
 *  the host's cache rules on every response (INVARIANTS §"The deploy layout"). */
async function preview(args: Args, io: Io): Promise<Outcome | undefined> {
	const port = portOf(args, PORTS.preview);
	const dir = resolve(io.cwd, args.values.get('--out') ?? 'dist');
	const target = builtTarget(dir);
	const bound = await listen(
		createStaticServer([{ prefix: '', root: dir }], { caching: 'host' }),
		port,
		HOST
	);
	const url = frontDoor(target, bound);
	io.out(`quillkit preview ${target}: ${url}`);
	io.out(`  serving: ${dir}`);
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

interface Verb {
	run(args: Args, io: Io): Promise<Outcome | undefined>;
	spec: Spec;
	usage: string[];
	notes: string[];
}

const RENDER_GONE: Record<string, string> = {
	'--seed': 'the blank form is --blank',
	'--example': "the example is render's default where the quill declares one: drop --example",
	'--png': 'give -f png, or -o <file>.png',
	'--docx': 'give -f docx, or -o <file>.docx',
	'--stdout': 'give -o -'
};

const VERBS: Record<string, Verb> = {
	init: {
		run: init,
		spec: { words: 1 },
		usage: ['quillkit init [<dir>] [--json]'],
		notes: ['Lays a new quiver holding one starter quill, in <dir> or the working directory.']
	},
	adopt: {
		run: adopt,
		spec: { values: ['--out', '--name'], words: 1 },
		usage: [
			'quillkit adopt <main.typ|@preview/name[:version]> [-o|--out <dir>] [--name <quill_name>] [--json]'
		],
		notes: [
			'Makes a Typst project a quill where it stands, or in --out; a Typst Universe template needs --out.'
		]
	},
	check: {
		run: check,
		spec: { switches: ['--strict', '--regions'], words: Infinity },
		usage: [
			'quillkit check [<quill|quiver|name>] [<document.md> ...] [--strict] [--regions] [--json]'
		],
		notes: [
			'A quill alone: it loads, and its empty, blank and example documents render; any diagnostic on the example fails it.',
			"A quiver: every version of every quill, drafts included. Documents: each against its quill's schema.",
			'--strict fails on warnings; --regions renders each document and reports the fields no click reaches.'
		]
	},
	render: {
		run: render,
		spec: {
			values: ['--out', '--format', '--today', '--ppi', '--title'],
			repeated: ['--font'],
			switches: ['--blank'],
			words: 2,
			gone: RENDER_GONE
		},
		usage: [
			'quillkit render [<quill|name|document.md>] [<document.md>] [-o|--out <file>] [-f|--format pdf|docx|png|svg]',
			'                [--blank] [--font <file>]... [--today <YYYY-MM-DD>] [--ppi <n>] [--title <text>] [--json]'
		],
		notes: [
			"With no document it renders the quill's example, or the blank form where it declares none; --blank asks for the blank form.",
			'-o is a file whose extension picks the format; -o - writes to stdout. Without -o the file lands beside the document,',
			'or in the working directory as <quill>.<ext>. Pages of PNG or SVG are numbered: out-1.png, out-2.png.'
		]
	},
	build: {
		run: build,
		spec: { values: ['--out'], switches: ['--drafts'], words: 1 },
		usage: ['quillkit build [quiver|studio] [-o|--out <dir>] [-D|--drafts] [--json]'],
		notes: [
			'Lays the target, studio by default, into --out (dist); --drafts admits versions below 0.1.0.'
		]
	},
	serve: {
		run: serve,
		spec: { values: ['--port'], switches: ['--open'], words: 1 },
		usage: ['quillkit serve [quiver|studio] [-p|--port <n>] [--open]'],
		notes: [
			'Packs the enclosing quiver, drafts included, serves the target over it, and repacks on save.'
		]
	},
	preview: {
		run: preview,
		spec: { values: ['--out', '--port'], switches: ['--open'], words: 0 },
		usage: ['quillkit preview [-o|--out <dir>] [-p|--port <n>] [--open]'],
		notes: ['Serves the build in --out (dist) as a static host will.']
	}
};

/** Verbs that print one JSON object under `--json`; the servers print addresses and run on. */
const JSON_VERBS = new Set(['init', 'adopt', 'check', 'render', 'build']);

function usage(verb?: string): string {
	if (verb !== undefined && Object.hasOwn(VERBS, verb)) {
		const { usage, notes } = VERBS[verb]!;
		return ['Usage:', ...usage.map((u) => `  ${u}`), '', ...notes].join('\n');
	}
	return [
		'Usage:',
		...Object.values(VERBS).flatMap((v) => v.usage.map((u) => `  ${u}`)),
		'',
		'A verb acts on a quill directory or .quill file, a quiver directory, a document, a quill name',
		'in the enclosing quiver, or, given none, the quill or quiver the working directory is in.',
		'quillkit <verb> --help prints that verb alone; quillkit --version prints the version.'
	].join('\n');
}

async function main(argv: string[]): Promise<number> {
	const [verb, ...rest] = argv;
	if (verb === '--version' || verb === '-V') {
		console.log(`quillkit ${VERSION}`);
		return EXIT.ok;
	}
	const asksHelp = verb === 'help' || argv.some((arg) => arg === '--help' || arg === '-h');
	// Own keys only: `in` reaches `Object.prototype`, and `quillkit toString` is a usage line
	// rather than a call onto whatever it found.
	const known = verb !== undefined && Object.hasOwn(VERBS, verb);
	if (asksHelp) {
		console.log(usage(verb === 'help' ? rest[0] : known ? verb : undefined));
		return EXIT.ok;
	}
	if (!known) {
		if (verb !== undefined && rest.includes('--json')) {
			const report: Report = {
				ok: false,
				files: [],
				diagnostics: [
					{ severity: 'error', code: 'quillkit::usage', message: `quillkit has no verb "${verb}"` }
				]
			};
			console.log(JSON.stringify(report, null, 2));
			return EXIT.usage;
		}
		if (verb !== undefined) console.error(`error: quillkit has no verb "${verb}"`);
		console.error(usage());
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
		if (json && !JSON_VERBS.has(verb)) throw new Usage(`quillkit ${verb} takes no --json`);
		const { run, spec } = VERBS[verb]!;
		const outcome = await run(parse(verb, rest, spec), io);
		if (outcome === undefined) return -1;
		if (json) console.log(JSON.stringify(outcome.report, null, 2));
		return outcome.code;
	} catch (err) {
		const code = err instanceof Usage ? EXIT.usage : EXIT.wrong;
		const { isQuillmarkError } = await import('quillmark');
		const diagnostics: Diagnostic[] = isQuillmarkError(err)
			? err.diagnostics
			: [
					{
						severity: 'error',
						code: code === EXIT.usage ? 'quillkit::usage' : 'quillkit::failed',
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
			if (err instanceof Usage) console.error(usage(verb));
		}
		return code;
	}
}

main(process.argv.slice(2)).then((code) => {
	// A server returns -1 and keeps the process alive.
	if (code >= 0) process.exitCode = code;
});
