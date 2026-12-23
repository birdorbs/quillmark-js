// A document carried whole in the address's fragment, `#doc=1.<base64url>`: its stored JSON,
// deflate-raw compressed, with the digest of that JSON beside as `&id=` and the sender's name
// for it as `&name=`. The fragment never reaches the server.

const KEY = 'doc';
const ID = 'id';
const NAME = 'name';
const FORMAT = '1';

/** The most a link's document may unpack to. Deflate reaches 1000:1, so an address a browser
 *  takes can hold more than the tab can. */
const MAX_BYTES = 16 * 1024 * 1024;

async function through(
	bytes: Uint8Array,
	stream: CompressionStream | DecompressionStream,
	most = Infinity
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

function toBase64url(bytes: Uint8Array): string {
	let bin = '';
	for (const b of bytes) bin += String.fromCharCode(b);
	return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64url(text: string): Uint8Array {
	const bin = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
	return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Whether the page has an address another browser can open. A page opened from disk has
 *  none, so it offers no link (INVARIANTS §"The single file carries its files"). */
export function linkable(): boolean {
	return window.location.protocol !== 'file:';
}

/** The fragment's payload, or undefined where the address carries none. */
export function linkedPayload(): string | undefined {
	return new URLSearchParams(window.location.hash.slice(1)).get(KEY) ?? undefined;
}

/** The name the fragment gives its document, or undefined where it gives none. */
export function linkedName(): string | undefined {
	const name = new URLSearchParams(window.location.hash.slice(1)).get(NAME)?.trim();
	return name || undefined;
}

/** The digest the fragment gives for its document, or undefined where it gives none, as a link
 *  from an earlier release does not. */
export function linkedId(): string | undefined {
	return new URLSearchParams(window.location.hash.slice(1)).get(ID) ?? undefined;
}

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

export async function encode(stored: string): Promise<string> {
	const packed = await through(
		new TextEncoder().encode(stored),
		new CompressionStream('deflate-raw')
	);
	return `${FORMAT}.${toBase64url(packed)}`;
}

/** A link to `stored`, named `name` where it has one, over the address on screen less its
 *  fragment. */
export async function linkTo(stored: string, name = ''): Promise<string> {
	const at = new URL(window.location.href);
	const hash = new URLSearchParams({ [KEY]: await encode(stored), [ID]: digest(stored) });
	if (name.trim()) hash.set(NAME, name.trim());
	at.hash = hash.toString();
	return at.href;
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

/** Take the fragment off the address once the document it carried is the reader's. */
export function dropFragment(): void {
	if (!window.location.hash) return;
	const at = new URL(window.location.href);
	at.hash = '';
	window.history.replaceState(window.history.state, '', at.href.replace(/#$/, ''));
}
