// Fill's rules, as pure functions over `session.widgets()` and the schema: which boxes are one
// stop, the order a reader meets them in, the door each opens by, and how typed text is a value.
import type { QuillFieldSchema, Widget } from '@quillmark/wasm';
import { plainMarks } from '../core/number.js';

/**
 * How a stop takes an answer. A rule over the widget and the schema leaf it binds, never the
 * author's choice:
 *
 * - `toggle`: a click is the whole edit.
 * - `in-place`: the reader types or picks in the box, on the page.
 * - `pop-out`: the value is more than the box can hold as typed text, so it is edited through
 *   the schema's own control.
 * - `closed`: nothing in the document fills it.
 */
export type Door = 'toggle' | 'in-place' | 'pop-out' | 'closed';

/** How an in-place stop's text is its field's value. */
export type Typed = 'text' | 'number' | 'date' | 'lines';

/** Why a closed stop is closed. */
export type Closed = 'signer' | 'signature' | 'vacant';

/** One placement of a stop: a widget, and its index in `widgets()`, which `fit` takes. */
export interface Box {
	readonly index: number;
	readonly widget: Widget;
}

/** Every box of one address, met once in reading order. */
export interface Stop {
	/** The address, or a key no address shares for a box that has none. */
	readonly key: string;
	readonly field?: string;
	readonly door: Door;
	/** Set on an in-place stop that is typed in, unset on one picked from. */
	readonly typed?: Typed;
	/** Set on a closed stop. */
	readonly closed?: Closed;
	readonly boxes: readonly Box[];
}

/** What the document holds at an address, and what the schema declares there. */
export interface Cell {
	readonly schema: QuillFieldSchema;
	readonly value: unknown;
}

const typeOf = (schema: QuillFieldSchema): string => schema.type.replace(/\?$/, '');

const oneLine = (value: unknown): boolean => typeof value === 'string' && !value.includes('\n');

/**
 * The door `widget` opens by, given the cell its address resolves to. A text box is typed in
 * where the typed string is the value exactly: text, a number, a date as the document writes
 * one, or a list of one-line strings. Anything richer (marked-up prose, a list whose items hold
 * more than a line) pops out.
 */
export function doorOf(
	widget: Widget,
	cell: Cell | undefined
): Pick<Stop, 'door' | 'typed' | 'closed'> {
	if (widget.kind === 'signature') return { door: 'closed', closed: 'signature' };
	if (widget.vacant) return { door: 'closed', closed: 'vacant' };
	if (widget.field === undefined) return { door: 'closed', closed: 'signer' };
	if (!cell) return { door: 'pop-out' };
	const type = typeOf(cell.schema);
	switch (widget.kind) {
		case 'checkbox':
			return { door: type === 'boolean' ? 'toggle' : 'pop-out' };
		case 'radio':
			return { door: 'toggle' };
		case 'choice':
			return { door: 'in-place' };
		case 'text':
			if (type === 'text') return { door: 'in-place', typed: 'text' };
			if (type === 'number' || type === 'integer') return { door: 'in-place', typed: 'number' };
			if (type === 'date') return { door: 'in-place', typed: 'date' };
			if (
				type === 'array' &&
				cell.schema.items &&
				typeOf(cell.schema.items) === 'text' &&
				(cell.value == null || (Array.isArray(cell.value) && cell.value.every(oneLine)))
			)
				return { door: 'in-place', typed: 'lines' };
			return { door: 'pop-out' };
	}
}

/** The text an in-place stop opens with. */
export function textOf(typed: Typed, value: unknown): string {
	if (value == null) return '';
	if (typed === 'lines') return Array.isArray(value) ? value.join('\n') : '';
	return String(value);
}

/** What typed text writes: a value, the field cleared, or nothing where it is no value. */
export type Written = { value: unknown } | { clear: true } | { refused: true };

/** A number as a reader writes one: no hex, no exponent. */
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/** The value `text` is, as the inverse of {@link textOf}. Empty text clears the field. */
export function valueOf(typed: Typed, text: string): Written {
	if (typed === 'number') {
		if (text.trim() === '') return { clear: true };
		const plain = plainMarks(text.trim());
		return NUMBER.test(plain) ? { value: Number(plain) } : { refused: true };
	}
	if (typed === 'date') return text.trim() === '' ? { clear: true } : { value: text.trim() };
	if (text === '') return { clear: true };
	return { value: typed === 'lines' ? text.split('\n') : text };
}

function keyOf(widget: Widget, index: number): string {
	if (widget.field !== undefined) return widget.field;
	const v = widget.vacant;
	return v ? `vacant:${v.card}[${v.ordinal}].${v.field}` : `widget:${index}`;
}

const top = (w: Widget): number => w.rect[3];
const left = (w: Widget): number => w.rect[0];

/**
 * `boxes` in reading order: by page, then in rows from the top, each row left to right. A box
 * joins the row above it when its middle lies within that row's first box, so boxes of unequal
 * height on one line read across rather than by their top edges.
 */
export function readingOrder(boxes: readonly Box[]): Box[] {
	const down = [...boxes].sort(
		(a, b) => a.widget.page - b.widget.page || top(b.widget) - top(a.widget) || a.index - b.index
	);
	const rows: Box[][] = [];
	for (const box of down) {
		const row = rows.at(-1);
		const lead = row?.[0].widget;
		const [, y0, , y1] = box.widget.rect;
		const middle = (y0 + y1) / 2;
		if (
			row &&
			lead &&
			lead.page === box.widget.page &&
			middle > lead.rect[1] &&
			middle < lead.rect[3]
		)
			row.push(box);
		else rows.push([box]);
	}
	return rows.flatMap((row) =>
		row.sort((a, b) => left(a.widget) - left(b.widget) || a.index - b.index)
	);
}

/**
 * The stops of `widgets`, in reading order: every box of one address is one stop, met where its
 * first box stands. A field's radio buttons are one stop, since together they are one answer.
 */
export function stopsOf(
	widgets: readonly Widget[],
	cellAt: (field: string) => Cell | undefined
): Stop[] {
	const stops = new Map<string, Stop & { boxes: Box[] }>();
	for (const box of readingOrder(widgets.map((widget, index) => ({ widget, index })))) {
		const { widget, index } = box;
		const key = keyOf(widget, index);
		const stop = stops.get(key);
		if (stop) stop.boxes.push(box);
		else
			stops.set(key, {
				key,
				field: widget.field,
				...doorOf(widget, widget.field === undefined ? undefined : cellAt(widget.field)),
				boxes: [box]
			});
	}
	return [...stops.values()];
}

/** What a re-read must match for the laid stops to stand: a difference means laying again. */
export function shapeOf(stops: readonly Stop[]): string {
	return stops
		.map(
			(s) =>
				`${s.key}|${s.door}|${s.typed ?? ''}|${s.boxes
					.map((b) => `${b.index}@${b.widget.page}:${b.widget.rect.join(',')}`)
					.join(';')}`
		)
		.join('\n');
}

const words = (s: string): string =>
	s
		.normalize('NFKC')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();

/**
 * Whether a box's description says more than its name does: one that is the name again, or a
 * run of the name's own words, is the caption the form already prints by the box.
 */
export function adds(description: string, name: string): boolean {
	const said = words(description);
	return said !== '' && !` ${words(name)} `.includes(` ${said} `);
}
