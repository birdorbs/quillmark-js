import { describe, it, expect } from 'vitest';
import type { QuillFieldSchema, Widget } from '@quillmark/wasm';
import { doorOf, readingOrder, textOf, valueOf, type Cell } from '$lib/fill/model';

const at = (x: number, top: number, w = 100, h = 20, page = 0): Pick<Widget, 'page' | 'rect'> => ({
	page,
	rect: [x, top - h, x + w, top]
});
const text = (field: string | undefined, place = at(0, 700)): Widget => ({
	field,
	...place,
	kind: 'text',
	multiline: false,
	face: 'helvetica'
});
const cell = (schema: QuillFieldSchema, value?: unknown): Cell => ({ schema, value });

describe('the door a box opens by', () => {
	it('types in place where the typed string is the value', () => {
		expect(doorOf(text('document.a'), cell({ type: 'text' }))).toEqual({
			door: 'in-place',
			typed: 'text'
		});
		expect(doorOf(text('document.a'), cell({ type: 'integer?' }))).toEqual({
			door: 'in-place',
			typed: 'number'
		});
		expect(doorOf(text('document.a'), cell({ type: 'date' }))).toEqual({
			door: 'in-place',
			typed: 'date'
		});
		expect(
			doorOf(text('document.a'), cell({ type: 'array', items: { type: 'text' } }, ['one', 'two']))
		).toEqual({ door: 'in-place', typed: 'lines' });
	});

	it('pops out where the box holds less than the value', () => {
		for (const schema of [
			{ type: 'richtext' },
			{ type: 'datetime' },
			{ type: 'array', items: { type: 'number' } }
		] as QuillFieldSchema[])
			expect(doorOf(text('document.a'), cell(schema)).door).toBe('pop-out');
		const broken = cell({ type: 'array', items: { type: 'text' } }, ['two\nlines']);
		expect(doorOf(text('document.a'), broken).door).toBe('pop-out');
	});

	it('toggles a checkbox over a boolean, and every radio button', () => {
		const box: Widget = { field: 'document.a', ...at(0, 700), kind: 'checkbox', checked: false };
		expect(doorOf(box, cell({ type: 'boolean' })).door).toBe('toggle');
		expect(doorOf(box, cell({ type: 'object' })).door).toBe('pop-out');
		const radio: Widget = { ...box, kind: 'radio', option: 'x' };
		expect(doorOf(radio, cell({ type: 'enum', values: ['x'] })).door).toBe('toggle');
	});

	it('is closed where the document holds nothing to fill it, and says why', () => {
		expect(doorOf(text(undefined), undefined)).toEqual({ door: 'closed', closed: 'signer' });
		const vacant = { ...text(undefined), vacant: { card: 'row', ordinal: 0, field: 'name' } };
		expect(doorOf(vacant, undefined)).toEqual({ door: 'closed', closed: 'vacant' });
		const signature: Widget = { field: 'document.a', ...at(0, 700), kind: 'signature' };
		expect(doorOf(signature, cell({ type: 'text' }))).toEqual({
			door: 'closed',
			closed: 'signature'
		});
	});
});

describe('typed text and the value it is', () => {
	it('round-trips each kind', () => {
		for (const [typed, value] of [
			['text', 'a b'],
			['number', 1.5],
			['lines', ['one', '', 'three']]
		] as const)
			expect(valueOf(typed, textOf(typed, value))).toEqual({ value });
	});

	it('clears on empty text, and refuses text that is no number', () => {
		expect(valueOf('text', '')).toEqual({ clear: true });
		expect(valueOf('number', '  ')).toEqual({ clear: true });
		for (const text of ['twelve', '0x10', '1e3', '1.2.3', '1,500'])
			expect(valueOf('number', text)).toEqual({ refused: true });
		expect(valueOf('number', '1,5')).toEqual({ value: 1.5 });
		expect(valueOf('number', '1,250.50')).toEqual({ value: 1250.5 });
		expect(valueOf('number', ' -1.50 ')).toEqual({ value: -1.5 });
	});
});

describe('reading order', () => {
	const order = (widgets: Widget[]): (string | undefined)[] =>
		readingOrder(widgets.map((widget, index) => ({ widget, index }))).map((b) => b.widget.field);

	it('reads a row across, whatever the heights of its boxes, then the next row', () => {
		expect(
			order([
				text('below', at(0, 600)),
				text('right', at(300, 700, 100, 14)),
				text('left', at(0, 702, 100, 30)),
				text('next page', at(0, 780, 100, 20, 1))
			])
		).toEqual(['left', 'right', 'below', 'next page']);
	});
});
