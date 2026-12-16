/**
 * The quills `serve` answers for, every one loaded at start: a quill that does not load refuses
 * the start rather than going missing from a running app (INVARIANTS §"The app").
 */

import type { Quill } from '@quillmark/wasm';
import { fromBuiltDir, type Quiver } from '@quillmark/quiver/node';

export interface Catalog {
	quiver: Quiver;
	/** Every quill by its canonical ref, `name@x.y.z`, newest version of each name first. */
	quills: Map<string, Quill>;
}

/** A start refused: which quill, and the engine's diagnostics as text. */
export class LoadFailed extends Error {}

/** A start refused because the pack held no quill at all. */
export class NoQuills extends LoadFailed {}

/** The built quiver at `dir`, every quill loaded. Not `strict`, as under `--watch`, a quill
 *  that does not load is left out with a line, since the author's page shows them why. */
export async function loadCatalog(
	dir: string,
	format: (err: unknown) => string,
	strict = true
): Promise<Catalog> {
	const quiver = await fromBuiltDir(dir);
	const quills = new Map<string, Quill>();
	for (const name of quiver.quillNames())
		for (const version of quiver.versionsOf(name)) {
			const ref = `${name}@${version}`;
			try {
				quills.set(ref, await quiver.getQuill(ref));
			} catch (err) {
				if (strict)
					throw new LoadFailed(`${ref} does not load, so nothing is served:\n${format(err)}`);
				console.error(`${ref} does not load, so the API leaves it out:\n${format(err)}`);
			}
		}
	if (strict && quills.size === 0) throw new NoQuills('there are no quills to serve');
	return { quiver, quills };
}
