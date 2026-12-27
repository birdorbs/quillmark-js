/**
 * What a verb acts on (INVARIANTS §"What a verb acts on"): a quill's directory or `.quill`
 * file, a directory holding `quills/`, a document, a quill's name in the enclosing `quills/`,
 * or, with nothing named, the quill or `quills/` the working directory is in.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { Quill } from '@quillmark/wasm';
import { fromDir, readQuillTree, type Quiver } from '@quillmark/quiver/node';
import { parse as parseYaml } from 'yaml';

export const QUILL_YAML = 'Quill.yaml';
/** The folder of quills, each at `quills/<name>/<x.y.z>/`. */
export const QUILLS = 'quills';

/** One quill, loaded on demand. */
export interface QuillAt {
	/** How the quill is named in output: `name@version` from a `quills/` folder, else its path. */
	label: string;
	/** Whether the quill is the working directory itself, which its label names poorly. */
	here?: boolean;
	load(): Promise<Quill>;
	/** The quill's directory or `.quill` file on disk. */
	locate(): string;
}

export type Target =
	| { kind: 'quill'; quill: QuillAt }
	| { kind: 'quills'; root: string; quiver: Quiver }
	| { kind: 'document'; path: string };

/** A refusal of what was typed, which exits 2 rather than 1. */
export class Usage extends Error {
	/** Whether the verb's `--help` would help: not for a file the invocation read. */
	readonly helps: boolean = true;
}

const NAME = /^[a-z][a-z0-9_]*(@[0-9A-Za-z.+-]+)?$/;

/** A bare snake_case word, with an optional `@version`, is a name; anything else a path. */
export const isName = (word: string): boolean => NAME.test(word);

const isDocument = (path: string): boolean => /\.(md|markdown)$/i.test(path);

/** A version directory's name under `quills/<name>/`. */
export const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const entries = (dir: string): string[] => {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
};

/**
 * Whether `dir` holds a `quills/` folder that holds at least one quill at
 * `quills/<name>/<x.y.z>/Quill.yaml`. A `quills/` with none is somebody else's folder of that
 * name, and the walk up passes it (INVARIANTS §"What a verb acts on").
 */
export function holdsQuills(dir: string): boolean {
	const folder = join(dir, QUILLS);
	return entries(folder).some((name) =>
		entries(join(folder, name)).some(
			(version) => VERSION.test(version) && existsSync(join(folder, name, version, QUILL_YAML))
		)
	);
}

/** Where a quill in a `quills/` folder sits, as quiver's refusals name it. */
const LAYOUT = `${QUILLS}/<quill.name>/<quill.version>/`;

/** The `quill.name` and `quill.version` the `Quill.yaml` at `file` declares, where it parses. */
function declared(file: string): { name?: unknown; version?: unknown } {
	try {
		const parsed = parseYaml(readFileSync(file, 'utf8')) as {
			quill?: { name?: unknown; version?: unknown };
		} | null;
		return parsed?.quill ?? {};
	} catch {
		return {};
	}
}

/** Each `Quill.yaml` in the `quills/` folder in `dir` short of a version directory, where no
 *  folder verb reads it, and the directory it belongs in. Paths are relative to `cwd`. */
export function misplacedIn(dir: string, cwd: string): { file: string; to: string }[] {
	const folder = join(dir, QUILLS);
	const found: { file: string; to: string }[] = [];
	for (const at of [folder, ...entries(folder).map((name) => join(folder, name))]) {
		const file = join(at, QUILL_YAML);
		if (!existsSync(file)) continue;
		const { name, version } = declared(file);
		const to = join(
			folder,
			typeof name === 'string' ? name : at === folder ? '<quill.name>' : basename(at),
			typeof version === 'string' ? version : '<quill.version>'
		);
		found.push({ file: relative(cwd, file), to: `${relative(cwd, to)}/` });
	}
	return found;
}

/** Each version directory in the `quills/` folder in `dir` with no `Quill.yaml` yet, which every
 *  folder verb passes over, relative to `cwd`. */
export function unfinishedIn(dir: string, cwd: string): string[] {
	const folder = join(dir, QUILLS);
	return entries(folder).flatMap((name) =>
		entries(join(folder, name))
			.filter((version) => VERSION.test(version))
			.map((version) => join(folder, name, version))
			.filter((at) => statSync(at).isDirectory() && !existsSync(join(at, QUILL_YAML)))
			.map((at) => `${relative(cwd, at)}/`)
	);
}

