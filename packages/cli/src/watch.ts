/**
 * The repack trigger: what counts as a source change, and how many changes one repack
 * answers. The pack is quiver's `build`, which lands whole (quiver/INVARIANTS §"The generation lands whole").
 */

import { statSync, watch, type FSWatcher } from 'node:fs';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import { OUT } from './quill/paths.js';

/** One repack per settled burst: an editor's save arrives as several watcher events. */
export const SETTLE_MS = 80;

/** Call `fn` once a burst of calls stops arriving. `cancel` drops a call still waiting,
 *  which would otherwise run after teardown and hold the event loop open. */
export interface Settled {
	(): void;
	cancel(): void;
}

export function settle(ms: number, fn: () => void): Settled {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const fire: Settled = () => {
		clearTimeout(timer);
		timer = setTimeout(fn, ms);
	};
	fire.cancel = () => {
		clearTimeout(timer);
		timer = undefined;
	};
	return fire;
}

interface Watcher {
	close(): void;
}

/**
 * Watch the quills a pack reads and call `onChange` once each burst settles: `dir` and
 * everything below it, a quill's root sitting `depth` directories down, `2` in a `quills/`
 * folder and `0` for a lone quill's directory. A file written beside `dir` (a log, a `dist/`)
 * repacks nothing; the directory holding it is watched for `dir` itself, which a rename or a
 * branch switch replaces, and the watch on the one it replaced hears nothing more.
 *
 * No change: a quill's `out/`, which a pack leaves out and a verb run inside the quill
 * writes to, and anything under `node_modules` or `.git`.
 */
export function watchQuills(dir: string, depth: number, onChange: () => void): Watcher {
	const root = resolve(dir);

	const unread = (path: string): boolean => {
		// Segments below the root, not of the absolute path: a collection installed at
		// `node_modules/@scope/quills` is its own root, and every file under it would
		// otherwise read as one the pack leaves out.
		const parts = relative(root, resolve(root, path)).split(sep);
		if (parts.some((part) => part === 'node_modules' || part === '.git')) return true;
		return parts[depth] === OUT;
	};

	const fire = settle(SETTLE_MS, onChange);
	const inode = (): number | undefined => statSync(root, { throwIfNoEntry: false })?.ino;
	const below = (): FSWatcher =>
		watch(root, { recursive: true }, (_event, filename) => {
			// A null filename carries no path to filter on, so it counts as a change.
			if (filename === null || !unread(filename)) fire();
		}).on('error', () => {});
	let at = inode();
	let watcher = below();
	const holder = watch(dirname(root), (_event, filename) => {
		if (filename !== null && filename !== basename(root)) return;
		const now = inode();
		if (now === at) return;
		at = now;
		watcher.close();
		if (now === undefined) return;
		watcher = below();
		fire();
	});
	// Unregister before cancelling, or a watcher can re-arm the timer.
	return {
		close: () => {
			holder.close();
			watcher.close();
			fire.cancel();
		}
	};
}

/**
 * Run `job` one at a time, chaining onto a settled queue whichever way the last one
 * went. `build` owns its output directory, so two overlapping packs would race over one
 * tree; and a rejected link left in the chain would answer every later pack with the
 * first failure instead of running it, which a quill mid-edit reaches on the first
 * half-written `Quill.yaml`.
 */
export function serialize(job: () => Promise<void>): () => Promise<void> {
	let queue: Promise<void> = Promise.resolve();
	return () => (queue = queue.then(job, job));
}
