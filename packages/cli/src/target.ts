/**
 * What a verb acts on (INVARIANTS §"What a verb acts on"): a quill's directory or `.quill`
 * file, a directory holding `quills/`, a document, a quill's name in the enclosing `quills/`,
 * or, with nothing named, the quill or `quills/` the working directory is in.
 */

import { existsSync, readdirSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import type { Quill } from '@quillmark/wasm';
import { fromDir, type Quiver } from '@quillmark/quiver/node';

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
export class Usage extends Error {}

const NAME = /^[a-z][a-z0-9_]*(@[0-9A-Za-z.+-]+)?$/;

/** A bare snake_case word, with an optional `@version`, is a name; anything else a path. */
export const isName = (word: string): boolean => NAME.test(word);

const isDocument = (path: string): boolean => /\.(md|markdown)$/i.test(path);

async function readTree(root: string): Promise<Map<string, Uint8Array>> {
	const files = new Map<string, Uint8Array>();
	const walk = async (dir: string): Promise<void> => {
		for (const entry of await readdir(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (entry.name !== '.git' && entry.name !== 'node_modules') await walk(path);
			} else if (entry.isFile()) {
				files.set(relative(root, path).split(sep).join('/'), new Uint8Array(await readFile(path)));
			}
		}
	};
	await walk(root);
	return files;
}

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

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
			if ((await stat(abs)).isDirectory()) return Quill.fromTree(await readTree(abs));
			return Quill.fromBundle(new Uint8Array(await readFile(abs)));
		}
	};
}

function quillInQuiver(quiver: Quiver, ref: string, root: string): QuillAt {
	return {
		label: ref,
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
function typstMain(dir: string): string | undefined {
	const typst = entries(dir).filter((name) => /\.typ$/i.test(name));
	return typst.includes('main.typ') ? 'main.typ' : typst.length === 1 ? typst[0] : undefined;
}

/** `word` resolved to what it names, or the working directory's quill or `quills/` without one. */
export async function resolveTarget(word: string | undefined, cwd: string): Promise<Target> {
	if (word === undefined) {
		const found = enclosing(cwd);
		if (found === undefined) {
			const typst = typstMain(cwd);
			throw new Usage(
				typst !== undefined
					? `this is a Typst project, not a quill yet: \`npx quillmark adopt ${typst}\` makes it one, then run this again`
					: `there is no quill here: no ${QUILL_YAML} or ${QUILLS}/ in this directory or above. Name a quill's directory, a .quill file or a document`
			);
		}
		return found.holds === 'quill'
			? { kind: 'quill', quill: quillAtPath(found.dir, cwd) }
			: { kind: 'quills', root: found.dir, quiver: await fromDir(found.dir) };
	}
	if (isName(word) && !holdsQuillOrQuills(resolve(cwd, word))) {
		const root = enclosingQuills(cwd);
		if (root === undefined)
			throw new Usage(
				`${word} names a quill in a ${QUILLS}/ folder, and ${cwd} is in none: give the quill's path, as ./${word}`
			);
		return { kind: 'quill', quill: quillInQuiver(await fromDir(root), word, root) };
	}
	const abs = resolve(cwd, word);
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
		throw new Usage(`${word} holds neither ${QUILL_YAML} nor a ${QUILLS}/ folder`);
	}
	if (isDocument(abs)) return { kind: 'document', path: abs };
	if (!/\.quill$/.test(abs))
		throw new Usage(
			`${word} is neither a quill, a .quill bundle nor a document: a quill is the directory holding ${QUILL_YAML}, and -o names the file to write`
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
	const found = enclosing(dirname(path));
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
			`${relative(cwd, path)} names ${ref}, and no quill or ${QUILLS}/ folder encloses it: name the quill's path before the document`
		);
	return quillInQuiver(await fromDir(root), ref, root);
}
