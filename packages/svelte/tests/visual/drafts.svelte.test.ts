// @vitest-environment jsdom
// A container commits whole, so a cell the writer refuses refuses its neighbours' edits with it.
// They stay on the field's draft: every cell's edit stands on the ones before it, and the commit
// that mends the field stores them all.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { literal, quillFromYaml } from '../helpers/fixtures.js';
import {
	field,
	leafText,
	mountEditor,
	openRow,
	press,
	settle,
	type,
	typeLeaf,
	unmountAll,
	type Mounted
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const Q = quillFromYaml(`quill:
  name: drafts
  version: 0.1.0
  backend: typst
  description: Fixture.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      box:
        type: object
        properties:
          title: { type: text }
          count: { type: integer }
      rows:
        type: array
        items:
          type: object
          properties:
            title: { type: text }
            count: { type: integer }
      sums:
        type: array
        ui: { layout: table }
        items:
          type: object
          properties:
            count: { type: integer }
      lines:
        type: array
        ui: { layout: table }
        items:
          type: object
          properties:
            item: { type: text }
            count: { type: integer }
      plain:
        type: array
        items: { type: integer }
  tally:
    fields:
      box:
        type: object
        properties:
          title: { type: text }
          count: { type: integer }
  label:
    fields:
      box:
        type: object
        properties:
          title: { type: text }
          count: { type: text }
`);

const open = (fields: string): Mounted & { doc: Document } => {
	const doc = Q.parse(`~~~\n$quill: drafts@0.1.0\n${fields}\n~~~\n`);
	return { ...mountEditor(Q, doc), doc };
};

/** What the document holds of `name`, a text cell as its text. */
const stored = (doc: Document, name: string): unknown => literal(doc.getStored(name));

const cell = (scope: HTMLElement, name: string, at = 0): HTMLElement =>
	scope.querySelectorAll<HTMLElement>(`[data-qm-prop="${name}"]`)[at]!;
const count = (scope: HTMLElement, at = 0): HTMLInputElement =>
	cell(scope, 'count', at).querySelector('input')!;

describe('a container holding a value its writer refuses', () => {
	it('keeps each neighbour’s edit, and the mended cell stores them all', async () => {
		const { target, doc } = open('box: { title: a, count: twelve }');
		const box = field(target, 'Box');
		typeLeaf(cell(box, 'title'), 'b');
		await settle();
		expect(stored(doc, 'box')).toEqual({ title: 'a', count: 'twelve' });
		expect(leafText(cell(box, 'title'))).toBe('b');
		expect(cell(box, 'count').querySelector('.qm-diag-list')).not.toBeNull();
		type(count(box), '12');
		await settle();
		expect(stored(doc, 'box')).toEqual({ title: 'b', count: 12 });
		expect(target.querySelector('.qm-diag-list')).toBeNull();
	});

	it('lets a neighbour save past an entry it refused, once Escape takes that back', async () => {
		const { target, doc } = open('box: { title: a, count: 3 }');
		const box = field(target, 'Box');
		type(count(box), '1 000');
		typeLeaf(cell(box, 'title'), 'b');
		await settle();
		expect(count(box).value).toBe('1 000');
		press(count(box), 'Escape');
		await settle();
		expect(count(box).value).toBe('3');
		expect(stored(doc, 'box')).toEqual({ title: 'b', count: 3 });
	});

	it('clears a mended cell while it is typed in, and stores it as the cell is left', async () => {
		const { target, doc, editor } = open(
			'rows: [{ title: a, count: 1 }, { title: b, count: 2 }]\nsums: [{ count: 1 }, { count: 2 }]\nplain: [1, 2]'
		);
		const boxes = {
			rows: () => count(field(target, 'Rows')),
			sums: () => count(field(target, 'Sums'), 1),
			plain: () => field(target, 'Plain').querySelectorAll('input')[1]!
		};
		openRow(field(target, 'Rows'), 1);
		for (const [name, box] of Object.entries(boxes)) {
			const before = doc.toMarkdown();
			const typing = (text: string) => {
				box().focus();
				box().value = text;
				box().dispatchEvent(new Event('input', { bubbles: true }));
				flushSync();
			};
			type(box(), '7x');
			await settle();
			expect(target.querySelectorAll('.qm-diag-line')).toHaveLength(1);
			typing('7');
			await settle();
			expect(target.querySelector('.qm-diag-line')).toBeNull();
			expect(box().value).toBe('7');
			expect(doc.toMarkdown()).toBe(before);

			editor.undo();
			await settle();
			expect(box().value).toBe('2');
			expect(target.querySelector('.qm-diag-line')).toBeNull();
			expect(doc.toMarkdown()).toBe(before);

			type(box(), '7x');
			typing('75');
			box().blur();
			await settle();
			expect(target.querySelector('.qm-diag-line')).toBeNull();
			expect(JSON.stringify(stored(doc, name))).toContain('75');
			editor.undo();
			await settle();
			expect(doc.toMarkdown()).toBe(before);
		}
	});

	it('marks each cell at fault and no other, by its label once its row is shut', async () => {
		const { target } = open('rows: [{ title: a, count: 1 }, { title: b, count: 2 }]');
		const rows = field(target, 'Rows');
		openRow(rows, 0);
		openRow(rows, 1);
		type(count(rows, 0), 'x');
		type(count(rows, 1), '1 500');
		await settle();
		const { diagTypeMismatch, diagNumberExtra, diagInside } = DEFAULT_VISUAL_STRINGS;
		const said = () => [...rows.querySelectorAll('.qm-diag-line')].map((l) => l.textContent);
		expect(said()).toEqual([diagTypeMismatch('integer'), diagNumberExtra('1500', ' ')]);
		expect(count(rows, 0).getAttribute('aria-invalid')).toBe('true');
		expect(cell(rows, 'title', 0).querySelector('[aria-invalid]')).toBeNull();
		rows.querySelector<HTMLElement>('.qm-element-summary')!.click();
		await settle();
		expect(said()[0]).toBe(diagInside('Count', diagTypeMismatch('integer')));
	});

	it('advises leaving a comma out only where it separates thousands', () => {
		const { diagTypeMismatch, diagNumberComma } = DEFAULT_VISUAL_STRINGS;
		const said = (value: string) => {
			const { target } = open(`box: { count: "${value}" }`);
			return field(target, 'Box').querySelector('.qm-diag-line')?.textContent;
		};
		expect(said('1,500')).toBe(diagNumberComma('1500'));
		expect(said('1,5')).toBe(diagTypeMismatch('integer'));
		expect(said('1,500.5')).toBe(diagTypeMismatch('integer'));
	});

	it('reads a comma that groups thousands in a cell of a row and of a table', async () => {
		const { target, doc } = open('rows: [{ title: a, count: 1 }]\nsums: [{ count: 1 }]');
		openRow(field(target, 'Rows'), 0);
		type(count(field(target, 'Rows')), '1,200');
		type(count(field(target, 'Sums')), '$12,345');
		await settle();
		expect(stored(doc, 'rows')).toEqual([{ title: 'a', count: 1200 }]);
		expect(stored(doc, 'sums')).toEqual([{ count: 12345 }]);
		expect(target.querySelector('.qm-diag-list')).toBeNull();
	});

	it('goes down a table’s number column on Enter, and stays on a refused entry', async () => {
		const { target, doc } = open('sums: [{ count: 1 }, { count: 2 }]');
		const sums = field(target, 'Sums');
		type(count(sums), 'x');
		count(sums).focus();
		press(count(sums), 'Enter');
		await settle();
		expect(document.activeElement).toBe(count(sums));
		for (const [at, text] of ['7', '8'].entries()) {
			count(sums, at).value = text;
			count(sums, at).dispatchEvent(new Event('input', { bubbles: true }));
			press(count(sums, at), 'Enter');
			await settle();
			expect(document.activeElement).toBe(count(sums, at + 1));
		}
		expect(sums.querySelectorAll('.qm-array-table-row')).toHaveLength(3);
		expect(stored(doc, 'sums')).toEqual([{ count: 7 }, { count: 8 }]);
	});

	it('starts a row that Enter adds in its first cell', async () => {
		const { target } = open('lines: [{ item: a, count: 1 }]');
		const lines = field(target, 'Lines');
		press(count(lines), 'Enter');
		await settle();
		const added = lines.querySelectorAll('.qm-array-table-row')[1];
		expect(added.contains(document.activeElement)).toBe(true);
		expect(document.activeElement).not.toBe(count(lines, 1));
	});

	it('says what is wrong with a table’s cell under its row, by its column', async () => {
		const { target } = open('sums: [{ count: 1 }, { count: 2 }]');
		const sums = field(target, 'Sums');
		type(count(sums, 1), 'x');
		await settle();
		const line = sums.querySelector('.qm-diag-line')!;
		const { diagInside, diagTypeMismatch } = DEFAULT_VISUAL_STRINGS;
		expect(line.textContent).toBe(diagInside('Count', diagTypeMismatch('integer')));
		expect(line.closest('[data-qm-prop]')).toBeNull();
		expect(line.closest('.qm-array-table-row')).toBe(count(sums, 1).closest('.qm-array-table-row'));
		expect(count(sums, 0).hasAttribute('aria-invalid')).toBe(false);
		expect(document.getElementById(count(sums, 1).getAttribute('aria-errormessage')!)).toBe(
			line.parentElement
		);
	});

	it('takes back an entry a cell refused once the focus is in another', async () => {
		const { target, editor } = open('sums: [{ count: 1 }, { count: 2 }]');
		const sums = field(target, 'Sums');
		count(sums, 1).dispatchEvent(
			new InputEvent('beforeinput', { bubbles: true, inputType: 'insertText' })
		);
		type(count(sums, 1), 'x');
		count(sums, 0).focus();
		editor.undo();
		await settle();
		expect(count(sums, 1).value).toBe('2');
		expect(sums.querySelector('.qm-diag-line')).toBeNull();
	});

	it('takes the focus to the cell at fault, and to the first once none is', async () => {
		const { target, editor } = open('rows: [{ title: a, count: 1 }, { title: b, count: 2 }]');
		const rows = field(target, 'Rows');
		openRow(rows, 1);
		type(count(rows, 0), 'x');
		await settle();
		await editor.focusField('document.rows');
		await settle();
		expect(document.activeElement).toBe(count(rows, 0));
		type(count(rows, 0), '5');
		await settle();
		await editor.focusField('document.rows');
		await settle();
		expect(document.activeElement).not.toBe(count(rows, 0));
	});

	it('gives way to a value another writer stores', async () => {
		const { target, doc, editor } = open('box: { title: a, count: twelve }');
		const box = field(target, 'Box');
		typeLeaf(cell(box, 'title'), 'b');
		Q.writer(doc).set('box', { title: 'theirs', count: 4 });
		editor.applyExternal('document.box');
		await settle();
		expect(leafText(cell(box, 'title'))).toBe('theirs');
		expect(box.querySelector('.qm-diag-list')).toBeNull();
		type(count(box), '5');
		expect(stored(doc, 'box')).toEqual({ title: 'theirs', count: 5 });
	});
});
