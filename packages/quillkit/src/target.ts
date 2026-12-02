/**
 * What a verb acts on (INVARIANTS §"What a verb acts on"): a quill's directory or `.quill`
 * file, a quiver's directory, a document, a quill's name in the enclosing quiver, or, with
 * nothing named, the quill or quiver the working directory is in.
 */

import { existsSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import type { Quill } from 'quillmark';
import { fromDir, type Quiver } from '@quillmark/quiver/node';

export const QUILL_YAML = 'Quill.yaml';
export const QUIVER_YAML = 'Quiver.yaml';

/** One quill, loaded on demand. */
export interface QuillAt {
	/** How the quill is named in output: `name@version` from a quiver, else its path. */
	label: string;
	/** Whether the quill is the working directory itself, which its label names poorly. */
	here?: boolean;
	load(): Promise<Quill>;
}

export type Target =
	| { kind: 'quill'; quill: QuillAt }
	| { kind: 'quiver'; root: string; quiver: Quiver }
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

const holdsQuillOrQuiver = (dir: string): boolean =>
	existsSync(join(dir, QUILL_YAML)) || existsSync(join(dir, QUIVER_YAML));

/** The quill at `path`, a directory holding `Quill.yaml` or a `.quill` file. */
export function quillAtPath(path: string, cwd: string): QuillAt {
	const abs = resolve(cwd, path);
	return {
		label: relative(cwd, abs) || basename(abs),
		here: relative(cwd, abs) === '',
		async load() {
			const { init } = await import('quillmark');
			const { Quill } = await init();
			if ((await stat(abs)).isDirectory()) return Quill.fromTree(await readTree(abs));
			return Quill.fromBundle(new Uint8Array(await readFile(abs)));
		}
	};
}

function quillInQuiver(quiver: Quiver, ref: string): QuillAt {
	return {
		label: ref,
		async load() {
			return quiver.getQuill(ref);
		}
	};
}

/** The nearest directory at or above `from` holding `Quill.yaml` or `Quiver.yaml`. */
export function enclosing(from: string): { dir: string; holds: 'quill' | 'quiver' } | undefined {
	for (let dir = resolve(from); ; dir = dirname(dir)) {
		if (existsSync(join(dir, QUILL_YAML))) return { dir, holds: 'quill' };
		if (existsSync(join(dir, QUIVER_YAML))) return { dir, holds: 'quiver' };
		if (dirname(dir) === dir) return undefined;
	}
}

/** The nearest quiver at or above `from`. */
export function enclosingQuiver(from: string): string | undefined {
	for (let dir = resolve(from); ; dir = dirname(dir)) {
		if (existsSync(join(dir, QUIVER_YAML))) return dir;
		if (dirname(dir) === dir) return undefined;
	}
}

/** `word` resolved to what it names, or the working directory's quill or quiver without one. */
export async function resolveTarget(word: string | undefined, cwd: string): Promise<Target> {
	if (word === undefined) {
		const found = enclosing(cwd);
		if (found === undefined)
			throw new Usage(
				`${cwd} is in no quill or quiver: name a quill's directory, a quiver's, or a document`
			);
		return found.holds === 'quill'
			? { kind: 'quill', quill: quillAtPath(found.dir, cwd) }
			: { kind: 'quiver', root: found.dir, quiver: await fromDir(found.dir) };
	}
	if (isName(word) && !holdsQuillOrQuiver(resolve(cwd, word))) {
		const root = enclosingQuiver(cwd);
		if (root === undefined)
			throw new Usage(
				`${word} names a quill in a quiver, and ${cwd} is in none: give the quill's path, as ./${word}`
			);
		return { kind: 'quill', quill: quillInQuiver(await fromDir(root), word) };
	}
	const abs = resolve(cwd, word);
	if (!existsSync(abs)) throw new Usage(`${word} does not exist`);
	if ((await stat(abs)).isDirectory()) {
		if (existsSync(join(abs, QUILL_YAML))) return { kind: 'quill', quill: quillAtPath(abs, cwd) };
		if (existsSync(join(abs, QUIVER_YAML)))
			return { kind: 'quiver', root: abs, quiver: await fromDir(abs) };
		throw new Usage(`${word} holds neither ${QUILL_YAML} nor ${QUIVER_YAML}`);
	}
	if (isDocument(abs)) return { kind: 'document', path: abs };
	if (/\.typ$/i.test(abs))
		throw new Usage(
			`${word} is a Typst file, and a quill is the directory holding ${QUILL_YAML}: \`npx quillkit adopt ${word}\` makes its project one`
		);
	if (!/\.quill$/.test(abs))
		throw new Usage(
			`${word} is neither a quill, a .quill bundle nor a document: a quill is the directory holding ${QUILL_YAML}, and -o names the file to write`
		);
	return { kind: 'quill', quill: quillAtPath(abs, cwd) };
}

/** Whether `word` names a document, without reading it. */
export const namesDocument = (word: string): boolean => !isName(word) && isDocument(word);

/**
 * The quill a document's `$quill:` line names: in `quiver` when one is given, else the quill
 * the document sits in or beside, or that quill in the nearest quiver above the document,
 * else above the working directory.
 */
export async function quillOfDocument(
	path: string,
	markdown: string,
	cwd: string,
	quiver?: Quiver
): Promise<QuillAt> {
	const { init } = await import('quillmark');
	const { Document } = await init();
	const parsed = Document.parse(markdown);
	const ref = parsed.quillRef;
	parsed.free();
	if (quiver !== undefined) return quillInQuiver(quiver, ref);
	const name = ref.split('@')[0]!;
	const found = enclosing(dirname(path));
	if (found?.holds === 'quill') {
		const quill = quillAtPath(found.dir, cwd);
		return {
			label: quill.label,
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
	const root = found?.holds === 'quiver' ? found.dir : enclosingQuiver(cwd);
	if (root === undefined)
		throw new Usage(
			`${relative(cwd, path)} names ${ref}, and no quill or quiver encloses it: name the quill's path before the document`
		);
	return quillInQuiver(await fromDir(root), ref);
}
