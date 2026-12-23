// The click bridge: a click on a page slot resolves pixel -> PDF-pt -> an address, surfaced through
// `onPick`, one on a jump goes where it leads, and one on a link out asks whether to open it or edit
// its text. Also the editor->preview scroll commands, which measure an ephemeral marker at the
// target's % position.
//
// The scroll writes `container.scrollTop` rather than calling `marker.scrollIntoView()`, which
// walks every scrollable ancestor and drags a host whose document scrolls to the preview on each
// keystroke. Down the page it glides (`glide.ts`), and no `scroll-behavior` is on the container.
import type { FieldRegion } from '@quillmark/wasm';
import { enclosing, type Landing } from '../core/address.js';
import { take, type Awaitable, type PreviewSession } from '../core/session.js';
import type { Destination, LinkPlace } from './links.js';
import { lentTo, type PageSlot } from './paint.js';
import { createGlide, type Glide } from './glide.js';
import { cutWashes, washBoxes, washPlace } from './wash.js';
import {
	boxesForField,
	rectToPercent,
	clickToPdfPt,
	pxToPt,
	applyPercentRect,
	type PercentRect
} from './geometry.js';

/**
 * Every trip is held while the pane has no box to measure against; the last one held runs when it
 * has one again.
 */
export interface BridgeController {
	/**
	 * Scroll `field`'s first box to centre; `false` when this compile places none for that address.
	 */
	scrollToField(field: string): boolean;
	/**
	 * Bring the caret rect at `field`/`pos` into view; a no-op off-content or while it is in view.
	 */
	focusPosition(field: string, pos: number): void;
	/** Glide to a place in the document, centred, and wash its line. */
	goTo(place: LinkPlace): void;
	/**
	 * Bring an edit into view: its caret where `pos` gives one, else the nearest of `field`'s boxes,
	 * and nothing while any of them is in view. A field this compile places nowhere is followed to
	 * what it sits in: its row, its list, its card. The place is washed where the pane had to go to
	 * it, or was hidden.
	 */
	followEdit(field: string, pos?: number): void;
	/** Drop the caret trip still waiting on the session. */
	cancel(): void;
	destroy(): void;
}

/**
 * A pane hidden by the shell's narrow switch (`preset/shell.css`) measures 0×0, as does every box
 * on it, which {@link inView} would read as in view.
 */
function hasBox(port: DOMRect): boolean {
	return port.width > 0 && port.height > 0;
}

/** The vertical extent a trip reads; a `DOMRect` is one. */
export interface VerticalSpan {
	top: number;
	bottom: number;
	height: number;
}

/**
 * What a click may miss a field's ink by and still land on it, in CSS px of the page as drawn.
 */
const CLICK_SLACK_PX = 2;

/** What a target revealed across keeps between it and the pane's edge, in CSS px. */
const GUTTER = 16;

/**
 * What a target brought in keeps between it and the edge it came over, against the pane's height. A
 * few lines, so a caret typed past the foot moves the pane once and then writes into the room.
 */
const ROOM = 1 / 10;

/** The part of a box, against the pane's, that has to show for the box to count as in view. */
const SHOWN = 1 / 3;

/**
 * Whether enough of `target` shows in `port` to be seen: all of it, or a third of the port's height
 * where it is taller than that.
 */
export function inView(target: VerticalSpan, port: VerticalSpan): boolean {
	const shown = Math.min(target.bottom, port.bottom) - Math.max(target.top, port.top);
	return shown >= Math.min(target.height, port.height * SHOWN) - 1;
}

/**
 * How far down to move `port` for `target`: nothing while it is in view, else the least that brings
 * it in with {@link ROOM} to spare. A target taller than the port is read from its head.
 */
export function tripTo(target: VerticalSpan, port: VerticalSpan): number {
	if (inView(target, port)) return 0;
	if (target.height >= port.height) return target.top - GUTTER - port.top;
	const room = roomFor(target, port);
	const above = target.top - room - port.top;
	return above < 0 ? above : target.bottom + room - port.bottom;
}

function roomFor(target: VerticalSpan, port: VerticalSpan): number {
	return Math.min(port.height * ROOM, (port.height - target.height) / 2);
}

