/**
 * Internal filesystem scanner for the Source Quiver layout. Statically imports
 * `node:fs`, so it is reachable from the Node entry alone.
 */

import { readdir, readFile, lstat } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { QuiverError, transport } from './errors.js';
import { QUILL_NAME_RULE, isQuillName } from './ref.js';
import { isCanonicalSemver, compareSemver } from './semver.js';
import type { QuiverLoader } from './quiver.js';
import { MAX_BUNDLE_BYTES, MAX_BUNDLE_ENTRIES, MAX_ENTRY_BYTES } from './bundle.js';

/**
 * `lstat`, refusing a symlink. Every rung that opens a tree or reads a file `lstat`s and asks,
 * because a source quiver is content and a link is a reference out of it: followed,
 * `readFile` reads whatever it points at into the quill, where the backend can typeset
 * it and `build` packs it into the published artifact. A linked directory smuggles a
 * tree where a linked file smuggles one, so the answer is the same at each.
 */
async function lstatOwn(path: string): Promise<Stats> {
	const st = await lstat(path);
	if (st.isSymbolicLink()) {
		throw new QuiverError(
			'quiver_invalid',
			`"${path}" is a symlink; a quiver holds its own content, and nothing under it may point outside`
		);
	}
	return st;
}

async function statOwn(path: string): Promise<Stats> {
	return transport(`Failed to stat "${path}"`, () => lstatOwn(path));
}

/**
 * Asked of a directory holding a quill rather than of every directory, so a stray
 * one holding none stays ignored: what has to be addressable is a catalog row.
 */
function refuseUnnamedQuill(quillName: string): void {
	if (!isQuillName(quillName)) {
		throw new QuiverError(
			'quiver_invalid',
			`Quill directory "${quillName}" is not a quill name — a name is ${QUILL_NAME_RULE}`
		);
	}
}

/**
 * What a `Quill.yaml` says the quill is, read as text: `quill.name` and `quill.version` where
 * each is a string. A file that does not parse says nothing, and is Quillmark's to report when
 * the quill loads.
 */
export function declaredBy(raw: Uint8Array): { name?: unknown; version?: unknown } {
	let parsed: unknown;
	try {
		parsed = parseYaml(new TextDecoder().decode(raw), { schema: 'failsafe' });
	} catch {
		return {};
	}
	const quill = (parsed as { quill?: unknown } | null)?.quill;
	return typeof quill === 'object' && quill !== null ? quill : {};
}

/**
 * Refuse a `Quill.yaml` whose `quill.name` or `quill.version` disagrees with the
 * path it sits at: the catalog serves the path, and a document saved from the quill
 * names what `Quill.yaml` says. A canonical version has one spelling, so the declared
 * one is compared as written. A field absent or not a string is Quillmark's to report
 * when the quill loads.
 */
function refuseMisplacedQuill(raw: Uint8Array, name: string, version: string): void {
	const declared = declaredBy(raw);

	if (typeof declared.name === 'string' && declared.name !== name) {
		throw new QuiverError(
			'quiver_invalid',
			`Quill "${name}@${version}" declares quill.name "${declared.name}": a quill sits at quills/<quill.name>/<quill.version>/`,
			{ version }
		);
	}

	if (typeof declared.version === 'string' && declared.version !== version) {
		const rule = isCanonicalSemver(declared.version)
			? 'a quill sits at quills/<quill.name>/<quill.version>/'
			: 'a quill version is x.y.z';
		throw new QuiverError(
			'quiver_invalid',
			`Quill "${name}@${version}" declares quill.version "${declared.version}": ${rule}`,
			{ version }
		);
	}
}

/**
 * Scans a Source Quiver root directory: walks `<rootDir>/quills/<name>/<version>/` to build
 * a catalog of quill names → sorted versions (descending).
 *
 * Throws:
 *   - `quiver_invalid` if any rung it opens or reads is a symlink, a quill dir holding
 *     versions is not a quill name, a version dir name is non-canonical, or a version dir
 *     is missing its Quill.yaml or holds one naming another quill or version.
 *   - `transport_error` where `quills/` is missing, and for I/O failures (permissions, etc.).
 *
 * An empty `quills/` is not an error: the quiver is valid but empty.
 */
