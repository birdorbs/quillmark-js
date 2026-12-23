// The click bridge: a click on a page slot resolves pixel -> PDF-pt -> an address, surfaced through
// `onPick`, one on a jump goes where it leads, and one on a link out asks whether to open it or edit
// its text. Also the editor->preview scroll commands, which measure an ephemeral marker at the
// target's % position.
//
// The scroll writes `container.scrollTop` rather than calling `marker.scrollIntoView()`, which
// walks every scrollable ancestor and drags a host whose document scrolls to the preview on each
// keystroke. A jump glides (`glide.ts`) and any other trip is instant: no
// `scroll-behavior` on the container.
import type { FieldRegion } from '@quillmark/wasm';
import type { Landing } from '../core/address.js';
import { take, type Awaitable, type PreviewSession } from '../core/session.js';
import type { Destination, LinkPlace } from './links.js';
import { lentTo, type PageSlot } from './paint.js';
import { createGlide, type Glide } from './glide.js';
import { washPlace } from './wash.js';
import {
	boxesForField,
	rectToPercent,
	clickToPdfPt,
	pxToPt,
	applyPercentRect,
	type PercentRect
} from './geometry.js';

/**
 * Both trips are held while the pane has no box to measure against; the last one held runs when it
 * has one again.
 */
export interface BridgeController {
	/**
	 * Scroll `field`'s first box to centre; `false` when this compile places none for that address.
	 */
	scrollToField(field: string): boolean;
	/**
	 * Bring the caret rect at `field`/`pos` into view; a no-op off-content or when already clear of
	 * the fold.
	 */
	focusPosition(field: string, pos: number): void;
	/** Glide to a place in the document, centred, and wash its line. */
	goTo(place: LinkPlace): void;
	/** Drop the caret trip still waiting on the session. */
	cancel(): void;
	destroy(): void;
}

/**
 * A pane hidden by the shell's narrow switch (`preset/shell.css`) measures 0×0, as does every box
 * on it, which the clearance arithmetic would read as a caret clear of both edges.
 */
function hasBox(port: DOMRect): boolean {
	return port.width > 0 && port.height > 0;
}

/** The vertical extent the fold test reads; a `DOMRect` is one. */
export interface VerticalSpan {
	top: number;
	bottom: number;
	height: number;
}

/** What a rect reporting no height clears an edge by, in CSS px. */
const MIN_CLEARANCE = 8;

/**
 * What a click may miss a field's ink by and still land on it, in CSS px of the page as drawn.
 */
const CLICK_SLACK_PX = 2;

/**
 * Whether `target` sits clear of `port`'s edges by the fold's clearance, which is the target's own
 * height, so it scales with zoom as the caret does. The floor is {@link MIN_CLEARANCE}, for a
 * zero-height rect. The cap is a third of the room the port has to spare, so a target too tall for
 * its own clearance passes once centred rather than being re-centred by every keystroke. A target
 * taller than the port is clear while it covers the port.
 */
export function clearOfTheFold(target: VerticalSpan, port: VerticalSpan): boolean {
	if (target.height >= port.height) return target.top <= port.top && target.bottom >= port.bottom;
	const clearance = Math.min(
		Math.max(target.height, MIN_CLEARANCE),
		(port.height - target.height) / 3
	);
	return target.top - clearance >= port.top && target.bottom + clearance <= port.bottom;
}

/**
 * The last trip a pane with no box could not run. A cell so a rebuilt bridge inherits it
 * (`controller.ts`).
 */
export interface HeldTrip {
	run?: () => void;
}

/**
 * Where a click at viewport `(x, y)` on `slot` lands. Two rungs: `positionAt` over span-tracked
 * content, then `fieldAt` over every tracked placement. The second carries no `pos`: a fabricated
 * `0` would be an invented offset.
 */