/** How far `target` reaches past the nearer of `port`'s edges, negative inside it. */
function past(target: VerticalSpan, port: VerticalSpan): number {
	return Math.max(port.top - target.top, target.bottom - port.bottom);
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
	glide: Glide = createGlide(container),
	links?: LinkClicks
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

	// Where the % rect `pct` on `slot` sits once the pane has settled: a throwaway absolute marker,
	// measured and removed. Read mid-glide as it stands, the next keystroke would send the pane
	// somewhere else.
	function measure(slot: PageSlot, pct: PercentRect): DOMRect {
		const marker = document.createElement('div');
		applyPercentRect(marker, pct);
		slot.el.appendChild(marker);
		const rect = marker.getBoundingClientRect();
		marker.remove();
		const left = glide.left();
		return left ? new DOMRect(rect.x, rect.y - left, rect.width, rect.height) : rect;
	}

	// Centre `target` vertically in `port`; the cross axis takes the minimum trip.
	function centre(target: DOMRect, port: DOMRect, arriving: boolean): void {
		down(target.top + target.height / 2 - (port.top + port.height / 2), arriving);
		reveal(target, port);
	}
	function bring(target: DOMRect, port: DOMRect, arriving: boolean): void {
		down(tripTo(target, port), arriving);
		reveal(target, port);
	}
	// A pane just shown opens where it is wanted, since no one saw it stand anywhere else.
	function down(by: number, arriving: boolean): void {
		glide.by(by, arriving ? 'once' : undefined);
	}
	function reveal(target: DOMRect, port: DOMRect): void {
		if (target.left < port.left) container.scrollLeft += target.left - port.left - GUTTER;
		else if (target.right > port.right) container.scrollLeft += target.right - port.right + GUTTER;
	}

	// Runs the held trip once the pane has a box again. Guarded for jsdom, which has no
	// ResizeObserver.
	if (typeof ResizeObserver !== 'undefined') {
		const observer = new ResizeObserver(() => {
			if (!hasBox(container.getBoundingClientRect())) {
				glide.stop();
				return cutWashes(slots);
			}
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

	function scrollToField(field: string, arriving = false): boolean {
		cancel();
		const box = boxesForField(field, session.fieldBoxes(field), () => session.regions())[0];
		if (!box) return false;
		const slot = slots[box.page];
		if (!slot) return false;
		const port = container.getBoundingClientRect();
		// Placed, so `true`; a pane with no box yet is not a no.
		if (!hasBox(port)) {
			held.run = () => void scrollToField(field, true);
			return true;
		}
		// A discrete act, so it centres every time.
		centre(measure(slot, rectToPercent(box.rect, slot.size)), port, arriving);
		return true;
	}

	function goTo(place: LinkPlace, arriving = false): void {
		cancel();
		const slot = slots[place.page];
		if (!slot) return;
		const port = container.getBoundingClientRect();
		if (!hasBox(port)) {
			held.run = () => goTo(place, true);
			return;
		}
		const { x, y } = place;
		const target = measure(slot, rectToPercent([x, y, x, y], slot.size));
		centre(target, port, arriving);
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

	function followEdit(field: string, pos?: number, arriving = false): void {
		if (pos === undefined) followField(field, arriving);
		else
			locate(
				field,
				pos,
				(region) => land(region, field, pos, arriving),
				() => followField(field, arriving)
			);
	}

	function followField(field: string, arriving: boolean): void {
		cancel();
		const port = container.getBoundingClientRect();
		if (!hasBox(port)) {
			held.run = () => followEdit(field, undefined, true);
			return;
		}
		// Read once however far the climb goes, since a read marshals every placement.
		let read: readonly FieldRegion[] | undefined;
		const regions = (): readonly FieldRegion[] => (read ??= session.regions());
		let boxes: readonly FieldRegion[] = [];
		for (let at: string | undefined = field; at && !boxes.length; at = enclosing(at))
			boxes = boxesForField(at, session.fieldBoxes(at), regions);
		const rects = boxes.flatMap(({ page, rect }) => {
			const slot = slots[page];
			return slot ? [measure(slot, rectToPercent(rect, slot.size))] : [];
		});
		if (!rects.length) return;
		const nearest = rects.reduce((a, b) => (past(b, port) < past(a, port) ? b : a));
		const target = rects.find((r) => inView(r, port)) ?? nearest;
		if (arriving || !inView(target, port)) washBoxes(slots, field, boxes);
		bring(target, port, arriving);
	}

	function focusPosition(field: string, pos: number): void {
		locate(field, pos, (region) => land(region, field, pos, false));
	}

	function locate(
		field: string,
		pos: number,
		found: (region: FieldRegion) => void,
		missing?: () => void
	): void {
		cancel();
		if (asked) {
			next = () => locate(field, pos, found, missing);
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
				if (!over()) return;
				if (region) found(region);
				else missing?.();
			},
			(err) => {
				if (over()) fault(err);
			}
		);
	}

	/** The caret's line across its field. */
	function lineOf({ page, rect }: FieldRegion, field: string): Pick<FieldRegion, 'page' | 'rect'> {
		const [x0, y0, x1, y1] = rect;
		const across = session
			.fieldBoxes(field)
			.find((b) => b.page === page && b.rect[1] <= y1 && b.rect[3] >= y0);
		return { page, rect: [across?.rect[0] ?? x0, y0, across?.rect[2] ?? x1, y1] };
	}

	function land(region: FieldRegion, field: string, pos: number, arriving: boolean): void {
		const slot = slots[region.page];
		if (!slot) return;
		// Held before the trip is measured, which finds everything in view of a zero-sized pane. The request is held,
		// so it re-locates against the compile current on return.
		const port = container.getBoundingClientRect();
		if (!hasBox(port)) {
			held.run = () => followEdit(field, pos, true);
			return;
		}
		const target = measure(slot, rectToPercent(region.rect, slot.size));
		// A caret typed over the edge is where the reader is looking. One further off was not followed
		// there by eye, so its line is shown.
		if (arriving || past(target, port) > roomFor(target, port))
			washBoxes(slots, field, [lineOf(region, field)]);
		bring(target, port, arriving);
	}

	return {
		scrollToField,
		focusPosition,
		goTo,
		followEdit,
		cancel,
		destroy() {
			cancel();
			for (const off of unlisten) off();
		}
	};
}
