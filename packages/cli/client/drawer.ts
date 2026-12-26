// The reader's documents, kept in this browser under the site's base, as stored JSON
// (INVARIANTS §"The app keeps what the reader edits").

export interface Kept {
	id: string;
	/** The quill's name; the stored JSON names the version it was written for. */
	quill: string;
	/** Empty until the reader names it; the head and the drawer name it by quill and date. */
	name: string;
	/** `Document.toStored()`. */
	stored: string;
	made: number;
	edited: number;
	/** The link it was first opened from, by its id or the digest of what it carried, so the same
	 *  link finds it again. */
	link?: string;
}

const STORE = 'documents';

/** A fresh id. `crypto.randomUUID` is absent on a plain-http address; `getRandomValues` is not. */
export function newId(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
		b.toString(16).padStart(2, '0')
	).join('');
}

let opening: Promise<IDBDatabase> | undefined;

/** One database per base, so two apps on one origin keep apart. One that would not open, or
 *  that the browser closed, is opened afresh by the next to ask. */
function db(): Promise<IDBDatabase> {
	opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const req = indexedDB.open(`quillmark:${new URL('.', document.baseURI).pathname}`, 1);
		req.onupgradeneeded = () => {
			const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
			store.createIndex('link', 'link');
		};
		req.onsuccess = () => {
			req.result.onclose = () => (opening = undefined);
			resolve(req.result);
		};
		req.onerror = () => reject(req.error);
	}).catch((err: unknown) => {
		opening = undefined;
		throw err;
	});
	return opening;
}

async function transaction(mode: IDBTransactionMode): Promise<IDBTransaction> {
	const d = await db();
	try {
		return d.transaction(STORE, mode);
	} catch {
		// Safari drops a connection without closing it.
		opening = undefined;
		return (await db()).transaction(STORE, mode);
	}
}

function run<T>(
	mode: IDBTransactionMode,
	act: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
	return transaction(mode).then(
		(tx) =>
			new Promise<T>((resolve, reject) => {
				const req = act(tx.objectStore(STORE));
				tx.oncomplete = () => resolve(req.result);
				tx.onerror = () => reject(tx.error);
				// A full store fails the commit, after every request in it succeeded.
				tx.onabort = () => reject(tx.error);
				// Asked for here, since a page on its way out does not live to commit on its own.
				tx.commit();
			})
	);
}

/** Newest edit first. */
export async function list(): Promise<Kept[]> {
	const all = await run('readonly', (s) => s.getAll() as IDBRequest<Kept[]>);
	return all.sort((a, b) => b.edited - a.edited);
}

export const get = (id: string): Promise<Kept | undefined> =>
	run('readonly', (s) => s.get(id) as IDBRequest<Kept | undefined>);

export const byLink = (link: string): Promise<Kept | undefined> =>
	run('readonly', (s) => s.index('link').get(link) as IDBRequest<Kept | undefined>);

export const put = (kept: Kept): Promise<IDBValidKey> => run('readwrite', (s) => s.put(kept));

export const remove = (id: string): Promise<undefined> => run('readwrite', (s) => s.delete(id));

/** The first keep asks the browser not to evict the drawer; a refusal changes nothing. */
let asked = false;
export function persist(): void {
	if (asked) return;
	asked = true;
	void navigator.storage?.persist?.().catch(() => {});
}

/** The document this tab holds, so a reload lands on it and a new tab does not. */
const TAB = 'quillmark.document';

/** What the tab holds in a document's place where it opened a form afresh, which no id is. */
export const FRESH = 'fresh';

export function tabDocument(): string | undefined {
	try {
		return sessionStorage.getItem(TAB) ?? undefined;
	} catch {
		return undefined;
	}
}

export function sayTabDocument(id: string | undefined): void {
	try {
		if (id) sessionStorage.setItem(TAB, id);
		else sessionStorage.removeItem(TAB);
	} catch {
		// Held for this page alone.
	}
}
