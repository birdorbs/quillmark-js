// The click bridge: a click on a page slot resolves pixel -> PDF-pt -> an address, surfaced through
// `onPick`. Also the editor->preview scroll commands, which measure an ephemeral marker at the
// target's % position.
//
// The scroll writes `container.scrollTop` rather than calling `marker.scrollIntoView()`, which
// walks every scrollable ancestor and drags a host whose document scrolls to the preview on each
// keystroke. Down the page it glides (`glide.ts`), and no `scroll-behavior` is on the container.
import type { FieldRegion } from '@quillmark/wasm';
import { enclosing, type Landing } from '../core/address.js';
import { take, type Awaitable, type PreviewSession } from '../core/session.js';
import { lentTo, type PageSlot } from './paint.js';
import { createGlide, type Glide } from './glide.js';
import { cutWashes, washBoxes } from './wash.js';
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
	 * Bring the caret rect at `field`/`pos` into view; a no-op off-content or when already clear of
	 * the fold.
	 */
	focusPosition(field: string, pos: number): void;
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

/** What a target revealed across keeps between it and the pane's edge, in CSS px. */
const GUTTER = 16;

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

function clearance(target: VerticalSpan, port: VerticalSpan): number {
	return Math.min(Math.max(target.height, MIN_CLEARANCE), (port.height - target.height) / 3);
}

/**
 * Whether `target` sits clear of `port`'s edges by the fold's clearance, which is the target's own
 * height, so it scales with zoom as the caret does. The floor is {@link MIN_CLEARANCE}, for a
 * zero-height rect. The cap is a third of the room the port has to spare, so a target too tall for
 * its own clearance passes once centred rather than being re-centred by every keystroke. A target
 * taller than the port is clear while it covers the port.
 */
export function clearOfTheFold(target: VerticalSpan, port: VerticalSpan): boolean {
	if (target.height >= port.height) return target.top <= port.top && target.bottom >= port.bottom;
	const room = clearance(target, port);
	return target.top - room >= port.top && target.bottom + room <= port.bottom;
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
	glide: Glide = createGlide(container)
): BridgeController {
	const unlisten: Array<() => void> = [];

	if (onPick) {
		for (const { page, el } of slots) {
			const handleClick = (ev: MouseEvent): void => {
				// Re-read through the live array: a refresh swaps slot objects to re-cache `size`.
				const slot = slots[page];
				if (!slot || lentTo(slot, ev)) return;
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

	// Centre `target` vertically in `port`; the cross axis takes the minimum trip. A pane just shown
	// opens where it is wanted, since no one saw it stand anywhere else.
	function centre(target: DOMRect, port: DOMRect, arriving: boolean): void {
		down(target.top + target.height / 2 - (port.top + port.height / 2), arriving);
		reveal(target, port);
	}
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
		const shown = rects.find((r) => inView(r, port));
		if (arriving || !shown) washBoxes(slots, field, boxes);
		if (shown) return reveal(shown, port);
		const middle = port.top + port.height / 2;
		const away = (r: DOMRect): number => Math.max(r.top - middle, middle - r.bottom);
		const nearest = rects.reduce((a, b) => (away(b) < away(a) ? b : a));
		if (nearest.height < port.height) return centre(nearest, port, arriving);
		// Taller than the pane, so it is read from its head.
		down(nearest.top - port.top - GUTTER, arriving);
		reveal(nearest, port);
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
		// Held before the fold test, which would call a zero-sized pane clear. The request is held,
		// so it re-locates against the compile current on return.
		const port = container.getBoundingClientRect();
		if (!hasBox(port)) {
			held.run = () => followEdit(field, pos, true);
			return;
		}
		// Called per keystroke, so it moves the pane only when the caret has left the fold; across,
		// the least trip.
		const target = measure(slot, rectToPercent(region.rect, slot.size));
		// A caret typed past the fold is half a pane from its centre. One further off was not followed
		// there by eye, so its line is shown.
		const travel = Math.abs(target.top + target.height / 2 - (port.top + port.height / 2));
		if (arriving || travel > port.height) washBoxes(slots, field, [lineOf(region, field)]);
		if (clearOfTheFold(target, port)) return reveal(target, port);
		if (!inView(target, port)) return centre(target, port, arriving);
		// Still in view, so the least trip down too: the line under the reader's eye stays there.
		const room = clearance(target, port);
		const above = target.top - room - port.top;
		down(above < 0 ? above : target.bottom + room - port.bottom, arriving);
		reveal(target, port);
	}

	return {
		scrollToField,
		focusPosition,
		followEdit,
		cancel,
		destroy() {
			cancel();
			for (const off of unlisten) off();
		}
	};
}
