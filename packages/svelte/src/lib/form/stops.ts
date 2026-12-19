// The page presentation's model: `session.widgets()` grouped into stops, each with its door and its
// place in reading order. Framework-free, so the rules are testable without a page.
import type { FormWidget } from '@quillmark/wasm';

/** How a stop opens its field's control. */
export type Door = 'toggle' | 'in-place' | 'closed';

/** One placement of a stop: a widget and its index in `widgets()`, which `fit` takes. */
export interface Box {
	readonly index: number;
	readonly widget: FormWidget;
}

/** Every box of one address, taken together. Focus, help and diagnostics belong to the stop. */
export interface Stop {
	/** The `DocPath`, or the vacant plate address, or `widget:<index>` for an unbound box. */
	readonly key: string;
	readonly field?: string;
	readonly door: Door;
	readonly boxes: readonly Box[];
}

/** The door a box opens by: a rule over its kind, never the author's choice. */
export function doorOf(w: FormWidget): Door {
	if (w.field === undefined) return 'closed';
	if (w.kind === 'checkbox' || w.kind === 'radio') return 'toggle';
	if (w.kind === 'signature') return 'closed';
	return 'in-place';
}

/**
 * Stops in reading order: by page, then top to bottom in bands of boxes whose heights overlap,
 * then left to right. A stop's place is its first box's.
 */
export function stopsOf(widgets: readonly FormWidget[]): Stop[] {
	const byKey = new Map<string, Box[]>();
	widgets.forEach((widget, index) => {
		const key = widget.field ?? widget.vacant ?? `widget:${index}`;
		const boxes = byKey.get(key) ?? [];
		boxes.push({ index, widget });
		byKey.set(key, boxes);
	});
	const stops: Stop[] = [...byKey].map(([key, boxes]) => ({
		key,
		field: boxes[0].widget.field,
		door: doorOf(boxes[0].widget),
		boxes: [...boxes].sort((a, b) => compareBoxes(a.widget, b.widget))
	}));
	return stops.sort((a, b) => compareBoxes(a.boxes[0].widget, b.boxes[0].widget));
}

function compareBoxes(a: FormWidget, b: FormWidget): number {
	if (a.page !== b.page) return a.page - b.page;
	const [, ay0, , ay1] = a.rect;
	const [, by0, , by1] = b.rect;
	const overlap = Math.min(ay1, by1) - Math.max(ay0, by0);
	if (overlap > 0.5 * Math.min(ay1 - ay0, by1 - by0)) return a.rect[0] - b.rect[0];
	return by1 - ay1;
}

/** A main-card `DocPath` as the writer's field name; `undefined` for any other address. */
export function mainFieldName(field: string): string | undefined {
	const m = /^main\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(field);
	return m?.[1];
}
