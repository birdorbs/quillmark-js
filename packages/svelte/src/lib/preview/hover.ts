// The page's answer to a resting pointer: a tint over the boxes of the field a click there would
// land in, and a pointer cursor on its page. It waits for the pointer to rest, so a pointer
// crossing the page draws nothing, and it leaves with the pointer.
import { applyPercentRect, boxesForField, rectToPercent } from './geometry.js';
import { landingAt } from './bridge.js';
import { take, type PreviewSession } from '../core/session.js';
import { lentTo, type PageSlot } from './paint.js';

const HOVER_CLASS = 'qm-preview-hover';
const PICK_CLASS = 'qm-preview-pick';
/** How long the pointer rests before the page answers it. A dwell, not a motion: reduced motion
 *  keeps it. */
const REST_MS = 120;
/** What the pointer may leave a tinted box by and still be on it, in CSS px. */
const SLACK_PX = 4;

export interface HoverController {
	/** Drop the tint: the layout under it has moved. */
	clear(): void;
	destroy(): void;
}

export function createHover(
	session: PreviewSession,
	container: HTMLElement,
	slots: readonly PageSlot[],
	fault: (err: unknown) => void,
	/** Whether a click from `ev` leaves for a place in the document, whatever field is under it. */
	jumps: (ev: Event) => boolean = () => false
): HoverController {
	const unlisten: Array<() => void> = [];
	let planes: HTMLElement[] = [];
	let shown: string | undefined;
	let resting: ReturnType<typeof setTimeout> | undefined;
	// Which rest the page is answering: a pointer that has moved on takes no late answer.
	let rest = 0;

	function clear(): void {
		rest++;
		clearTimeout(resting);
		resting = undefined;
		for (const plane of planes) plane.remove();
		planes = [];
		shown = undefined;
		for (const { el } of slots) el.classList.remove(PICK_CLASS);
	}

	function on(x: number, y: number): boolean {
		return planes.some((plane) => {
			const box = plane.getBoundingClientRect();
			return (
				x >= box.left - SLACK_PX &&
				x <= box.right + SLACK_PX &&
				y >= box.top - SLACK_PX &&
				y <= box.bottom + SLACK_PX
			);
		});
	}

	function show(page: number, x: number, y: number): void {
		resting = undefined;
		const slot = slots[page];
		if (!slot) return;
		const mine = rest;
		void take(
			() => landingAt(session, slot, x, y),
			(at) => {
				if (mine === rest) tint(slot, at?.field);
			},
			(err) => {
				if (mine !== rest) return;
				clear();
				fault(err);
			}
		);
	}

	function tint(slot: PageSlot, field: string | undefined): void {
		if (field === shown) return;
		clear();
		if (!field) return;
		const boxes = boxesForField(field, session.fieldBoxes(field), () => session.regions());
		for (const box of boxes) {
			const at = slots[box.page];
			if (!at) continue;
			const plane = document.createElement('div');
			plane.className = HOVER_CLASS;
			applyPercentRect(plane, rectToPercent(box.rect, at.size));
			at.el.appendChild(plane);
			planes.push(plane);
		}
		shown = field;
		slot.el.classList.add(PICK_CLASS);
	}

	for (const { page, el } of slots) {
		const move = (ev: PointerEvent): void => {
			if (ev.pointerType !== 'mouse') return;
			if (lentTo(slots[page], ev) || jumps(ev)) return clear();
			if (shown !== undefined && on(ev.clientX, ev.clientY)) return;
			clear();
			const { clientX, clientY } = ev;
			resting = setTimeout(() => {
				try {
					show(page, clientX, clientY);
				} catch (err) {
					clear();
					fault(err);
				}
			}, REST_MS);
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerleave', clear);
		unlisten.push(() => {
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerleave', clear);
		});
	}
	// The pages move under a pointer that does not, and no pointer event says so.
	container.addEventListener('scroll', clear, { passive: true });
	unlisten.push(() => container.removeEventListener('scroll', clear));

	return {
		clear,
		destroy() {
			clear();
			for (const off of unlisten) off();
		}
	};
}
