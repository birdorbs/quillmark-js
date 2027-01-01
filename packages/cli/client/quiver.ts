// Where the page's quills come from: the built quiver served beside the client, read back
// with `Quiver.fromBuiltUrl` off the document's own base.
import { Quiver } from '@quillmark/quiver';
import { carried, carriedQuiver } from './files';

/** The quiver's catalog, flattened for the head and the drawer. Sync, because `quillNames` and
 *  `versionsOf` are: the catalog is materialized as the quiver is built, so the picker
 *  needs no loading state of its own (quiver/INVARIANTS §"getQuill is the seam"). */
export interface Catalog {
	/** Every quill it holds, versions newest first, with what the app calls it. */
	quills: { name: string; versions: string[]; title?: string; description?: string }[];
}

/** What the head names the site after: the name and description `app.yaml` gives, stamped
 *  into the page by the verb that laid it. */
export interface Site {
	name: string;
	description?: string;
}

/** The site's name off the stamped page, or nothing where `app.yaml` names none or the page is
 *  unstamped, as under the dev server. */
export function stampedSite(): Site | undefined {
	const { qmName: name, qmDescription: description } = document.documentElement.dataset;
	if (name === undefined) return undefined;
	return description === undefined ? { name } : { name, description };
}

/** The links `app.yaml`'s `web.links` stamped into the page, in its order; none where it
 *  gives none or the page is unstamped. */
export function stampedLinks(): { label: string; href: string }[] {
	const said = document.documentElement.dataset.qmLinks;
	if (said === undefined) return [];
	try {
		return JSON.parse(said) as { label: string; href: string }[];
	} catch {
		return [];
	}
}

/** Whether the page shows the author's controls: stamped on under `serve --watch` and off
 *  under `serve` and `build` unless `app.yaml` turns them on, and on under the dev server, whose
 *  page is unstamped. */
export function authorControls(): boolean {
	return document.documentElement.dataset.qmAuthor !== 'off';
}

/** Whether the page keeps the documents a visitor edits: `app.yaml`'s `web.save`. */
export function keepsDocuments(): boolean {
	return document.documentElement.dataset.qmSave !== 'off';
}

/**
 * A fresh `Quiver` over the served tree, or over the packed quills the page carries. Minted
 * rather than cached: the quill cache lives as long as the quiver, so a repack drops the
 * quiver instead of invalidating it.
 */
export function openQuiver(): Promise<Quiver> {
	const files = carriedQuiver();
	if (files) return files.then((f) => Quiver.fromBuiltFiles(f));
	return Quiver.fromBuiltUrl(new URL('quiver/', document.baseURI).href);
}

/** The labels the page was stamped with, for the app's head and drawer; none on the author's page. */
function labels(): Record<string, { title?: string; description?: string }> {
	const said = document.documentElement.dataset.qmLabels;
	if (said === undefined) return {};
	try {
		return JSON.parse(said) as Record<string, { title?: string; description?: string }>;
	} catch {
		return {};
	}
}

/** The Markdown `app.yaml`'s `web.examples` opens the quill `name` on, or nothing where it names
 *  none or the page is the author's. */
export function stampedExample(name: string): string | undefined {
	const said = document.documentElement.dataset.qmExamples;
	if (said === undefined) return undefined;
	try {
		return (JSON.parse(said) as Record<string, string>)[name];
	} catch {
		return undefined;
	}
}

/** What the app calls a form: its `document.label`, else its name in words. A description is a
 *  sentence, said beside the label where a form is chosen and never as its name. */
export function labelOf(catalog: Catalog | undefined, name: string): string {
	const title = catalog?.quills.find((q) => q.name === name)?.title;
	if (title) return title;
	const words = name.replaceAll('_', ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

export function catalogOf(quiver: Quiver): Catalog {
	const stamped = labels();
	return {
		quills: quiver
			.quillNames()
			.map((name) => ({ name, versions: quiver.versionsOf(name), ...stamped[name] }))
	};
}

/** The header `quillmark serve --watch` names its stream by, and the event it sends after a repack
 *  lands (`src/serve.ts`, `src/bin/quillmark.ts`). The client shares no module with the
 *  bin, so both are spelled here too. */
const EVENTS_HEADER = 'x-quillmark-events';
const REPACKED = 'repacked';

/**
 * Call `onRepack` after each repack `quillmark serve --watch` lands, and return the unsubscribe.
 *
 * The stream is named by a header on the page itself, so a client a static host serves
 * finds none and asks for nothing. The stream's first open is the boot; a later one is the
 * stream back after the server restarted, and a restart packs on its way up, so it counts
 * as a repack.
 */
export function followRepacks(onRepack: () => void): () => void {
	let source: EventSource | undefined;
	let stopped = false;
	// A page carrying its files was written once and has no loop to ask.
	if (carried) return () => {};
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