/** Why the `quills/` folder in `dir` holds no quill, as the clause a refusal ends with. */
export function noQuillIn(dir: string, cwd: string): string {
	const [first] = misplacedIn(dir, cwd);
	if (first !== undefined)
		return `${first.file} belongs in ${first.to}, since a quill sits at ${LAYOUT}`;
	return `no quill sits at ${join(relative(cwd, dir), LAYOUT)}`;
}

/** Why the directory `word` names, holding no `Quill.yaml` and no `quills/`, is no quill. */
function holdsNoQuill(word: string, abs: string, cwd: string): string {
	if (basename(abs) === QUILLS) {
		const parent = dirname(abs);
		return holdsQuills(parent)
			? `${word} is the ${QUILLS}/ folder itself: name the directory holding it, \`${relative(cwd, parent) || '.'}\``
			: `${word} holds no quill: ${noQuillIn(parent, cwd)}`;
	}
	const version = entries(abs).find(
		(entry) => VERSION.test(entry) && existsSync(join(abs, entry, QUILL_YAML))
	);
	if (version !== undefined)
		return `${word} holds versions of a quill: name one, as ${join(word, version)}`;
	return `${word} holds neither ${QUILL_YAML} nor a ${QUILLS}/ folder`;
}

/** The nearest directory at or above `from` holding a `quills/` folder, a quill in it or not. */
function enclosingFolder(from: string): string | undefined {
	for (let dir = resolve(from); ; dir = dirname(dir)) {
		if (existsSync(join(dir, QUILLS))) return dir;
		if (dirname(dir) === dir) return undefined;
	}
}

const holdsQuillOrQuills = (dir: string): boolean =>
	existsSync(join(dir, QUILL_YAML)) || existsSync(join(dir, QUILLS));

/** The quill at `path`, a directory holding `Quill.yaml` or a `.quill` file. */
export function quillAtPath(path: string, cwd: string): QuillAt {
	const abs = resolve(cwd, path);
	return {
		label: relative(cwd, abs) || basename(abs),
		here: relative(cwd, abs) === '',
		locate: () => abs,
		async load() {
			const { init } = await import('@quillmark/wasm');
			const { Quill } = await init();
			if ((await stat(abs)).isDirectory()) return Quill.fromTree(await readQuillTree(abs));
			return Quill.fromBundle(new Uint8Array(await readFile(abs)));
		}
	};
}

function quillInQuiver(quiver: Quiver, ref: string, root: string): QuillAt {
	let label = ref;
	try {
		label = quiver.resolve(ref);
	} catch {
		// An unknown ref is reported by `load`, under the ref as it was typed.
	}
	return {
		label,
		locate() {
			const canonical = quiver.resolve(ref);
			const at = canonical.indexOf('@');
			return join(root, QUILLS, canonical.slice(0, at), canonical.slice(at + 1));
		},
		async load() {
			return quiver.getQuill(ref);
		}
	};
}

/** The nearest directory at or above `from` holding `Quill.yaml`, or a `quills/` holding a
 *  quill. */
export function enclosing(from: string): { dir: string; holds: 'quill' | 'quills' } | undefined {
	for (let dir = resolve(from); ; dir = dirname(dir)) {
		if (existsSync(join(dir, QUILL_YAML))) return { dir, holds: 'quill' };
		if (holdsQuills(dir)) return { dir, holds: 'quills' };
		if (dirname(dir) === dir) return undefined;
	}
}

/** The nearest directory at or above `from` whose `quills/` holds a quill. */
export function enclosingQuills(from: string): string | undefined {
	for (let dir = resolve(from); ; dir = dirname(dir)) {
		if (holdsQuills(dir)) return dir;
		if (dirname(dir) === dir) return undefined;
	}
}

/** The main file of the Typst project in `dir`: `main.typ` where it is there, else the one
 *  `.typ` file, else none. */
export function typstMain(dir: string): string | undefined {
	const typst = entries(dir).filter((name) => /\.typ$/i.test(name));
	return typst.includes('main.typ') ? 'main.typ' : typst.length === 1 ? typst[0] : undefined;
}

/** `word` resolved to what it names, or the working directory's quill or `quills/` without one.
 *  `writes` is for a verb whose `-o` names one file, which a stray word may have been meant for. */