export function landingAt(
	session: PreviewSession,
	slot: PageSlot,
	x: number,
	y: number
): Awaitable<Landing | undefined> {
	const box = slot.el.getBoundingClientRect();
	const pt = clickToPdfPt(x - box.left, y - box.top, box.width, box.height, slot.size);
	const tol = pxToPt(CLICK_SLACK_PX, box.width, slot.size);
	const raise = (err: unknown): never => {
		throw err;
	};
	return take(
		() => session.positionAt(slot.page, pt.x, pt.y, tol),
		(hit): Awaitable<Landing | undefined> =>
			hit ??
			take(
				() => session.fieldAt(slot.page, pt.x, pt.y, tol),
				(field) => (field ? { field } : undefined),
				raise
			),
		raise
	);
}

/** A click that means the link, wherever it lands: held with a modifier that opens a link anywhere
 *  else, or made by a keyboard or a screen reader, which aim at no point. */
const meansTheLink = (ev: MouseEvent): boolean =>
	ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.detail === 0;

/** What a click on a link reads and does ({@link createBridge}). */
export interface LinkClicks {
	from(ev: Event): Destination | undefined;
	/** `keyed` where no pointer pressed the link. */
	go(place: LinkPlace, keyed: boolean): void;
	/** Offer to open the link out at `anchor` once called back, and to `edit` its text where a field
	 *  owns it. */
	ask(slot: PageSlot, anchor: HTMLAnchorElement): (edit?: () => void) => void;
}

