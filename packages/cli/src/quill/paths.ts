/** The paths this package knows: the client, the starter and the reference it ships, and the containment
 *  its refusals turn on (a server's mount, and an out that owns its input). */

import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The client the app lays: `vite build`'s output, beside the compiled bin in the
 * one `dist` the tarball carries. Anchored at the package root, since `src/quill/paths.ts` and
 * `dist/quill/paths.js` each sit two levels under it.
 */
export const CLIENT = fileURLToPath(new URL('../../dist/client/', import.meta.url));

/** The same client built as one module and its files, which `build --single-file` writes
 *  into one page. */
export const SINGLE = fileURLToPath(new URL('../../dist/single/', import.meta.url));

/** The quill `init` copies. */
export const STARTER = fileURLToPath(new URL('../../starter/', import.meta.url));

/** The reference pages and scripts for building a quill, which `docs` prints. */
export const SKILL = fileURLToPath(new URL('../../skill/', import.meta.url));

/** quillmark.dev's pages, copied from its source by the workspace's `scripts/references.mjs`,
 *  which `docs` prints beside the guide. */
export const REFERENCE = fileURLToPath(new URL('../../skill/reference/', import.meta.url));

/** The directory at a quill's root that is never part of the quill (quillmark `OUT_DIR`):
 *  where a verb run inside the quill writes what it makes from it. */
export const OUT = 'out';

/** True when `abs` is inside the quill at `quill` and so would be part of it: within the
 *  quill and not within its `out/`. */
export function inQuill(quill: string, abs: string): boolean {
	return within(quill, abs) && !within(join(quill, OUT), abs);
}

/** `path` resolved with its links followed, as far as it exists. */
export function followed(path: string): string {
	const at = resolve(path);
	try {
		return realpathSync(at);
	} catch {
		const up = dirname(at);
		return up === at ? at : join(followed(up), basename(at));
	}
}

/** True when `at` is `abs` or an ancestor of it. */
export function within(at: string, abs: string): boolean {
	const rel = relative(at, abs);
	return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/** `path` as a word a shell takes whole. */
export const shellWord = (path: string): string =>
	/^[\w./-]+$/.test(path) ? path : JSON.stringify(path);

/** The directory at `path` in a line that says where something is. */
export const inPath = (path: string): string => (path === '.' ? 'here' : `in ${path}`);

/** The command that opens the form of the quill at `path`, from the working directory. */
export const openIn = (path: string): string =>
	['npx quillmark serve', ...(path === '.' ? [] : [shellWord(path)]), '--watch --open'].join(' ');

/** The bytes at `path`, or a refusal naming it as `shown` where it is missing or a directory. */
export async function readNamed(path: string, shown: string): Promise<Buffer> {
	try {
		return await readFile(path);
	} catch (err) {
		const { code } = err as NodeJS.ErrnoException;
		if (code === 'ENOENT') throw new Error(`${shown} does not exist`);
		if (code === 'EISDIR') throw new Error(`${shown} is a directory`);
		throw err;
	}
}

/** `readNamed`, as text. */
export const readNamedText = async (path: string, shown: string): Promise<string> =>
	(await readNamed(path, shown)).toString('utf8');