export async function resolveTarget(
	word: string | undefined,
	cwd: string,
	{ writes = false } = {}
): Promise<Target> {
	if (word === undefined) {
		const found = enclosing(cwd);
		if (found === undefined) {
			const typst = typstMain(cwd);
			const folder = enclosingFolder(cwd);
			throw new Usage(
				typst !== undefined
					? `this is a Typst project, not a quill yet: \`npx quillmark adopt ${typst}\` makes it one, then run this again`
					: folder !== undefined
						? `there is no quill here: no ${QUILL_YAML} in this directory or above, and ${noQuillIn(folder, cwd)}. Name a quill's directory, a .quill file or a document`
						: `there is no quill here: no ${QUILL_YAML} or ${QUILLS}/ in this directory or above. Name a quill's directory, a .quill file or a document`
			);
		}
		return found.holds === 'quill'
			? { kind: 'quill', quill: quillAtPath(found.dir, cwd) }
			: { kind: 'quills', root: found.dir, quiver: await fromDir(found.dir) };
	}
	const abs = resolve(cwd, word);
	if (isName(word) && !holdsQuillOrQuills(abs)) {
		const root = enclosingQuills(cwd);
		const here = existsSync(abs);
		if (root !== undefined) {
			const quiver = await fromDir(root);
			if (!here || quiver.quillNames().includes(word.split('@')[0]!))
				return { kind: 'quill', quill: quillInQuiver(quiver, word, root) };
		}
		// A word that names no quill and is a file or directory here is refused below as the
		// path it is.
		if (!here) {
			const folder = enclosingFolder(cwd);
			throw new Usage(
				`nothing here is named ${word}, and it names no quill in a ${QUILLS}/ folder: ${folder === undefined ? `${cwd} is in none` : noQuillIn(folder, cwd)}`
			);
		}
	}
	if (/\.typ$/i.test(abs)) {
		const there = existsSync(abs);
		const main = there ? word : typstMain(cwd);
		throw new Usage(
			`${word} ${there ? 'is a Typst file' : 'does not exist'}, and quillmark works on quills${main === undefined ? `, the directories holding ${QUILL_YAML}` : `: \`npx quillmark adopt ${main}\` makes its project one`}`
		);
	}
	if (!existsSync(abs)) throw new Usage(`${word} does not exist`);
	if ((await stat(abs)).isDirectory()) {
		if (existsSync(join(abs, QUILL_YAML))) return { kind: 'quill', quill: quillAtPath(abs, cwd) };
		if (existsSync(join(abs, QUILLS)))
			return { kind: 'quills', root: abs, quiver: await fromDir(abs) };
		throw new Usage(holdsNoQuill(word, abs, cwd));
	}
	if (isDocument(abs)) return { kind: 'document', path: abs };
	if (!/\.quill$/.test(abs))
		throw new Usage(
			`${word} is neither a quill, a .quill bundle nor a document: a quill is the directory holding ${QUILL_YAML}${writes ? ', and -o names the file to write' : ''}`
		);
	return { kind: 'quill', quill: quillAtPath(abs, cwd) };
}

/** Whether `word` names a document, without reading it. */
export const namesDocument = (word: string): boolean => !isName(word) && isDocument(word);

/**
 * The quill a document's `$quill:` line names: in `quills` when it is given, else the quill
 * the document sits in or beside, or that quill in the nearest `quills/` above the document,
 * else above the working directory.
 */
export async function quillOfDocument(
	path: string,
	markdown: string,
	cwd: string,
	quills?: { root: string; quiver: Quiver }
): Promise<QuillAt> {
	const { init } = await import('@quillmark/wasm');
	const { Document } = await init();
	const parsed = Document.parse(markdown);
	const ref = parsed.quillRef;
	parsed.free();
	if (quills !== undefined) return quillInQuiver(quills.quiver, ref, quills.root);
	const name = ref.split('@')[0]!;
	const found = enclosing(dirname(path)) ?? enclosing(cwd);
	if (found?.holds === 'quill') {
		const quill = quillAtPath(found.dir, cwd);
		return {
			...quill,
			async load() {
				const loaded = await quill.load();
				if (loaded.metadata.name !== name)
					throw new Error(
						`${relative(cwd, path)} names ${ref}, and the quill at ${quill.label} is ${loaded.metadata.name}`
					);
				return loaded;
			}
		};
	}
	const root = found?.holds === 'quills' ? found.dir : enclosingQuills(cwd);
	if (root === undefined)
		throw new Usage(
			`${relative(cwd, path)} names ${ref}, and no quill or ${QUILLS}/ folder encloses it or the working directory: name the quill's path before the document`
		);
	return quillInQuiver(await fromDir(root), ref, root);
}
