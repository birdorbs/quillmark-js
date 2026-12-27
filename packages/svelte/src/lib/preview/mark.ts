// The focused field's place on the page: a plane at each of its boxes, standing while the host
// says the field is active. The sheet draws it as a faint accent tint over the ink
// (`Preview.svelte`).
//
// A body takes none. The mark tells one field's place from its neighbours', and a body is most of
// its page: a writer in it for a whole session would proofread every line through the tint.
import { applyPercentRect, boxesForField, rectToPercent } from './geometry.js';
import type { PreviewSession } from '../core/session.js';
import type { PageSlot } from './paint.js';

const MARK_CLASS = 'qm-preview-mark';

/** `document.body` or a card's: the grammar's own terminal, which no field's name can spell. */
const BODY = /^(?:document|cards(?:\.[^.[]+)?\[\d+\])\.body$/;

export function cutMarks(slots: readonly PageSlot[]): void {
	for (const { el } of slots) {
		for (const plane of el.querySelectorAll(`.${MARK_CLASS}`)) plane.remove();
	}
}

/** Mark every box this compile places at `field`, in place of any mark standing; `false` when it
 *  places none, as for a body. */
export function markField(
	session: PreviewSession,
	slots: readonly PageSlot[],
	field: string
): boolean {
	cutMarks(slots);
	if (BODY.test(field)) return false;
	const boxes = boxesForField(field, session.fieldBoxes(field), () => session.regions());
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
