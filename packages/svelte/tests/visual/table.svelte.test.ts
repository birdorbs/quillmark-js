// @vitest-environment jsdom
// The table (`ui.layout: table`) and the cap (`max:`).
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import type { Document, Quill } from '@quillmark/wasm';
import { cut, example } from '../helpers/fixtures.js';
import {
	field,
	mountEditor,
	paste,
	press,
	settle,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['contributors']);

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

const tableRows = (t: HTMLElement) => [...t.querySelectorAll<HTMLElement>('.qm-array-table-row')];
const handle = (t: HTMLElement) => t.querySelector<HTMLButtonElement>('.qm-table-handle');
/** Row `k`'s menu, opened from the handle the pointer over the row brings up. */
function menu(t: HTMLElement, k: number): HTMLElement[] {
	tableRows(t)[k].dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
	flushSync();
	handle(t)!.click();
	flushSync();
	return [...document.querySelectorAll<HTMLElement>('.qm-line-menu-item')];
}
const pick = (t: HTMLElement, k: number, label: string) =>
	menu(t, k)
		.find((el) => el.textContent === label)!
		.click();
const removeRow = (t: HTMLElement, k: number) => pick(t, k, S.tableDeleteLine);

describe('an array<object> declaring ui.layout: table', () => {
	it('draws a header of column labels and a row of ordinary controls per element', () => {
		const doc = example(q);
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

	it('goes down the column on Enter and adds a row from the last, which Backspace takes back while empty', async () => {
		const doc = example(q);
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);

		const drawn = () => t.querySelectorAll('.qm-array-table-row').length;
		const was = doc.toMarkdown();

		press(nameCell(t, 0), 'Enter');
		await settle();
		expect(drawn()).toBe(2);
		expect(document.activeElement).toBe(nameCell(t, 1));
		press(nameCell(t, 1), 'Enter');
		await settle();
		expect(drawn()).toBe(3);
		expect(document.activeElement).toBe(nameCell(t, 2));

		press(nameCell(t, 2), 'Backspace');
		await settle();
		expect(drawn()).toBe(2);
		expect(document.activeElement).toBe(nameCell(t, 1));
		expect(doc.toMarkdown()).toBe(was);
	});

	/** Three named rows, one more than the example. */
	async function three(extra = {}) {
		const doc = example(q);
		const mounted = mountEditor(q, doc, extra);
		const t = table(mounted.target);
		press(nameCell(t, 1), 'Enter');
		await settle();
		typeLeaf(nameCell(t, 2), 'Kelly Kerning');
		return { ...mounted, doc, t };
	}
	const undoKey = async (redo = false) => {
		press(document.activeElement as HTMLElement, 'z', {
			ctrlKey: true,
			shiftKey: redo,
			cancelable: true
		});
		await settle();
	};

	it('lands a removal on the row that took its place, and a redo of it there too', async () => {
		const { t, doc } = await three();
		removeRow(t, 1);
		await settle();
		expect(nameText(t, 1)).toBe('Kelly Kerning');
		expect(document.activeElement).toBe(tableRows(t)[1]);

		await undoKey();
		expect(document.activeElement).toBe(nameCell(t, 1));
		// The caret's own moves leave the step's landing as it was.
		nameCell(t, 0).focus();
		await undoKey(true);
		expect(rows(q, doc)).toHaveLength(2);
		expect(document.activeElement).toBe(tableRows(t)[1]);

		removeRow(t, 1);
		await settle();
		expect(document.activeElement).toBe(tableRows(t)[0]);
		removeRow(t, 0);
		await settle();
		expect(rows(q, doc)).toEqual([]);
		expect(document.activeElement).toBe(nameCell(t, 0));
	});

	it('keeps an added row once the focus leaves, unwritten until a cell of it is changed', async () => {
		const doc = example(q);
		const t = table(mountEditor(q, doc).target);
		const drawn = () => t.querySelectorAll('.qm-array-table-row').length;
		const left = () => new Promise((done) => setTimeout(done));
		const was = doc.toMarkdown();

		addChip(t).click();
		await settle();
		expect(document.activeElement).toBe(nameCell(t, 2));
		(document.activeElement as HTMLElement).blur();
		await left();
		await settle();
		expect(drawn()).toBe(3);
		expect(doc.toMarkdown()).toBe(was);

		const leaf = nameCell(t, 2);
		addChip(t).click();
		await settle();
		expect(drawn()).toBe(3);
		expect(document.activeElement).toBe(leaf);

		removeRow(t, 2);
		await settle();
		expect(drawn()).toBe(2);
		expect(doc.toMarkdown()).toBe(was);
		expect(document.activeElement).toBe(addChip(t));
	});

	it('writes an added row once a cell of it is changed, keeping its leaf', async () => {
		const doc = example(q);
		const t = table(mountEditor(q, doc).target);
		press(nameCell(t, 1), 'Enter');
		await settle();
		const leaf = nameCell(t, 2);
		typeLeaf(leaf, 'Kelly Kerning');
		expect(rows(q, doc)).toHaveLength(3);
		expect(nameCell(t, 2)).toBe(leaf);
	});

	it('goes back up the list on Backspace in an empty row, and on its redo', async () => {
		const doc = example(q);
		const [first, last] = rows(q, doc);
		doc.unchecked.storeField({ field: 'contributors' }, [first, {}, last]);
		const t = table(mountEditor(q, doc).target);
		nameCell(t, 1).focus();
		press(nameCell(t, 1), 'Backspace');
		await settle();
		expect(document.activeElement).toBe(nameCell(t, 0));
		await undoKey();
		expect(document.activeElement).toBe(nameCell(t, 1));
		await undoKey(true);
		expect(document.activeElement).toBe(nameCell(t, 0));
	});

	it('takes a row out from a cell by ⌘/Ctrl+Backspace, once the cell has no text before the caret', async () => {
		const { t, doc, editor } = await three();
		const chord = { ctrlKey: true, cancelable: true };
		await editor.setCaret({ field: 'document.contributors[1].name', pos: 3 });
		await settle();
		press(nameCell(t, 1), 'Backspace', chord);
		await settle();
		expect(rows(q, doc)).toHaveLength(3);

		await editor.setCaret({ field: 'document.contributors[1].name', pos: 0 });
		await settle();
		press(nameCell(t, 1), 'Backspace', chord);
		await settle();
		expect(rows(q, doc)).toHaveLength(2);
		expect(nameText(t, 1)).toBe('Kelly Kerning');
		expect(document.activeElement).toBe(nameCell(t, 1));
	});

	it('names a row the focus landed in unmarked after a press, and marked after a key', async () => {
		const { t, active } = await three();
		tableRows(t)[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		removeRow(t, 0);
		await settle();
		expect(document.activeElement).toBe(tableRows(t)[0]);
		expect(active.at(-1)).toMatchObject({ field: 'document.contributors[0]', unmarked: true });

		// A key on the row is the keyboard's: the row it moves is marked where it goes.
		press(tableRows(t)[0], 'ArrowDown', { altKey: true });
		await settle();
		expect(active.at(-1)?.field).toBe('document.contributors[1]');
		expect(active.at(-1)?.unmarked).toBeUndefined();
	});

	it('adds a row on either side of the one whose menu is open, and offers neither at the cap', async () => {
		const doc = example(q);
		const t = table(mountEditor(q, doc).target);
		expect(handle(t)).toBeNull();
		pick(t, 1, S.tableAddAbove);
		await settle();
		expect(nameText(t, 0)).toBe('Dwight Space');
		expect(nameText(t, 2)).toBe('Jim Helvetica');
		expect(document.activeElement).toBe(nameCell(t, 1));
		expect(menu(t, 0).map((el) => el.textContent)).toEqual([S.tableDeleteLine]);
	});

	it('keeps a row whose other cells are filled, however empty the caret is', async () => {
		const doc = example(q);
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);

		// Row 1 carries `role: reviewer`, so an empty name cell is not an empty row.
		typeLeaf(nameCell(t, 1), '');
		press(nameCell(t, 1), 'Backspace');
		await settle();
		expect(rows(q, doc)).toHaveLength(2);
	});

	it('lands a paste of spreadsheet cells across the columns and down the rows, to the cap', async () => {
		const doc = example(q);
		const t = table(mountEditor(q, doc).target);
		const before = rows(q, doc)[0];

		paste(
			nameCell(t, 1),
			'Kerning Malone\teditor\t2026-01-05\tTRUE\nMark Downscott\tnobody\tsoon\n' +
				'Past the cap\tauthor\n'
		);
		await settle();
		const after = rows(q, doc);
		expect(after).toHaveLength(q.schema.document.fields.contributors.max!);
		expect(after[0]).toEqual(before);
		expect(after[1]).toMatchObject({ role: 'editor', since: '2026-01-05', lead: true });
		expect(nameText(t, 1)).toBe('Kerning Malone');
		// A cell whose text its type does not hold is left as it stood: here, unset.
		expect(nameText(t, 2)).toBe('Mark Downscott');
		expect(after[2]).not.toHaveProperty('role');
		expect(after[2]).not.toHaveProperty('since');
		expect(document.activeElement).toBe(nameCell(t, 1));
	});
});

describe('an array declaring max:', () => {
	it('draws the count, disables the add chip at the cap, and re-enables on remove', async () => {
		const doc = example(q);
		const mounted = mountEditor(q, doc);
		const t = table(mounted.target);
		expect(count(t)).toBe(S.arrayCount(2, 3));
		expect(addChip(t).disabled).toBe(false);
		// The chip is described by the count, so focusing it says how many are left.
		const described = addChip(t).getAttribute('aria-describedby');
		expect(document.getElementById(described ?? '')?.textContent).toBe(S.arrayCount(2, 3));

		addChip(t).click();
		flushSync();
		typeLeaf(nameCell(t, 2), 'Kelly Kerning');
		expect(rows(q, doc)).toHaveLength(3);
		expect(count(t)).toBe(S.arrayCount(3, 3));
		expect(addChip(t).disabled).toBe(true);

		// No editor gesture commits a fourth: Enter on the last row inserts nothing.
		press(nameCell(t, 2), 'Enter');
		await settle();
		expect(rows(q, doc)).toHaveLength(3);

		removeRow(t, 2);
		flushSync();
		expect(rows(q, doc)).toHaveLength(2);
		expect(count(t)).toBe(S.arrayCount(2, 3));
		expect(addChip(t).disabled).toBe(false);
	});
});
