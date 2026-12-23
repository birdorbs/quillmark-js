// What a click on a link out puts beside it: the address, a link that opens it, and a button that
// goes to its text in the editor. It stands on the page, so it scrolls and zooms with the link.
import type { PageSlot } from './paint.js';

const BUBBLE_CLASS = 'qm-link-bubble';
/** On the link the bubble speaks for, every line of it. */
const ASKED_CLASS = 'qm-link-asked';
/** What the bubble keeps from the pane's edges, in CSS px. */
const EDGE_PX = 8;
/** Its width at the most, in a pane that has the room. */
const MOST_REM = 22;
/** What it keeps from the link's lines, in CSS px. */
const GAP_PX = 6;

export interface BubbleWords {
	open: string;
	edit: string;
}

export interface LinkBubble {
	/** Answers what stands it at `anchor`, a link's, in the place of any other. A Worker says whose
	 *  the text is a turn later, and a close in between calls the offer off: the anchor may be
	 *  another link's by then. `edit` is absent where no field owns the text. */
	ask(slot: PageSlot, anchor: HTMLAnchorElement): (edit?: () => void) => void;
	/** Take it down, and call off one still to come. */
	close(): void;
	destroy(): void;
}

/** An address as a reader knows it: a web one without its scheme, a mail or phone one likewise. */
const shown = (url: string): string =>
	url.replace(/^(?:https?:\/\/|mailto:|tel:)/, '').replace(/\/$/, '');

/** Every box of `anchor`'s link: one broken over lines is an anchor a line, each after the first
 *  hidden from a screen reader (`links.ts`). */
function linesOf(anchor: Element): Element[] {
	const goesOn = (el: Element | null): el is Element => el?.getAttribute('aria-hidden') === 'true';
	let first = anchor;
	while (goesOn(first) && first.previousElementSibling) first = first.previousElementSibling;
	const lines = [first];
	for (let el = first.nextElementSibling; goesOn(el); el = el.nextElementSibling) lines.push(el);
	return lines;
}

export function createLinkBubble(container: HTMLElement, words: BubbleWords): LinkBubble {
	let el: HTMLElement | undefined;
	let asked: Element[] = [];
	let turn = 0;

	function close(): void {
		turn++;
		el?.remove();
		el = undefined;
		for (const line of asked) line.classList.remove(ASKED_CLASS);
		asked = [];
	}
	const pressed = (ev: Event): void => {
		if (!(ev.target instanceof Node && el?.contains(ev.target))) close();
	};
	const keyed = (ev: KeyboardEvent): void => {
		if (ev.key === 'Escape') close();
	};
	function show(slot: PageSlot, anchor: HTMLAnchorElement, edit?: () => void): void {
		close();
		const bubble = (el = document.createElement('div'));
		bubble.className = BUBBLE_CLASS;
		bubble.setAttribute('role', 'group');
		bubble.setAttribute('aria-label', anchor.href);
		// The page under it reads a click and a resting pointer as its own.
		for (const type of ['click', 'pointermove'])
			bubble.addEventListener(type, (ev) => ev.stopPropagation());

		asked = linesOf(anchor);
		for (const line of asked) line.classList.add(ASKED_CLASS);

		const address = document.createElement('span');
		address.textContent = shown(anchor.href);
		const open = document.createElement('a');
		open.href = anchor.href;
		open.target = anchor.target;
		open.rel = anchor.rel;
		open.textContent = words.open;
		open.addEventListener('click', () => setTimeout(close));
		bubble.append(address, open);
		if (edit) {
			const button = document.createElement('button');
			button.type = 'button';
			button.textContent = words.edit;
			button.addEventListener('click', () => {
				close();
				edit();
			});
			bubble.append(button);
		}
		slot.el.appendChild(bubble);
		const port = container.getBoundingClientRect();
		bubble.style.maxWidth = `min(${MOST_REM}rem, ${port.width - 2 * EDGE_PX}px)`;

		// The boxes before the bubble's own entrance scales it.
		const width = bubble.offsetWidth;
		const height = bubble.offsetHeight;
		const page = slot.el.getBoundingClientRect();
		const link = anchor.getBoundingClientRect();
		const most = port.right - EDGE_PX - width;
		const centred = link.left + (link.width - width) / 2;
		const left = Math.max(port.left + EDGE_PX, Math.min(centred, most));
		// Clear of every line of the link, under the last or over the first; by the one clicked where
		// neither is in the pane.
		const ends = asked.map((line) => line.getBoundingClientRect());
		const under = Math.max(...ends.map((end) => end.bottom)) + GAP_PX;
		const over = Math.min(...ends.map((end) => end.top)) - GAP_PX - height;
		const inPane = (top: number): boolean => top >= port.top && top + height <= port.bottom;
		const top = [under, over].find(inPane) ?? link.bottom + GAP_PX;
		const below = top !== over;
		bubble.style.transformOrigin = `${link.left + link.width / 2 - left}px ${below ? '0' : '100%'}`;
		bubble.style.left = `${((left - page.left) / page.width) * 100}%`;
		bubble.style.top = `${((top - page.top) / page.height) * 100}%`;
	}
	document.addEventListener('pointerdown', pressed, true);
	document.addEventListener('keydown', keyed, true);

	return {
		ask(slot, anchor) {
			close();
			const mine = turn;
			return (edit) => {
				if (mine === turn) show(slot, anchor, edit);
			};
		},
		close,
		destroy() {
			close();
			document.removeEventListener('pointerdown', pressed, true);
			document.removeEventListener('keydown', keyed, true);
		}
	};
}
