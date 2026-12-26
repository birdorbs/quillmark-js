// The link a page opens, `#d=<id>`, which names a document `serve` holds (INVARIANTS §"A link
// names a document the server holds for a day").

/** The id of the document the address names on the server, or undefined where it names none. */
export const heldId = (): string | undefined =>
	new URLSearchParams(window.location.hash.slice(1)).get('d') ?? undefined;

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
			Object.entries(images).map(([key, bytes]) => [
				key,
				Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))
			])
		)
	};
}

/** Take the fragment off the address once the document it named is the reader's. */
export function dropFragment(): void {
	if (!window.location.hash) return;
	const at = new URL(window.location.href);
	at.hash = '';
	window.history.replaceState(window.history.state, '', at.href.replace(/#$/, ''));
}
