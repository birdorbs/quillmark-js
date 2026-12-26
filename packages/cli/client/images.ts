// The pictures a reader adds to a document: the editor's and the workspace's attachment store
// (INVARIANTS §"A picture stays in the browser that added it"). They are kept in this
// browser beside the drawer, or for the tab alone where `web.save` is off.

import type { AttachmentStore } from '@quillmark/svelte';
import { newId, persist } from './drawer.js';

/** The most bytes one picture may hold, as the API's `limits.attachment_bytes` defaults. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const STORE = 'images';

/** The shape of every key this store answers: a key a document names is the document's to choose. */
const OWN = /^images\/[0-9a-f]{32}\.(?:png|jpg)$/;

/** A picture the store would not keep; its message is the reader's. */
export class Refused extends Error {}

function extensionOf(bytes: Uint8Array): 'png' | 'jpg' | undefined {
	if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
		return 'png';
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
	return undefined;
}

/** The page's store, which also takes a picture under the key a link's document names it by. */
export interface ImageStore extends AttachmentStore {
	put(key: string, bytes: Uint8Array): Promise<void>;
}

/** A store over `keep` and `read`, which see only keys of its own shape and bytes it checked. */
function storeOver(
	keep: (key: string, bytes: Uint8Array) => Promise<unknown>,
	read: (key: string) => Promise<unknown>
): ImageStore {
	return {
		async put(key, bytes) {
			if (OWN.test(key) && extensionOf(bytes)) await keep(key, bytes);
		},
		async store(file) {
			if (file.size > MAX_IMAGE_BYTES) throw new Refused('The image is over 10 MB.');
			const bytes = new Uint8Array(await file.arrayBuffer());
			const ext = extensionOf(bytes);
			if (!ext) throw new Refused('Only a PNG or JPEG image can be added.');
			const key = `images/${newId()}.${ext}`;
			await keep(key, bytes).catch(() => {
				throw new Refused('This browser couldn’t save the image.');
			});
			return key;
		},
		async get(key) {
			if (!OWN.test(key)) return undefined;
			const held = await read(key).catch(() => undefined);
			return held instanceof Uint8Array ? held : undefined;
		}
	};
}

let opening: Promise<IDBDatabase> | undefined;

/** One database per base, as the drawer's is. */
function db(): Promise<IDBDatabase> {
	opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const req = indexedDB.open(`quillmark-images:${new URL('.', document.baseURI).pathname}`, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	}).catch((err: unknown) => {
		opening = undefined;
		throw err;
	});
	return opening;
}

function run<T>(
	mode: IDBTransactionMode,
	act: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
	return db().then(
		(d) =>
			new Promise<T>((resolve, reject) => {
				const tx = d.transaction(STORE, mode);
				const req = act(tx.objectStore(STORE));
				tx.oncomplete = () => resolve(req.result);
				tx.onerror = () => reject(tx.error);
				tx.onabort = () => reject(tx.error);
			})
	);
}

/** Kept in this browser, and asking it not to evict them, as the drawer's first keep does. */
export function keptImages(): ImageStore {
	return storeOver(
		async (key, bytes) => {
			await run('readwrite', (s) => s.put(bytes, key));
			persist();
		},
		(key) => run('readonly', (s) => s.get(key))
	);
}

/** Where `web.save` is off, nothing is kept past the tab. */
export function tabImages(): ImageStore {
	const held = new Map<string, Uint8Array>();
	return storeOver(
		async (key, bytes) => held.set(key, bytes),
		async (key) => held.get(key)
	);
}
