// The one pixel<->PDF-pt transform, and the rule for which rects an address has. Pure: no DOM, no
// session.
import type { FieldRegion, PageSize } from '@quillmark/wasm';

/** A page rect in PDF points, `[x0, y0, x1, y1]`, bottom-left origin (`FieldRegion.rect`'s shape). */
export type PdfRect = readonly [number, number, number, number];

/** A rect as CSS percent of the page box (top-left origin; Y is flipped from PDF-pt). */
export interface PercentRect {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** A point in PDF points, bottom-left origin (the space `positionAt`/`fieldAt` read). */
export interface PdfPoint {
	x: number;
	y: number;
}

/**
 * An address's boxes: `fieldBoxes`'s union, else every `regions()` rect at or under it.
 * `fieldBoxes` answers `[]` for a scalar reference
 * the plate places without tracking its content and for an array itself; the fallback
 * takes the address and its descendants, matched at a path boundary (`.` or `[`):
 * `document.keywords` matches `document.keywords[0]`, not `document.keywords_note`.
 *
 * `regions` is a thunk because taking it marshals every placement across the WASM boundary.
 */
export function boxesForField(
	field: string,
	boxes: readonly FieldRegion[],
	regions: () => readonly FieldRegion[]
): readonly FieldRegion[] {
	if (boxes.length) return boxes;
	return regions().filter(
		(r) => r.field === field || r.field.startsWith(`${field}.`) || r.field.startsWith(`${field}[`)
	);
}

/**
 * Forward: a PDF-pt rect -> CSS % of the page box, which tracks the displayed size without a zoom
 * or DPR term.
 */
export function rectToPercent(rect: PdfRect, pageSize: PageSize): PercentRect {
	const [x0, y0, x1, y1] = rect;
	const { widthPt, heightPt } = pageSize;
	return {
		left: (x0 / widthPt) * 100,
		top: (1 - y1 / heightPt) * 100,
		width: ((x1 - x0) / widthPt) * 100,
		height: ((y1 - y0) / heightPt) * 100
	};
}

/** The width a finger is given to hit, in PDF points. */
const FINGER_PT = 20;

/**
 * Where a press on the link at `rects[i]` counts. Links stacked as a contents list is share the gap
 * between them, so a press between two lines is the nearer one's. `coarse` widens one narrower than
 * a finger, as far as halfway to its neighbour. `rects` are one page's.
 */
export function hitRect(rects: readonly PdfRect[], i: number, coarse: boolean): PdfRect {
	const [x0, y0, x1, y1] = rects[i]!;
	const height = y1 - y0;
	const want = coarse ? Math.max(0, (FINGER_PT - (x1 - x0)) / 2) : 0;
	const reach = { left: want, right: want, under: 0, over: 0 };
	rects.forEach(([a0, b0, a1, b1], j) => {
		if (j === i) return;
		if (a0 < x1 && a1 > x0) {
			const under = y0 - b1;
			const over = b0 - y1;
			if (under > 0 && under <= height) reach.under = Math.max(reach.under, under / 2);
			if (over > 0 && over <= height) reach.over = Math.max(reach.over, over / 2);
		} else if (b0 < y1 && b1 > y0) {
			if (a1 <= x0) reach.left = Math.min(reach.left, (x0 - a1) / 2);
			else reach.right = Math.min(reach.right, (a0 - x1) / 2);
		}
	});
	return [x0 - reach.left, y0 - reach.under, x1 + reach.right, y1 + reach.over];
}

/** Position `el` absolutely at `pct`. */
export function applyPercentRect(el: HTMLElement, pct: PercentRect): void {
	Object.assign(el.style, {
		position: 'absolute',
		left: `${pct.left}%`,
		top: `${pct.top}%`,
		width: `${pct.width}%`,
		height: `${pct.height}%`
	});
}

/**
 * A CSS-px length on a page element of CSS width `cssW` -> PDF-pt. Width alone, since `paint.ts`
 * locks the aspect ratio.
 */
export function pxToPt(px: number, cssW: number, pageSize: PageSize): number {
	return (px / cssW) * pageSize.widthPt;
}

/**
 * Inverse of {@link rectToPercent}: a click at CSS px `(px, py)` within a page element of CSS size
 * `(cssW, cssH)` -> PDF-pt.
 */
export function clickToPdfPt(
	px: number,
	py: number,
	cssW: number,
	cssH: number,
	pageSize: PageSize
): PdfPoint {
	const { widthPt, heightPt } = pageSize;
	return {
		x: (px / cssW) * widthPt,
		y: heightPt - (py / cssH) * heightPt
	};
}
