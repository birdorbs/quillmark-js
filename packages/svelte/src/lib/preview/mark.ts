// The focused field's place on the page: a plane at each of its boxes, standing while the host
// says the field is active. The sheet draws it as a bar in the margin beside the ink
// (`Preview.svelte`), so it covers nothing a reader is reading.
import type { LiveSession } from '@quillmark/wasm';
import { applyPercentRect, boxesForField, rectToPercent } from './geometry.js';
import type { PageSlot } from './paint.js';

const MARK_CLASS = 'qm-preview-mark';

export function cutMarks(slots: readonly PageSlot[]): void {
	for (const { el } of slots) {
		for (const plane of el.querySelectorAll(`.${MARK_CLASS}`)) plane.remove();
	}
}

/** Mark every box this compile places at `field`, in place of any mark standing; `false` when it
 *  places none. */
export function markField(
	session: LiveSession,
	slots: readonly PageSlot[],
	field: string
): boolean {
	const boxes = boxesForField(field, session.fieldBoxes(field), () => session.regions());
	cutMarks(slots);
	let placed = false;
	for (const box of boxes) {
		const slot = slots[box.page];
		if (!slot) continue;
		placed = true;
		const plane = document.createElement('div');
		plane.className = MARK_CLASS;
		applyPercentRect(plane, rectToPercent(box.rect, slot.size));
		slot.el.appendChild(plane);
	}
	return placed;
}
