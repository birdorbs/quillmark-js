#!/usr/bin/env node
/**
 * The Quillmark CLI, one bin over a quill's whole lifecycle. `render` and `check` share their
 * grammar with the native `quillmark-cli` binary and accept every native invocation with the same
 * result (INVARIANTS §"The shared grammar"); every other verb is quillmark's own. `VERBS` below
 * is the spelling of every verb and its flags.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { Diagnostic } from '@quillmark/wasm';
import { build as packQuills, buildQuill } from '@quillmark/quiver/node';
import { adopt as adoptProject } from '../adopt.js';
import { checkDocument, checkQuill, failed, message, relocate, type Checked } from '../check.js';
import {
	assertClient,
	isQuillDir,
	layOut,
	pack,
	rootOf,
	siteOf,
	writeSite,
	type Source
} from '../deploy.js';
import { layStarter } from '../init.js';
import { OUT, SKILL, STUDIO, inQuill, within } from '../paths.js';
import { RenderFailed, located, render as renderQuill } from '../render.js';
import { EXIT, collapsed, said, toReport, type Report } from '../report.js';
import { EventStream, createStaticServer, listen, type Mount } from '../serve.js';
import {
	Usage,
	enclosing,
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
const PORTS = { studio: 5174, preview: 4174 };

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

/** The names `--allow-host` adds to the ones a server answers. */
const allowHosts = (args: Args): string[] => args.repeated.get('--allow-host') ?? [];

const frontDoor = (port: number): string => `http://${HOST}:${port}/`;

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

/** What a site-making verb acts on: the target `word` names, or the working directory's, as
 *  a quill or a `quills/` folder. A document is `check`'s and `render`'s alone. */
async function sourceOf(verb: string, word: string | undefined, cwd: string): Promise<Source> {
	let target: Target;
	let source: Source | undefined;
	try {
		target = await resolveTarget(word, cwd);
		if (target.kind === 'quills') source = { kind: 'quills', root: target.root };
		else if (target.kind === 'quill') source = { kind: 'quill', path: target.quill.locate() };
	} catch (err) {
		const gone = word === undefined ? undefined : TARGET_GONE[verb]?.[word];
		if (gone !== undefined) throw new Usage(`quillmark ${verb} takes no target ${word}: ${gone}`);
		throw err;
	}
	if (source !== undefined) return source;
	throw new Usage(
		`quillmark ${verb} takes a quill or a quills/ folder, and ${word} is a document: \`npx quillmark render ${word}\` renders it`
	);
}

async function formatter(): Promise<(d: Diagnostic) => string> {
	const { init } = await import('@quillmark/wasm');
	const { formatDiagnostic } = await init();
	return (d) => formatDiagnostic(d);
}

const indent = (text: string): string => text.replace(/^/gm, '  ');

/** `diagnostics` as text, one entry for each warning repeated (`collapsed`). */
const printed = (diagnostics: Diagnostic[], format: (d: Diagnostic) => string): string[] =>
	collapsed(diagnostics).map(({ diagnostic, count }) =>
		count === 1 ? format(diagnostic) : `${format(diagnostic)}\n  ${count} times; --json lists each`
	);

/** A new quill in the named directory, else the working one, named after it: `Quill.yaml`
 *  and `plate.typ`, which pass `check` and open in `studio`. It refuses a directory already
 *  holding either rather than merging into it. */