export function createBridge(
	session: PreviewSession,
	container: HTMLElement,
	slots: readonly PageSlot[],
	onPick: ((at: Landing) => void) | undefined,
	held: HeldTrip = {},
	/** Takes a read of the session that threw from a listener, which has no caller to throw to. */
	fault: (err: unknown) => void = (err) => {
		throw err;
	},
	links?: LinkClicks,
	glide: Glide = createGlide(container)
): BridgeController {
	const unlisten: Array<() => void> = [];

	/** A link out is left to its anchor, which the browser opens. */
	function follow(to: Destination, ev: MouseEvent): void {
		if (!('place' in to)) return;
		ev.preventDefault();
		links?.go(to.place, ev.detail === 0);
	}

	/** Ask what a click on a link out is for: a finger has no modifier to say it with. */
	function ask(slot: PageSlot, anchor: HTMLAnchorElement, ev: MouseEvent): void {
		ev.preventDefault();
		// A browser hands a link the taps near it, so the text read is the link's nearest.
		const box = anchor.getBoundingClientRect();
		const x = Math.min(Math.max(ev.clientX, box.left + 1), box.right - 1);
		const y = (box.top + box.bottom) / 2;
		const offer = links?.ask(slot, anchor);
		take(
			() => landingAt(session, slot, x, y),
			(at) => offer?.(at && onPick && (() => onPick(at))),
			fault
		);
	}

	for (const { page, el } of slots) {
		const handleClick = (ev: MouseEvent): void => {
			// Re-read through the live array: a refresh swaps slot objects to re-cache `size`.
			const slot = slots[page];
			if (!slot || lentTo(slot, ev)) return;
			const link = links?.from(ev);
			if (link) {
				if (!onPick || 'place' in link || meansTheLink(ev)) return follow(link, ev);
				return ask(slot, ev.target as HTMLAnchorElement, ev);
			}
			if (!onPick) return;
			void take(
				() => landingAt(session, slot, ev.clientX, ev.clientY),
				(at) => {
					if (at) onPick(at);
				},
				fault
			);
		};
		el.addEventListener('click', handleClick);
		unlisten.push(() => el.removeEventListener('click', handleClick));
	}

	// Where the % rect `pct` on `slot` currently sits: a throwaway absolute marker, measured and
	// removed.
	function measure(slot: PageSlot, pct: PercentRect): DOMRect {
		const marker = document.createElement('div');
		applyPercentRect(marker, pct);
		slot.el.appendChild(marker);
		const rect = marker.getBoundingClientRect();
		marker.remove();
		return rect;
	}

	const offCentre = (target: DOMRect, port: DOMRect): number =>
		target.top + target.height / 2 - (port.top + port.height / 2);
	// Centre `target` vertically in `port`; the cross axis takes the minimum trip.
	function centre(target: DOMRect, port: DOMRect): void {
		container.scrollTop += offCentre(target, port);
		reveal(target, port);
	}
	function reveal(target: DOMRect, port: DOMRect): void {
		if (target.left < port.left) container.scrollLeft += target.left - port.left;
		else if (target.right > port.right) container.scrollLeft += target.right - port.right;
	}

	// Runs the held trip once the pane has a box again. Guarded for jsdom, which has no
	// ResizeObserver.
	if (typeof ResizeObserver !== 'undefined') {
		const observer = new ResizeObserver(() => {
			if (!hasBox(container.getBoundingClientRect())) return glide.stop();
			if (!held.run) return;
			const trip = held.run;
			held.run = undefined;
			try {
				trip();
			} catch (err) {
				fault(err);
			}
		});
		observer.observe(container);
		unlisten.push(() => observer.disconnect());
	}

	function scrollToField(field: string): boolean {
		cancel();
		glide.stop();
		const box = boxesForField(field, session.fieldBoxes(field), () => session.regions())[0];
		if (!box) return false;
		const slot = slots[box.page];
		if (!slot) return false;
		const port = container.getBoundingClientRect();
		// Placed, so `true`; a pane with no box yet is not a no.
		if (!hasBox(port)) {
			held.run = () => void scrollToField(field);
			return true;
		}
		// A discrete act, so it centres every time.
		centre(measure(slot, rectToPercent(box.rect, slot.size)), port);
		return true;
	}

	function goTo(place: LinkPlace, arriving = false): void {
		cancel();
		glide.stop();
		const slot = slots[place.page];
		if (!slot) return;
		const port = container.getBoundingClientRect();
		if (!hasBox(port)) {
			held.run = () => goTo(place, true);
			return;
		}
		const { x, y } = place;
		const target = measure(slot, rectToPercent([x, y, x, y], slot.size));
		glide.by(offCentre(target, port), arriving ? 'once' : undefined);
		reveal(target, port);
		washPlace(slots, place);
	}

	// One `locate` waits on the session at a time, and the latest caret asked for since runs behind
	// it, so carets typed while a Worker compiles do not queue there.
	let asked: { wanted: boolean } | undefined;
	let next: (() => void) | undefined;
	function cancel(): void {
		if (asked) asked.wanted = false;
		next = undefined;
	}

	function focusPosition(field: string, pos: number): void {
		cancel();
		glide.stop();
		if (asked) {
			next = () => focusPosition(field, pos);
			return;
		}
		const trip = (asked = { wanted: true });
		const over = (): boolean => {
			asked = undefined;
			next?.();
			return trip.wanted;
		};
		void take(
			() => session.locate(field, pos),
			(region) => {
				if (over() && region) land(region, field, pos);
			},
			(err) => {
				if (over()) fault(err);
			}
		);
	}

	function land(region: FieldRegion, field: string, pos: number): void {
		const slot = slots[region.page];
		if (!slot) return;
		// Held before the fold test, which would call a zero-sized pane clear. The request is held,
		// so it re-locates against the compile current on return.
		const port = container.getBoundingClientRect();
		if (!hasBox(port)) {
			held.run = () => focusPosition(field, pos);
			return;
		}
		// Called per keystroke, so it moves the pane only when the caret has left the fold; across,
		// the least trip.
		const target = measure(slot, rectToPercent(region.rect, slot.size));
		if (clearOfTheFold(target, port)) reveal(target, port);
		else centre(target, port);
	}

	return {
		scrollToField,
		focusPosition,
		goTo,
		cancel,
		destroy() {
			cancel();
			for (const off of unlisten) off();
		}
	};
}
