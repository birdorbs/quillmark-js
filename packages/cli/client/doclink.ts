// The two links a page opens (INVARIANTS §"A link names a document the server holds for a day").
// `#d=<id>` names a document `serve` holds. `#doc=1.<base64url>`, which the app reads and no
// longer writes, carries one whole: its stored JSON, deflate-raw compressed, with the digest of
// that JSON beside as `&id=` and the sender's name for it as `&name=`.

const HELD = 'd';
const KEY = 'doc';
const ID = 'id';
const NAME = 'name';
const FORMAT = '1';

/** The most a link's document may unpack to. Deflate reaches 1000:1, so an address a browser
 *  takes can hold more than the tab can. */
const MAX_BYTES = 16 * 1024 * 1024;

async function through(
	bytes: Uint8Array,
	stream: DecompressionStream,
	most: number
): Promise<Uint8Array> {
	let size = 0;
	const capped = new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, to) {
			size += chunk.length;
			if (size > most) throw new Error(`the link's document is over ${most} bytes`);
			to.enqueue(chunk);
		}
	});
	const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).pipeThrough(capped);
	return new Uint8Array(await new Response(out).arrayBuffer());
}

const fromBase64 = (text: string): Uint8Array =>
	Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const fromBase64url = (text: string): Uint8Array =>
	fromBase64(text.replaceAll('-', '+').replaceAll('_', '/'));

const fragment = (key: string): string | undefined =>
	new URLSearchParams(window.location.hash.slice(1)).get(key) ?? undefined;

/** The id of the document the fragment names on the server, or undefined where it names none. */
export const heldId = (): string | undefined => fragment(HELD);

export interface Held {
	stored: string;
	images: Record<string, Uint8Array>;
}

/** The document the server holds under `id`, or undefined where it holds it no longer. Throws
 *  where the server did not answer. */
export async function heldDocument(id: string): Promise<Held | undefined> {
	const res = await fetch(new URL(`api/links/${encodeURIComponent(id)}`, document.baseURI));
	if (res.status === 404) return undefined;
	if (!res.ok) throw new Error(`the server answered ${res.status}`);
	const { stored, images } = (await res.json()) as {
		stored: string;
		images: Record<string, string>;
	};
	return {
		stored,
		images: Object.fromEntries(
			Object.entries(images).map(([key, bytes]) => [key, fromBase64(bytes)])
		)
	};
}

/** The fragment's payload, or undefined where the address carries none. */
export const linkedPayload = (): string | undefined => fragment(KEY);

/** The name the fragment gives its document, or undefined where it gives none. */
export const linkedName = (): string | undefined => fragment(NAME)?.trim() || undefined;

/** The digest the fragment gives for its document, or undefined where it gives none, as a link
 *  from an earlier release does not. */
export const linkedId = (): string | undefined => fragment(ID);

/** The stored JSON a payload carries. Throws where it does not decode, or is not the document
 *  `id` names: a wrong character in a payload can still unpack, to other words. */
export async function decode(payload: string, id?: string): Promise<string> {
	const dot = payload.indexOf('.');
	if (payload.slice(0, dot) !== FORMAT)
		throw new Error(`unknown link format ${payload.slice(0, dot)}`);
	const raw = await through(
		fromBase64url(payload.slice(dot + 1)),
		new DecompressionStream('deflate-raw'),
		MAX_BYTES
	);
	const stored = new TextDecoder('utf-8', { fatal: true }).decode(raw);
	if (id !== undefined && id !== digest(stored))
		throw new Error('the link does not carry the document it names');
	return stored;
}

/** What a link names its stored JSON by, and a kept copy its link's payload: a 53-bit hash,
 *  since `crypto.subtle` is absent on a plain-http address and nothing here needs a digest that
 *  resists forgery. */
export function digest(text: string): string {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 2654435761);
		h2 = Math.imul(h2 ^ c, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Take the fragment off the address once the document it gave is the reader's. */
export function dropFragment(): void {
	if (!window.location.hash) return;
	const at = new URL(window.location.href);
	at.hash = '';
	window.history.replaceState(window.history.state, '', at.href.replace(/#$/, ''));
}