async function init(args: Args, io: Io): Promise<Outcome> {
	const dir = args.words[0] ?? '.';
	const { at, name, files } = await layStarter(resolve(io.cwd, dir));
	const steps = [
		...(resolve(io.cwd, dir) === io.cwd ? [] : [`cd ${JSON.stringify(dir)}`]),
		'npx quillmark studio --open'
	];
	const next = steps.join(' && ');
	io.out(`quillmark init: quill '${name}' at ${at}`);
	io.out(`  wrote ${files.join(', ')}`);
	io.out(`\nNext:\n${steps.map((s) => `  ${s}`).join('\n')}`);
	return {
		code: EXIT.ok,
		report: { ok: true, files: files.map((f) => join(at, f)), diagnostics: [], next, name }
	};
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

	const { Engine } = await import('@quillmark/wasm');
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
		for (const quill of quillsOf(target!)) results.push(await checkQuill(engine, quill, io.cwd));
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
					const { isQuillmarkError } = await import('@quillmark/wasm');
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
		const text = printed(result.diagnostics, (d) =>
			format(result.quill === undefined ? d : located(d, result.quill, io.cwd))
		).join('\n');
		if (fails) {
			io.err(
				`FAIL  ${result.what}${strict && !result.diagnostics.some((d) => d.severity === 'error') ? ' — warnings under --strict' : ''}`
			);
			io.err(indent(text));
		} else {
			passed++;
			io.out(`pass  ${result.what}${covered}`);
			if (text !== '') io.out(indent(text));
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

/** The studio site, client and packed quills, laid into `-o`, else `dist/` at a `quills/`
 *  folder's root or in the working directory. */
async function build(args: Args, io: Io): Promise<Outcome> {
	const source = await sourceOf('build', args.words[0], io.cwd);
	const said = args.values.get('--out');
	const dist = join(source.kind === 'quills' ? source.root : io.cwd, 'dist');
	// Into the quill's out/ rather than in it where the working directory is the quill
	// (INVARIANTS §"A build or a pack lands outside a quill").
	const out =
		said !== undefined
			? resolve(io.cwd, said)
			: isQuillDir(source) && within(rootOf(source), dist)
				? join(rootOf(source), OUT, 'dist')
				: dist;
	const at = await layOut({ source, out, drafts: args.switches.has('--drafts') });
	io.out(`quillmark build: ${at}`);
	return { code: EXIT.ok, report: { ok: true, files: [at], diagnostics: [] } };
}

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
async function packVerb(args: Args, io: Io): Promise<Outcome> {
	const source = await sourceOf('pack', args.words[0], io.cwd);
	const said = args.values.get('--out');
	if (source.kind === 'quills') {
		if (said === undefined)
			throw new Usage(
				`quillmark pack writes the quills in ${source.root} as a directory: name it with -o <dir>`
			);
		const out = resolve(io.cwd, said);
		const packed = await packQuills(source.root, out, { drafts: args.switches.has('--drafts') });
		io.out(
			`quillmark pack: ${packed.length} ${packed.length === 1 ? 'quill' : 'quills'}, ${held(
				packed.reduce((sum, q) => sum + q.files, 0),
				packed.reduce((sum, q) => sum + q.bytes, 0)
			)}, to ${relative(io.cwd, out) || out}`
		);
		return { code: EXIT.ok, report: { ok: true, files: [out], diagnostics: [] } };
	}
	if (said !== undefined && !said.endsWith('.quill'))
		throw new Usage(`-o names the .quill file pack writes, and ${said} is not one`);
	const work = await mkdtemp(join(tmpdir(), 'quillmark-pack-'));
	try {
		const { name, version, bundle, files, bytes } = await buildQuill(source.path, work);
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

/**
 * The local loop: pack the target into a served tree, serve studio over it, and repack when
 * a directory's source changes; a `.quill` is packed once and served as it is. It always
 * packs the drafts, being the author looking at their own quills (INVARIANTS §"The local
 * loop").
 */
async function studio(args: Args, io: Io): Promise<Outcome | undefined> {
	const source = await sourceOf('studio', args.words[0], io.cwd);
	const port = portOf(args, PORTS.studio);
	assertClient(STUDIO);
	// Its own directory per run, outside the source, so nothing in it is a source change
	// and no two runs share one (INVARIANTS §"The local loop").
	const work = await mkdtemp(join(tmpdir(), 'quillmark-studio-'));
	const cleanup = () => rmSync(work, { recursive: true, force: true });
	process.on('exit', cleanup);
	const out = join(work, 'quiver');

	const repack = serialize(() => pack(source, out, true));
	// Before the server, so the first request finds a whole generation rather than an empty
	// directory.
	await repack();
	await writeSite(work, await siteOf(source));

	const mounts: Mount[] = [
		{ prefix: '/quiver', root: out },
		{ prefix: '', root: work },
		{ prefix: '', root: STUDIO }
	];
	const events = new EventStream();
	const bound = await listen(
		createStaticServer(mounts, { events, allowHosts: allowHosts(args) }),
		port,
		HOST
	);

	const root = rootOf(source);
	const watched = source.kind === 'quills' || isQuillDir(source);
	const watcher = watched
		? watchCollection(root, [join(root, 'dist')], () => {
				repack().then(
					() => {
						console.log('repacked');
						events.send(REPACKED);
					},
					// A quill mid-edit is invalid as often as not (a half-written `Quill.yaml`). A
					// failed pack never reaches the swap, so the last good generation stays served
					// and the failure is a line rather than an exit.
					(err: unknown) => console.error(`pack failed: ${message(err)}`)
				);
			})
		: undefined;
	for (const signal of ['SIGINT', 'SIGTERM'] as const)
		process.on(signal, () => {
			watcher?.close();
			process.exit(0);
		});

	const url = frontDoor(bound);
	io.out(`quillmark studio: ${url}`);
	io.out(
		source.kind === 'quills'
			? `  the quills in ${join(root, 'quills')}, repacked on save`
			: watched
				? `  the quill at ${root}, repacked on save`
				: `  ${root}, as it is`
	);
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

/** Where `build` lays its site with no `-o`, run from `cwd`: `out/dist/` in the lone quill it
 *  is in, `dist/` at the root of the `quills/` folder it is in, else `dist/` here. */
function defaultBuild(cwd: string): string {
	const found = enclosing(cwd);
	if (found?.holds === 'quill') return join(found.dir, OUT, 'dist');
	return join(found?.holds === 'quills' ? found.dir : cwd, 'dist');
}

/** A built deploy, served as a static host serves it: at the root, a missing path a 404, and
 *  the host's cache rules on every response (INVARIANTS §"The deploy layout"). */
async function preview(args: Args, io: Io): Promise<Outcome | undefined> {
	const port = portOf(args, PORTS.preview);
	const said = args.values.get('--out');
	const dir = said === undefined ? defaultBuild(io.cwd) : resolve(io.cwd, said);
	if (!existsSync(join(dir, 'index.html')))
		throw new Error(
			`${relative(io.cwd, dir) || '.'} holds no build: run \`npx quillmark build\` first`
		);
	const bound = await listen(
		createStaticServer([{ prefix: '', root: dir }], {
			caching: 'host',
			allowHosts: allowHosts(args)
		}),
		port,
		HOST
	);
	const url = frontDoor(bound);
	io.out(`quillmark preview: ${url}`);
	io.out(`  serving: ${dir}`);
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

/** The reference pages under `skill/`, by name: `README` and each other page's file name
 *  without `.md`. */
async function pages(): Promise<Map<string, string>> {
	const files = (await readdir(SKILL)).filter((f) => f.endsWith('.md')).sort();
	const named = files.map((f) => [f.slice(0, -3), join(SKILL, f)] as const);
	return new Map([
		...named.filter(([n]) => n === 'README'),
		...named.filter(([n]) => n !== 'README')
	]);
}

/** One reference page printed whole, or with none named, the list of them. */
async function docs(args: Args, io: Io): Promise<Outcome> {
	const all = await pages();
	const asked = args.words[0];
	if (asked === undefined) {
		io.out(`quillmark ${VERSION}: the reference for building a quill, in ${SKILL}`);
		for (const [name, path] of all) {
			const title = /^# (.+)$/m.exec(await readFile(path, 'utf8'))?.[1] ?? '';
			io.out(`  ${name.padEnd(16)}${title}`);
		}
		io.out(
			`\nPrint one with \`npx quillmark docs <page>\`. The scripts are in ${join(SKILL, 'scripts')}.`
		);
		return { code: EXIT.ok, report: { ok: true, files: [], diagnostics: [] } };
	}
	const name = asked.replace(/\.md$/i, '');
	const path = all.get(name) ?? all.get(name.toUpperCase());
	if (path === undefined)
		throw new Usage(`quillmark docs has no page ${asked}: ${[...all.keys()].join(', ')}`);
	process.stdout.write(await readFile(path, 'utf8'));
	return { code: EXIT.ok, report: { ok: true, files: [path], diagnostics: [] } };
}

interface Verb {
	run(args: Args, io: Io): Promise<Outcome | undefined>;
	spec: Spec;
	/** Its line in the top-level help: the words after `quillmark`, and what it does. */
	summary: [string, string];
	/** Its own help, every argument and option, one line each. */
	help: string;
}

const RENDER_GONE: Record<string, string> = {
	'--seed': 'the blank form is --blank',
	'--example': "the example is render's default where the quill declares one: drop --example",
	'--png': 'give -f png, or -o <file>.png',
	'--docx': 'give -f docx, or -o <file>.docx',
	'--stdout': 'give -o -'
};

const JSON_OPTION = '      --json            Print one JSON report on stdout and nothing else.';
const QUILL_OR_FOLDER = [
	'  <quill>               A directory holding Quill.yaml, a .quill file, a',
	"                        quills/ folder, or a quill's name in it. Default: the",
	'                        quill or quills/ folder you are in.'
];

const VERBS: Record<string, Verb> = {
	init: {
		run: init,
		spec: { words: 1 },
		summary: ['init [<dir>]', 'Start a new quill: Quill.yaml and plate.typ'],
		help: [
			'quillmark init: start a new quill, Quill.yaml and plate.typ.',
			'',
			'Usage: quillmark init [<dir>] [options]',
			'',
			'  <dir>                 Where to lay it, created if missing. Default: here.',
			'                        The quill is named after the directory.',
			'',
			'Options:',
			JSON_OPTION,
			'',
			'A directory already holding Quill.yaml or plate.typ is refused.',
			'',
			'Examples:',
			'  quillmark init my-letter            A quill named my_letter in my-letter/'
		].join('\n')
	},
	adopt: {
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
			'Run it again after adding an import or a font, and it adds what is missing;',
			'Quill.yaml is kept as it is, and nothing is removed.',
			'',
			'Examples:',
			'  quillmark adopt main.typ            This project, here',
			'  quillmark adopt @preview/charged-ieee'
		].join('\n')
	},
	render: {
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
	},
	check: {
		run: check,
		spec: { switches: ['--strict', '--regions'], words: Infinity },
		summary: ['check', 'Check the quill renders, or documents against its fields'],
		help: [
			'quillmark check: check a quill renders, or documents against its fields.',
			'',
			'Usage: quillmark check [<quill>] [<document.md> ...] [options]',
			'',
			...QUILL_OR_FOLDER,
			"  <document.md>         Documents to check against their quill's fields.",
			'                        Without one, the quill itself is checked: it loads,',
			'                        and its empty document, blank form and example render.',
			'',
			'Options:',
			'      --strict          Fail on warnings too.',
			'      --regions         Also report the filled fields no click on the page',
			'                        reaches.',
			JSON_OPTION,
			'',
			'Exit 0 when everything passes, 1 when something fails, 2 when the command',
			'is wrong.',
			'',
			'Examples:',
			'  quillmark check                     The quill you are in',
			'  quillmark check --strict            The same, failing on warnings, for CI',
			'  quillmark check letter.md memo.md   Two documents against their quills'
		].join('\n')
	},
	studio: {
		run: studio,
		spec: { values: ['--port'], repeated: ['--allow-host'], switches: ['--open'], words: 1 },
		summary: ['studio', 'Open the quill in the browser, reloading on every save'],
		help: [
			'quillmark studio: open the quill in the browser, reloading on every save.',
			'',
			'Usage: quillmark studio [<quill>] [options]',
			'',
			...QUILL_OR_FOLDER,
			'',
			'Options:',
			'      --open            Open it in your browser.',
			`  -p, --port <n>        Default: ${PORTS.studio}.`,
			'      --allow-host <h>  Also answer requests for <h>, such as a forwarded',
			"                        port's host name; repeat for more. Default: localhost",
			'                        only.',
			'',
			'Versions below 0.1.0 are included, and a .quill file is served as it is.',
			'Stop it with Ctrl-C.',
			'',
			'Examples:',
			'  quillmark studio --open'
		].join('\n')
	},
	pack: {
		run: packVerb,
		spec: { values: ['--out'], switches: ['--drafts'], words: 1 },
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
			'                        A quills/ folder: the directory to write, needed.',
			'  -D, --drafts          From a quills/ folder, include versions below 0.1.0.',
			JSON_OPTION,
			'',
			'Examples:',
			'  quillmark pack                      out/letter-1.0.0.quill, in a quill',
			'  quillmark pack . -o public/quills   Every quill in quills/, for a web app'
		].join('\n')
	},
	build: {
		run: build,
		spec: { values: ['--out'], switches: ['--drafts'], words: 1 },
		summary: ['build', 'Build a static site that fills in and renders the quill'],
		help: [
			'quillmark build: build a static site that fills in and renders the quill.',
			'',
			'Usage: quillmark build [<quill>] [options]',
			'',
			...QUILL_OR_FOLDER,
			'',
			'Options:',
			'  -o, --out <dir>       Default: dist/ beside quills/, out/dist/ in a quill,',
			'                        or dist/ here.',
			'  -D, --drafts          From a quills/ folder, include versions below 0.1.0.',
			JSON_OPTION,
			'',
			'It does not check the quill: run quillmark check first.',
			'',
			'Examples:',
			'  quillmark build -o ../site && quillmark preview -o ../site'
		].join('\n')
	},
	preview: {
		run: preview,
		spec: {
			values: ['--out', '--port'],
			repeated: ['--allow-host'],
			switches: ['--open'],
			words: 0
		},
		summary: ['preview', 'Serve that site locally, as a host will'],
		help: [
			'quillmark preview: serve a built site locally, as a static host will.',
			'',
			'Usage: quillmark preview [options]',
			'',
			'Options:',
			"  -o, --out <dir>       The build to serve. Default: build's own default.",
			'      --open            Open it in your browser.',
			`  -p, --port <n>        Default: ${PORTS.preview}.`,
			'      --allow-host <h>  Also answer requests for <h>; repeat for more.',
			'',
			'Examples:',
			'  quillmark build && quillmark preview --open'
		].join('\n')
	},
	docs: {
		run: docs,
		spec: { words: 1 },
		summary: ['docs [<page>]', 'Print the guide to building a quill'],
		help: [
			'quillmark docs: print the guide to building a quill.',
			'',
			'Usage: quillmark docs [<page>]',
			'',
			'  <page>                A page to print. Default: list them.',
			'',
			'Examples:',
			'  quillmark docs from-typst'
		].join('\n')
	}
};

/** The top-level help's groups, each verb under the stage of a quill's life it serves. */
const GROUPS: [string, string[]][] = [
	['Make a quill', ['init', 'adopt']],
	['Work on it', ['render', 'check', 'studio']],
	['Publish it', ['pack', 'build', 'preview']],
	['Reference', ['docs']]
];

/** Verbs that are gone, each with the line naming its replacement. */
const VERB_GONE: Record<string, string> = {
	serve: 'quillmark serve is `npx quillmark studio`'
};

/** The word a Typst author reaches for first, with the verbs that do it. */
const VERB_HABIT: Record<string, string> = {
	compile:
		'`npx quillmark render` renders a quill; `npx quillmark adopt main.typ` makes a Typst project one'
};

/** Verbs that print one JSON object under `--json`; the servers print addresses and run on. */
const JSON_VERBS = new Set(['init', 'adopt', 'check', 'render', 'build', 'pack']);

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
		`quillmark ${VERSION}: make, render and publish quills, the forms people fill in`,
		'and render to PDF or Word.',
		'',
		'Usage: quillmark <verb> [<quill>] [options]',
		'',
		verbs.join('\n\n'),
		'',
		'A verb works on the quill you are in unless you name one: a directory',
		"holding Quill.yaml, a .quill file, a quills/ folder or a quill's name in it.",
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
			if (err instanceof Usage) for (const line of pointer(verb, message(err))) console.error(line);
		}
		return code;
	}
}

main(process.argv.slice(2)).then((code) => {
	// A server returns -1 and keeps the process alive.
	if (code >= 0) process.exitCode = code;
});
