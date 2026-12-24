// @vitest-environment jsdom
// The table (`ui.layout: table`) and the cap (`max:`), both on the reference quill's
// `contributors`. The table is the record list's row machine in another presentation:
// the same ids, splices and landing over rows that are always open, each cell the
// property's ordinary control under a header and the remove alone at the row's end.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import type { Document, Quill } from '@quillmark/wasm';
import { quill, example, quillFromYaml } from '../helpers/fixtures.js';
import {
	field,
	mountEditor,
	paste,
	press,
	settle,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const rows = (q: Quill, doc: Document) =>
	q.reader(doc).get('contributors') as Array<Record<string, unknown>>;
const table = (target: HTMLElement) => field(target, 'Contributors');
const headers = (t: HTMLElement) =>
	[...t.querySelectorAll<HTMLElement>('.qm-array-table-head .qm-field-label')].map(
		(l) => l.textContent?.replace(/\s+/g, ' ').trim() ?? ''
	);
// The cell's name is the row's and the column's composed.
const nameCell = (t: HTMLElement, k: number) =>
	t.querySelector<HTMLElement>(`.ProseMirror[aria-label="Contributors ${k + 1} Name"]`)!;
const nameText = (t: HTMLElement, k: number) => nameCell(t, k).textContent;
const count = (t: HTMLElement) => t.querySelector('.qm-array-count')?.textContent;
const addChip = (t: HTMLElement) => t.querySelector<HTMLButtonElement>('.qm-add-el')!;

describe('an array<object> declaring ui.layout: table', () => {
	it('draws a header of column labels and a row of ordinary controls per element', () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);

		expect(t.querySelector('.qm-array-table')).not.toBeNull();
		expect(t.querySelector('.qm-element-summary')).toBeNull();
		expect(headers(t)).toEqual(['Name', 'Role', 'Since', 'Lead']);
		expect(t.querySelectorAll('.qm-array-table-row')).toHaveLength(2);

		// Each cell is the property's own control, named by the row and the column.
		expect(nameText(t, 0)).toBe('Dwight Space');
		expect(nameText(t, 1)).toBe('Jim Helvetica');
		const row = t.querySelector<HTMLElement>('.qm-array-table-row')!;
		expect(row.querySelector('.qm-select')?.getAttribute('aria-label')).toBe('Contributors 1 Role');
		expect(row.querySelector('[role="switch"]')).not.toBeNull();
		expect(row.querySelector('[data-date-field-segment]')).not.toBeNull();
		// No label inside a cell: the header names the column.
		expect(row.querySelectorAll('.qm-field-label')).toHaveLength(0);
	});

	it('gives up the track floor on the column a switch stands in', () => {
		const q = quill();
		const mounted = mountEditor(q, example());
		const t = table(mounted.target);

		// `lead` is the boolean, and the floor is the header's to carry: a mark is one
		// width at every width, so its column rests at its own name and the rest of the
		// table keeps the width a control that fills its track needs.
		expect(
			[...t.querySelectorAll('.qm-array-table-col')].map((c) => c.classList.contains('mark'))
		).toEqual([false, false, false, true]);
	});

	it('widens the floor of the columns a prose cell wraps in', () => {
		const q = quillFromYaml(`quill:
  name: prose_table
  version: 1.0.0
  backend: typst
  description: A table with a prose column.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      crew:
        type: array
        items:
          type: object
          properties:
            who:
              type: text
            note:
              type: richtext
            lead:
              type: boolean
        ui:
          layout: table
`);
		const t = field(mountEditor(q, q.seedDocument()).target, 'Crew');

		// A `text` cell is a prose leaf as a `richtext` one is, so both columns wrap.
		expect(
			[...t.querySelectorAll('.qm-array-table-col')].map((c) =>
				['mark', 'prose'].filter((k) => c.classList.contains(k))
			)
		).toEqual([['prose'], ['prose'], ['mark']]);
	});

	it('commits a cell into its row, the array committing whole', () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);

		typeLeaf(nameCell(t, 1), 'Jim B. Helvetica');
		expect(rows(q, doc)[1]).toEqual({ name: 'Jim B. Helvetica', role: 'reviewer' });
		expect(rows(q, doc)[0].name).toBe('Dwight Space');
		expect(mounted.changes.at(-1)?.path).toBe('main.contributors');
	});

	it('inserts a row below on Enter, keeping the column, and removes an empty row on Backspace', async () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);

		press(nameCell(t, 0), 'Enter');
		await settle();
		expect(rows(q, doc)).toHaveLength(3);
		expect(rows(q, doc)[1]).toEqual({});
		expect(t.querySelectorAll('.qm-array-table-row')).toHaveLength(3);
		// Enter keeps its column: the new row's name cell takes the caret.
		expect(document.activeElement).toBe(nameCell(t, 1));

		// Empty in every cell and empty under the caret: a deliberate press removes it.
		press(nameCell(t, 1), 'Backspace');
		await settle();
		expect(rows(q, doc)).toHaveLength(2);
		expect(rows(q, doc)[1].name).toBe('Jim Helvetica');
	});

	it('removes a row cleared under the caret', async () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);

		press(nameCell(t, 0), 'Enter');
		await settle();
		typeLeaf(nameCell(t, 1), 'Adele');
		expect(rows(q, doc)[1]).toEqual({ name: 'Adele' });

		// Cleared: the cell commits the empty answer as it lands, which is a blank cell,
		// and the row is empty before the Backspace reads it.
		const cell = nameCell(t, 1);
		typeLeaf(cell, '');
		expect(rows(q, doc)[1]).toEqual({ name: '' });

		press(cell, 'Backspace');
		await settle();
		expect(rows(q, doc)).toHaveLength(2);
		expect(rows(q, doc).map((r) => r.name)).toEqual(['Dwight Space', 'Jim Helvetica']);
	});

	it('keeps a row whose other cells are filled, however empty the caret is', async () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);

		// Row 1 carries `role: reviewer`, so an empty name cell is not an empty row.
		typeLeaf(nameCell(t, 1), '');
		press(nameCell(t, 1), 'Backspace');
		await settle();
		expect(rows(q, doc)).toHaveLength(2);
	});

	it('carries the remove alone, and reorders by key from a cell', async () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);
		const first = t.querySelector<HTMLElement>('.qm-array-table-row')!;
		expect(
			[...first.querySelectorAll('.qm-row-btn')].map((b) => b.getAttribute('data-qm-tip'))
		).toEqual(['Remove']);
		// Named with the row it acts on; the action alone is the tooltip.
		expect(first.querySelector('.qm-row-btn')?.getAttribute('aria-label')).toBe(
			'Remove Contributors 1'
		);

		// Alt+↑/↓ from a cell moves the row, the caret riding with it.
		const cell = nameCell(t, 0);
		cell.focus();
		press(cell, 'ArrowDown', { altKey: true, cancelable: true });
		await settle();
		expect(rows(q, doc).map((r) => r.name)).toEqual(['Jim Helvetica', 'Dwight Space']);
		expect(document.activeElement).toBe(nameCell(t, 1));
		press(nameCell(t, 1), 'ArrowUp', { altKey: true, cancelable: true });
		await settle();
		expect(rows(q, doc).map((r) => r.name)).toEqual(['Dwight Space', 'Jim Helvetica']);

		t.querySelector<HTMLElement>('.qm-array-table-row')!
			.querySelector<HTMLButtonElement>('.qm-row-btn.qm-remove')!
			.click();
		flushSync();
		expect(rows(q, doc).map((r) => r.name)).toEqual(['Jim Helvetica']);
		expect(nameText(t, 0)).toBe('Jim Helvetica');
		// A pressed remove lands on the row above's: the button is pinned, so the clip
		// stays where the pointer left it.
		await settle();
		expect(document.activeElement).toBe(t.querySelector('.qm-array-table-row > .qm-remove'));
	});

	it('walks a column on a plain ↑/↓, and stops at its ends', async () => {
		const q = quill();
		const doc = example();
		const t = table(mountEditor(q, doc).target);

		const cell = nameCell(t, 0);
		cell.focus();
		press(cell, 'ArrowUp', { cancelable: true });
		await settle();
		expect(document.activeElement).toBe(cell);

		press(cell, 'ArrowDown', { cancelable: true });
		await settle();
		expect(document.activeElement).toBe(nameCell(t, 1));
		// A switch takes neither key, so its column walks too.
		const leads = [...t.querySelectorAll<HTMLElement>('[role="switch"]')];
		leads[1].focus();
		press(leads[1], 'ArrowUp', { cancelable: true });
		await settle();
		expect(document.activeElement).toBe(leads[0]);
		// Nothing moved but the focus.
		expect(rows(q, doc).map((r) => r.name)).toEqual(['Dwight Space', 'Jim Helvetica']);
	});

	it('lands a paste of spreadsheet cells across the columns and down the rows, to the cap', async () => {
		const q = quill();
		const doc = example();
		const t = table(mountEditor(q, doc).target);
		const before = rows(q, doc)[0];

		paste(
			nameCell(t, 1),
			'Kerning Malone\teditor\t2026-01-05\tTRUE\nMark Downscott\tnobody\tsoon\n' +
				'Past the cap\tauthor\n'
		);
		await settle();
		const after = rows(q, doc);
		expect(after).toHaveLength(q.schema.main.fields.contributors.max!);
		expect(after[0]).toEqual(before);
		expect(after[1]).toMatchObject({ role: 'editor', since: '2026-01-05', lead: true });
		expect(nameText(t, 1)).toBe('Kerning Malone');
		// A cell whose text its type does not hold is left as it stood: here, unset.
		expect(nameText(t, 2)).toBe('Mark Downscott');
		expect(after[2]).not.toHaveProperty('role');
		expect(after[2]).not.toHaveProperty('since');
		expect(document.activeElement).toBe(nameCell(t, 1));
	});

	it('leaves a paste of one cell to the cell', async () => {
		const q = quill();
		const doc = example();
		const t = table(mountEditor(q, doc).target);

		typeLeaf(nameCell(t, 1), 'Jim Neue Helvetica');
		expect(rows(q, doc)).toHaveLength(2);
		expect(nameText(t, 1)).toBe('Jim Neue Helvetica');
	});

	it('marks the cell a diagnostic names, which keeps its box at rest', () => {
		const q = quill();
		const t = table(
			mountEditor(q, example(), {
				diagnostics: [
					{ severity: 'error', path: 'main.contributors[1].role', message: 'Not a role.' }
				]
			}).target
		);
		const stated = [...t.querySelectorAll<HTMLElement>('.qm-object-prop.stated')];
		expect(stated.map((c) => c.dataset.qmProp)).toEqual(['role']);
		expect(stated[0].closest<HTMLElement>('.qm-array-table-row')?.dataset.qmIndex).toBe('1');
	});

	it('lands a field landing on the first cell, and a row address on that row', async () => {
		const q = quill();
		const mounted = mountEditor(q, example());
		const t = table(mounted.target);

		await mounted.editor.focusField('main.contributors');
		await settle();
		expect(document.activeElement).toBe(nameCell(t, 0));

		// A scalar cell's address, which the compile never mints but the ladder reads:
		// the schema declares it, so the landing is that cell's control.
		await mounted.editor.setCaret({ field: 'main.contributors[1].role' });
		await settle();
		expect(document.activeElement?.getAttribute('aria-label')).toBe('Contributors 2 Role');
		expect(mounted.errors).toHaveLength(0);
	});
});

describe('an array declaring max:', () => {
	it('draws the count, disables the add chip at the cap, and re-enables on remove', async () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);
		expect(count(t)).toBe(S.arrayCount(2, 3));
		expect(addChip(t).disabled).toBe(false);
		// The chip is described by the count, so focusing it says how many are left.
		const described = addChip(t).getAttribute('aria-describedby');
		expect(document.getElementById(described ?? '')?.textContent).toBe(S.arrayCount(2, 3));

		addChip(t).click();
		flushSync();
		expect(rows(q, doc)).toHaveLength(3);
		expect(count(t)).toBe(S.arrayCount(3, 3));
		expect(addChip(t).disabled).toBe(true);

		// No editor gesture commits a fourth: Enter on the last row inserts nothing.
		press(nameCell(t, 2), 'Enter');
		await settle();
		expect(rows(q, doc)).toHaveLength(3);

		[...t.querySelectorAll<HTMLButtonElement>('.qm-row-btn.qm-remove')].at(-1)!.click();
		flushSync();
		expect(rows(q, doc)).toHaveLength(2);
		expect(count(t)).toBe(S.arrayCount(2, 3));
		expect(addChip(t).disabled).toBe(false);
	});
});