export async function scanSourceQuiver(rootDir: string): Promise<Map<string, string[]>> {
	const quillsDir = join(rootDir, 'quills');

	let quillNames: string[];
	try {
		// `quills/` is what says the path is a quiver at all, so it is held to the symlink
		// rule every rung below it is.
		await lstatOwn(quillsDir);
		quillNames = await readdir(quillsDir);
	} catch (err) {
		if (err instanceof QuiverError) throw err;
		// A missing `quills/` means the path does not point to a quiver: a missing-path
		// condition, unlike a version dir missing its Quill.yaml, which is `quiver_invalid`.
		const code = (err as NodeJS.ErrnoException).code;
		throw new QuiverError(
			'transport_error',
			code === 'ENOENT' || code === 'ENOTDIR'
				? `Source Quiver at "${rootDir}" holds no "quills/" directory`
				: `Failed to read "quills/" directory at "${quillsDir}": ${(err as Error).message}`,
			{ cause: err }
		);
	}

	const catalog = new Map<string, string[]>();

	for (const quillName of quillNames) {
		const quillNameDir = join(quillsDir, quillName);

		const st = await statOwn(quillNameDir);
		if (!st.isDirectory()) continue;

		const versionDirs = await transport(`Failed to read versions for quill "${quillName}"`, () =>
			readdir(quillNameDir)
		);

		const versions: string[] = [];

		for (const versionDir of versionDirs) {
			const versionPath = join(quillNameDir, versionDir);

			const vst = await statOwn(versionPath);
			if (!vst.isDirectory()) continue;

			if (!isCanonicalSemver(versionDir)) {
				throw new QuiverError(
					'quiver_invalid',
					`Quill "${quillName}" has non-canonical version directory "${versionDir}" — only x.y.z format is allowed`,
					{ version: versionDir }
				);
			}

			const quillYamlPath = join(versionPath, 'Quill.yaml');
			let quillYaml: Uint8Array;
			try {
				await lstatOwn(quillYamlPath);
				quillYaml = await readFile(quillYamlPath);
			} catch (err) {
				if (err instanceof QuiverError) throw err;
				const code = (err as NodeJS.ErrnoException).code;
				if (code === 'ENOENT') {
					throw new QuiverError(
						'quiver_invalid',
						`Quill "${quillName}@${versionDir}" is missing required "Quill.yaml"`,
						{ version: versionDir }
					);
				}
				throw new QuiverError(
					'transport_error',
					`Failed to read "Quill.yaml" at "${quillYamlPath}": ${(err as Error).message}`,
					{ cause: err }
				);
			}
			refuseUnnamedQuill(quillName);
			refuseMisplacedQuill(quillYaml, quillName, versionDir);

			versions.push(versionDir);
		}

		if (versions.length > 0) {
			versions.sort((a, b) => compareSemver(b, a));
			catalog.set(quillName, versions);
		}
	}

	return catalog;
}

/** What Quillmark's own directory loader leaves out of a quill (`QuillExclude`'s reserved
 *  set): these at the quill's root, and a `.gitignore` wherever it sits. A quill reads as the
 *  same tree here as under the native CLI, a lone quill that is its own repository packs no
 *  `.git`, and `out/` is where a tool run inside the quill writes what it makes from it. */
const RESERVED_ROOTS = new Set(['.git', 'target', 'node_modules', 'out']);
const RESERVED_NAME = '.gitignore';

const MIB = 1024 * 1024;

/**
 * Recursively reads all files under a quill directory into a Map, leaving out what
 * Quillmark's directory loader does. The one walk of a quill on disk: the CLI reads a quill
 * and the project `adopt` lays one around through it.
 *
 * Keys are relative POSIX paths (forward slashes, no leading slash).
 * A symlink is passed over and never followed. Throws `quiver_invalid` on a tree over the
 * `.quill` bundle budget, naming the file that crosses it before reading it; `transport_error`
 * on I/O failure.
 */
export async function readQuillTree(quillDir: string): Promise<Map<string, Uint8Array>> {
	const tree: Map<string, Uint8Array> = new Map();
	await walkDir(quillDir, quillDir, tree, { files: 0, bytes: 0 });
	return tree;
}

async function walkDir(
	baseDir: string,
	currentDir: string,
	tree: Map<string, Uint8Array>,
	spent: { files: number; bytes: number }
): Promise<void> {
	const entries = await transport(`Failed to read directory "${currentDir}"`, () =>
		readdir(currentDir)
	);

	for (const entry of entries) {
		if (entry === RESERVED_NAME || (currentDir === baseDir && RESERVED_ROOTS.has(entry))) continue;
		const fullPath = join(currentDir, entry);
		const st = await transport(`Failed to stat "${fullPath}"`, () => lstat(fullPath));
		// Passed over, never followed, as Quillmark's own directory loader passes it: a link
		// is a reference out of the quill, and an adopted project may hold one.
		if (st.isSymbolicLink()) continue;

		if (st.isDirectory()) {
			await walkDir(baseDir, fullPath, tree, spent);
		} else {
			const rel = relative(baseDir, fullPath);
			const posixRel = sep === '/' ? rel : rel.split(sep).join('/');
			spent.files += 1;
			spent.bytes += st.size;
			const over =
				st.size > MAX_ENTRY_BYTES
					? `over the ${MAX_ENTRY_BYTES / MIB} MiB one file may be`
					: spent.bytes > MAX_BUNDLE_BYTES
						? `past the ${MAX_BUNDLE_BYTES / MIB} MiB a quill may hold in all`
						: spent.files > MAX_BUNDLE_ENTRIES
							? `past the ${MAX_BUNDLE_ENTRIES} files a quill may hold`
							: undefined;
			if (over !== undefined)
				throw new QuiverError(
					'quiver_invalid',
					`"${posixRel}" in "${baseDir}" is ${Math.ceil(st.size / MIB)} MiB, ${over}: everything in a quill's directory is the quill, so move what is not part of it out`
				);

			tree.set(
				posixRel,
				await transport(`Failed to read file "${fullPath}"`, () => readFile(fullPath))
			);
		}
	}
}

/**
 * Source-backed QuiverLoader: loads file trees from a Source Quiver on disk.
 * `Quiver` resolves every ref against its catalog before reaching a loader, so
 * the name and version arrive catalog-backed and go straight to the disk.
 */
export class SourceLoader implements QuiverLoader {
	constructor(private readonly rootDir: string) {}

	async load(name: string, version: string): Promise<Map<string, Uint8Array>> {
		const quillDir = join(this.rootDir, 'quills', name, version);
		return readQuillTree(quillDir);
	}
}
