// The arrival wash on the page: a plane over each of a field's boxes, played by `core/bloom.ts` and
// removed once it has decayed, so the preview is left with no ink of its own.
import { bloom } from '../core/bloom.js';
import type { FieldRegion } from '@quillmark/wasm';
import { applyPercentRect, boxesForField, rectToPercent } from './geometry.js';
import type { PreviewSession } from '../core/session.js';
import type { LinkPlace } from './links.js';
import type { PageSlot } from './paint.js';

const WASH_CLASS = 'qm-preview-wash';
/** How far a jump's wash reaches over and under the point it leads to, in PDF points: a line. */
const LINE_PT = { over: 4, under: 14 };

/** Cut every plane still playing on `field`, or on any field when `field` is unset. */
export function cutWashes(slots: readonly PageSlot[], field?: string): void {
	for (const { el } of slots) {
		for (const plane of el.querySelectorAll<HTMLElement>(`.${WASH_CLASS}`)) {
			if (field === undefined || plane.dataset.field === field) plane.remove();
		}
	}
}

/**
 * Wash every box this compile places at `field`; `false` when it places none. A wash still playing
 * on the same address is cut first, so two quick washes do not stack alphas.
 */
export function washField(
	session: PreviewSession,
	slots: readonly PageSlot[],
	field: string
): boolean {
	const boxes = boxesForField(field, session.fieldBoxes(field), () => session.regions());
	return washBoxes(slots, field, boxes);
}

/** {@link washField} over boxes the caller has in hand. */
export function washBoxes(
	slots: readonly PageSlot[],
	field: string,
	boxes: readonly Pick<FieldRegion, 'page' | 'rect'>[]
): boolean {
	cutWashes(slots, field);
	let placed = false;
	for (const box of boxes) {
		const slot = slots[box.page];
		if (!slot) continue;
		placed = true;
		const plane = document.createElement('div');
		plane.className = WASH_CLASS;
		plane.dataset.field = field;
		applyPercentRect(plane, rectToPercent(box.rect, slot.size));
		slot.el.appendChild(plane);
		const run = bloom(plane);
		if (run) run.onfinish = run.oncancel = () => plane.remove();
		else plane.remove();
	}
	return placed;
}

/**
 * Wash the line a jump led to, across the page: the compile gives a point at the edge of a column,
 * which says where the line is and not how wide.
 */
export function washPlace(slots: readonly PageSlot[], { page, y }: LinkPlace): void {
	const width = slots[page]?.size.widthPt ?? 0;
	cutWashes(slots);
	washBoxes(slots, '', [{ page, rect: [0, y - LINE_PT.under, width, y + LINE_PT.over] }]);
}
