// Where studio's quills come from: the built quiver served beside the client, read back
// with `Quiver.fromBuiltUrl` off the document's own base (INVARIANTS §"A client, and what serves it").
import { Quiver } from '@quillmark/quiver';

/** The quiver's catalog, flattened for the picker. Sync, because `quillNames` and
 *  `versionsOf` are: the catalog is materialized as the quiver is built, so the picker
 *  needs no loading state of its own (quiver/INVARIANTS §"getQuill is the seam"). */
export interface Catalog {
	/** Every quill it holds, versions newest first. */
	quills: { name: string; versions: string[] }[];
}

/** What the head names the site after: `studio.json` beside the quiver, which quillmark
 *  writes from the source's `package.json` or its directory's name. */
export interface Site {
	name: string;
	description?: string;
}

/**
 * The site's `studio.json`, or nothing where it is absent or unreadable: the name is the
 * head's, and the quills open without it. `no-cache`, since it carries no digest.
 */
export async function openSite(): Promise<Site | undefined> {
	try {
		const res = await fetch(new URL('studio.json', document.baseURI), { cache: 'no-cache' });
		if (!res.ok) return undefined;
		const { name, description } = (await res.json()) as Partial<Site>;
		if (typeof name !== 'string') return undefined;
		return typeof description === 'string' ? { name, description } : { name };
	} catch {
		return undefined;
	}
}

/**
 * A fresh `Quiver` over the served tree. Minted rather than cached: the quill cache lives
 * as long as the quiver, so a repack drops the quiver instead of invalidating it.
 */
export function openQuiver(): Promise<Quiver> {
	return Quiver.fromBuiltUrl(new URL('quiver/', document.baseURI).href);
}

export function catalogOf(quiver: Quiver): Catalog {
	return {
		quills: quiver.quillNames().map((name) => ({ name, versions: quiver.versionsOf(name) }))
	};
}

/** The header `quillmark studio` names its stream by, and the event it sends after a repack
 *  lands (`src/serve.ts`, `src/bin/quillmark.ts`). The client shares no module with the
 *  bin, so both are spelled here too. */
const EVENTS_HEADER = 'x-quillmark-events';
const REPACKED = 'repacked';

/**
 * Call `onRepack` after each repack `quillmark studio` lands, and return the unsubscribe.
 *
 * The stream is named by a header on the page itself, so a client a static host serves
 * finds none and asks for nothing. The stream's first open is the boot; a later one is the
 * stream back after the server restarted, and a restart packs on its way up, so it counts
 * as a repack.
 */
export function followRepacks(onRepack: () => void): () => void {
	let source: EventSource | undefined;
	let stopped = false;
	fetch(document.baseURI, { method: 'HEAD', cache: 'no-store' }).then(
		(res) => {
			const at = res.headers.get(EVENTS_HEADER);
			if (stopped || !at) return;
			source = new EventSource(new URL(at, document.baseURI));
			let opened = false;
			source.addEventListener('open', () => {
				if (opened) onRepack();
				opened = true;
			});
			source.addEventListener(REPACKED, onRepack);
		},
		// No answer to a probe is no loop behind the page, which is the deployed case.
		() => {}
	);
	return () => {
		stopped = true;
		source?.close();
	};
}
