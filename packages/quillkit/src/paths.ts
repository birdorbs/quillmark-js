/** The paths this package knows: the client, the starter and the reference it ships, and the containment
 *  three refusals turn on (a watcher's own output, a server's mount, and an out that owns
 *  its input). */

import { isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The client the studio target lays: `vite build`'s output, beside the compiled bin in the
 * one `dist` the tarball carries. Anchored at the package root, since `src/paths.ts` and
 * `dist/paths.js` each sit one level under it.
 */
export const STUDIO = fileURLToPath(new URL('../dist/client/', import.meta.url));

/** The quill `init` copies. */
export const STARTER = fileURLToPath(new URL('../starter/', import.meta.url));

/** The reference pages and scripts for building a quill, which `docs` prints. */
export const SKILL = fileURLToPath(new URL('../skill/', import.meta.url));

/** True when `at` is `abs` or an ancestor of it. */
export function within(at: string, abs: string): boolean {
	const rel = relative(at, abs);
	return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}
