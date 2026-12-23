// Whether a session takes an update: the check a store makes before it keeps one. Every client
// applies every entry of its epoch, and an entry whose card list no Document accepts stops each
// client that applies it and every join after (`Diverged`), so a store that refuses such an
// update at append keeps the room joinable.
import * as Y from 'yjs';
import type { Quill } from '@quillmark/wasm';
import { init } from './core.js';
import { bindDocument, Diverged, type DocumentBinding } from './document.js';
import { follow } from './session.js';

export interface AdmitsOpts {
	/** The quill the room's Document is under. */
	quill: Quill;
	/** The room's saved Document, `Saved.stored`. */
	stored: string;
	/** The open session's seed, `Opened.seed`. */
	seed: Uint8Array;
	/** The entries the epoch holds. */
	entries: readonly Uint8Array[];
	/** The update to append. */
	update: Uint8Array;
}

/**
 * Whether a client following the session takes `update`: a Document over `stored`, bound to the
 * seed and `entries`, follows `update` without `Diverged`. Bytes that are no update it does not
 * take. A store calls it before an append, in the append's transaction, and refuses an update it
 * fails with `'refused'`.
 */
export async function admits(opts: AdmitsOpts): Promise<boolean> {
	const { Document } = await init();
	const doc = Document.fromStored(opts.stored);
	const ydoc = new Y.Doc({ gc: false });
	let diverged = false;
	let binding: DocumentBinding | undefined;
	try {
		follow(ydoc, [opts.seed, ...opts.entries], () => {});
		binding = bindDocument({
			doc,
			quill: opts.quill,
			ydoc,
			leader: false,
			onError: (e) => {
				if (e instanceof Diverged) diverged = true;
			}
		});
		if (!diverged) Y.applyUpdate(ydoc, opts.update);
		return !diverged;
	} catch {
		return false;
	} finally {
		binding?.destroy();
		ydoc.destroy();
		doc.free();
	}
}
