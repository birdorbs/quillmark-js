// The page's links: a transparent anchor over each box the compile says one covers, under the host's
// lent plane. A link out is a real `href`, so the browser supplies the address on hover, the new tab,
// the middle click and the link menu. What a click on one does is the bridge's (`bridge.ts`).
import type { PageLink } from '@quillmark/wasm';
import type { PreviewSession } from '../core/session.js';
import { applyPercentRect, hitRect, rectToPercent, type PdfRect } from './geometry.js';
import type { PageSlot } from './paint.js';

const LINK_CLASS = 'qm-page-link';

/** The place in the document a link leads to. */
export type LinkPlace = Extract<PageLink['target'], { kind: 'place' }>;

/** The address a link out leads to, or the place one inside leads to. */
export type Destination = { url: string } | { place: LinkPlace };

const WEB = new Set(['http:', 'https:']);
const FOLLOWED = new Set([...WEB, 'mailto:', 'tel:']);

/**
 * `url` where a click may open it. The compile passes a relative address through, and this page
 * would resolve it against the host's own site.
 */
export function followable(url: string): string | undefined {
	if (!URL.canParse(url)) return undefined;
	const { protocol, href } = new URL(url);
	return FOLLOWED.has(protocol) ? href : undefined;
}

/** The browsing context `url` opens in: a mail or phone address leaves no blank tab behind. */
const targetOf = (url: string): string => (WEB.has(new URL(url).protocol) ? '_blank' : '_self');

function destinationOf({ target }: PageLink): Destination | undefined {
	if (target.kind === 'place') return { place: target };
	const url = followable(target.url);
	return url === undefined ? undefined : { url };
}

const same = (a: Destination, b: Destination): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Whether `next` is the line under `above` in one run of text: close below it, and starting no
 *  further along. Two links to one address, as a header's and a footer's, are not. */
function wraps(above: PdfRect, next: PdfRect): boolean {
	const drop = above[1] - next[3];
	const line = next[3] - next[1];
	return drop > -line / 2 && drop < line && next[0] <= above[0] + 1;
}

export interface LinksController {
	/** Lay the current compile's links. Every page's, since a target moves without its page. */
	lay(): void;
	/** Whether `slot` holds any. */
	on(slot: PageSlot): boolean;
	/** Where the link `ev` came from leads. */
	from(ev: Event): Destination | undefined;
	setSession(next: PreviewSession): void;
}

export function createLinks(
	initial: PreviewSession,
	slots: readonly PageSlot[],
	/** Whether a link is a tab stop: not beside an editor, where a paper's citations would each be
	 *  one between the reader and what follows the preview. */
	stops: boolean,
	/** The name of a link to a page, 1-based. */
	nameOf: (page: number) => string
): LinksController {
	let session = initial;
	const planes = new WeakMap<HTMLElement, HTMLElement>();
	const leads = new WeakMap<Element, Destination>();

	function planeOf({ el, layer }: PageSlot): HTMLElement {
		let plane = planes.get(el);
		if (!plane) {
			plane = document.createElement('div');
			Object.assign(plane.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
			layer.before(plane);
			planes.set(el, plane);
		}
		return plane;
	}

	function make(): HTMLAnchorElement {
		const a = document.createElement('a');
		a.className = LINK_CLASS;
		a.setAttribute('role', 'link');
		a.draggable = false;
		a.style.pointerEvents = 'auto';
		a.style.cursor = 'pointer';
		// Enter presses only an anchor with an `href`.
		a.addEventListener('keydown', (ev) => {
			if (ev.key !== 'Enter' || a.hasAttribute('href')) return;
			ev.preventDefault();
			a.click();
		});
		return a;
	}

	function set(a: HTMLAnchorElement, to: Destination, continues: boolean): void {
		leads.set(a, to);
		if ('url' in to) {
			a.href = to.url;
			a.target = targetOf(to.url);
			a.rel = 'noopener noreferrer';
			a.setAttribute('aria-label', to.url);
		} else {
			for (const name of ['href', 'target', 'rel']) a.removeAttribute(name);
			a.setAttribute('aria-label', nameOf(to.place.page + 1));
		}
		a.tabIndex = stops && !continues ? 0 : -1;
		if (continues) a.setAttribute('aria-hidden', 'true');
		else a.removeAttribute('aria-hidden');
	}

	const from = (ev: Event): Destination | undefined =>
		ev.target instanceof Element ? leads.get(ev.target) : undefined;

	return {
		lay() {
			const byPage = new Map<number, PageLink[]>();
			for (const link of session.links()) {
				const page = byPage.get(link.page);
				if (page) page.push(link);
				else byPage.set(link.page, [link]);
			}
			const coarse = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
			for (const slot of slots) {
				const links = byPage.get(slot.page) ?? [];
				if (!links.length && !planes.has(slot.el)) continue;
				const plane = planeOf(slot);
				let count = 0;
				let before: Destination | undefined;
				let above: PdfRect | undefined;
				const rects = links.map((link) => link.rect);
				for (const [i, link] of links.entries()) {
					const to = destinationOf(link);
					if (!to) continue;
					// An anchor stands across compiles, so one between a press and its release takes the
					// click, and one with the focus keeps it.
					const a = (plane.children[count] ?? plane.appendChild(make())) as HTMLAnchorElement;
					// A link broken over lines is a box a line, and one link to a keyboard.
					set(a, to, !!before && !!above && same(before, to) && wraps(above, link.rect));
					// A link out keeps to its ink: the text around it is the writer's to click.
					const rect = 'place' in to ? hitRect(rects, i, coarse) : link.rect;
					applyPercentRect(a, rectToPercent(rect, slot.size));
					before = to;
					above = link.rect;
					count++;
				}
				while (plane.children.length > count) plane.lastElementChild?.remove();
			}
		},
		on: ({ el }) => !!planes.get(el)?.childElementCount,
		from,
		setSession(next) {
			session = next;
		}
	};
}
