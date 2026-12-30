// @vitest-environment jsdom
// The document's one history: whatever control made an edit, undo takes the latest back and
// redo makes it again, across fields, cards and lists.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { merge, type Edit } from '$lib/visual/merge.js';
import { cut, example } from '../helpers/fixtures.js';
import {
	field,
	leaf,
	mountEditor,
	paste,
	pick,
	press,
	settle,
	type,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['title', 'subtitle', 'columns', 'paper', 'errata'], ['section', 'note']);

afterEach(() => {
	unmountAll();
	vi.useRealTimers();
});

const mod = { ctrlKey: true, cancelable: true };
const key = async (at: HTMLElement, redo = false) => {
	press(at, 'z', { ...mod, shiftKey: redo });
	await settle();
};

function open(doc: Document = example(q)) {
	const can: { canUndo: boolean; canRedo: boolean }[] = [];
	const mounted = mountEditor(q, doc, { onHistory: (c) => can.push(c) });
	const slots = () => [...mounted.target.querySelectorAll<HTMLElement>('.qm-card-slot')];
	return { ...mounted, doc, can, slots };
}

describe('the document’s history', () => {
	it('takes edits of every kind back in the order they were made, and makes them again', async () => {
		const { target, doc, editor, slots, can } = open();
		const states = [doc.toMarkdown()];
		const did = async (edit: () => void) => {
			edit();
			await settle();
			expect(doc.toMarkdown()).not.toBe(states.at(-1));
			states.push(doc.toMarkdown());
		};
		await did(() => typeLeaf(field(target, 'Title'), 'One'));
		await did(() => type(field(target, 'Columns').querySelector('input')!, '2'));
		await did(() => typeLeaf(slots()[0]!.querySelector<HTMLElement>('.qm-card-header')!, 'Two'));
		await did(() => slots()[0]!.querySelector<HTMLButtonElement>('.qm-card-delete')!.click());
		await did(() => void editor.insertCard('note', 0));
		await did(() => typeLeaf(field(target, 'Title'), 'Three'));

		for (const was of [...states].reverse().slice(1)) {
			editor.undo();
			await settle();
			expect(doc.toMarkdown()).toBe(was);
		}
		expect(can.at(-1)).toEqual({ canUndo: false, canRedo: true });
		for (const now of states.slice(1)) {
			editor.redo();
			await settle();
			expect(doc.toMarkdown()).toBe(now);
		}
		expect(can.at(-1)).toEqual({ canUndo: true, canRedo: false });
	});

	it('answers the key in a control for the last edit, wherever that was', async () => {
		const { target, doc } = open();
		typeLeaf(field(target, 'Title'), 'Older');
		const typed = doc.toMarkdown();
		const columns = field(target, 'Columns').querySelector('input')!;
		columns.focus();
		type(columns, '2');
		await key(leaf(field(target, 'Title')));
		expect(doc.toMarkdown()).toBe(typed);
		expect(columns.value).not.toBe('2');
	});

	it('answers the browser’s own undo in place of the text box’s', async () => {
		const { target, doc } = open();
		const before = doc.toMarkdown();
		typeLeaf(field(target, 'Title'), 'Older');
		const ask = new InputEvent('beforeinput', {
			inputType: 'historyUndo',
			bubbles: true,
			cancelable: true
		});
		field(target, 'Columns').querySelector('input')!.dispatchEvent(ask);
		await settle();
		expect(ask.defaultPrevented).toBe(true);
		expect(doc.toMarkdown()).toBe(before);
	});

	it('unsets a field an edit first wrote', async () => {
		const doc = example(q);
		doc.removeField('columns');
		const { target } = open(doc);
		type(field(target, 'Columns').querySelector('input')!, '2');
		await key(document.body);
		expect(doc.getStored('columns')).toBeUndefined();
	});

	it('leaves another writer’s change, and goes on to the step before it', async () => {
		const { target, doc, editor } = open();
		const title = JSON.stringify(doc.getStored('title'));
		typeLeaf(field(target, 'Title'), 'Mine');
		type(field(target, 'Columns').querySelector('input')!, '2');
		q.writer(doc).set('columns', 1);
		editor.refresh();
		await settle();
		editor.undo();
		await settle();
		expect(doc.getStored('columns')).toBe(1);
		expect(JSON.stringify(doc.getStored('title'))).toBe(title);
	});

	it('takes a refused entry back first', async () => {
		const { target, doc, editor } = open();
		typeLeaf(field(target, 'Title'), 'Kept');
		const kept = doc.toMarkdown();
		const input = field(target, 'Columns').querySelector('input')!;
		const was = input.value;
		type(input, 'x2');
		editor.undo();
		await settle();
		expect(input.value).toBe(was);
		expect(doc.toMarkdown()).toBe(kept);
	});

	it('raises no message where the host draws undo', () => {
		const { target, slots } = open();
		slots()[0]!.querySelector<HTMLButtonElement>('.qm-card-delete')!.click();
		flushSync();
		expect(target.querySelector('.qm-toast')).toBeNull();
	});

	it('groups typing until a pause', async () => {
		vi.useFakeTimers({ toFake: ['performance', 'Date'] });
		const { target, doc, editor } = open();
		const title = field(target, 'Title');
		typeLeaf(title, 'a');
		const first = doc.toMarkdown();
		vi.advanceTimersByTime(2000);
		paste(leaf(title), 'b');
		vi.advanceTimersByTime(100);
		paste(leaf(title), 'c');
		editor.undo();
		await settle();
		expect(doc.toMarkdown()).toBe(first);
	});

	it('takes typing in two cells of a table back one at a time', async () => {
		const doc = example(q);
		doc.revise({}, '| a | b |\n|---|---|\n| 1 | 2 |');
		const { target, editor } = open(doc);
		const cell = (column: number) =>
			target.querySelector<HTMLElement>(`[aria-label="Header row, Column ${column}"]`)!;
		const states = [doc.toMarkdown()];
		for (const column of [1, 2]) {
			paste(leaf(cell(column)), 'x');
			states.push(doc.toMarkdown());
		}
		expect(new Set(states).size).toBe(3);
		for (const was of [states[1], states[0]]) {
			editor.undo();
			await settle();
			expect(doc.toMarkdown()).toBe(was);
		}
	});

	it('lands the redo of a table row’s delete where the delete landed', async () => {
		const doc = example(q);
		doc.revise({}, 'Before\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |');
		const { target } = open(doc);
		const cell = (row: string) =>
			leaf(target.querySelector<HTMLElement>(`[aria-label="${row}, Column 2"]`)!);
		cell('Row 1').focus();
		press(cell('Row 1'), 'Escape');
		press(cell('Row 1'), 'Backspace');
		await settle();
		expect(cell('Row 1').textContent).toBe('4');
		expect(document.activeElement).toBe(cell('Row 1'));
		await key(document.activeElement as HTMLElement);
		expect(cell('Row 1').textContent).toBe('2');
		await key(document.activeElement as HTMLElement, true);
		expect(cell('Row 1').textContent).toBe('4');
		expect(document.activeElement).toBe(cell('Row 1'));
	});

	it('keeps a list’s row as what is typed in it comes to what a row before it held', async () => {
		const { target } = open();
		const errata = field(target, 'Errata');
		const rows = () => [...errata.querySelectorAll<HTMLElement>('.ProseMirror')];
		const was = leaf(rows()[1]!).textContent;
		errata.querySelectorAll<HTMLElement>('.qm-remove')[1]!.click();
		await settle();
		errata.querySelector<HTMLElement>('.qm-add-el')!.click();
		await settle();
		const row = rows()[1]!;
		paste(leaf(row), was);
		await settle();
		expect(rows()[1]).toBe(row);
	});

	it('takes an unwritten entry out of a text box, and types it again', async () => {
		const { target, doc, editor, can } = open();
		const was = doc.toMarkdown();
		const input = field(target, 'Columns').querySelector('input')!;
		const held = input.value;
		input.focus();
		input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'insertText' }));
		input.value = '7';
		input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
		expect(can.at(-1)).toEqual({ canUndo: true, canRedo: false });
		editor.undo();
		expect(input.value).toBe(held);
		editor.redo();
		expect(input.value).toBe('7');
		expect(doc.toMarkdown()).toBe(was);
	});

	it('keeps the focus in the document as a card it stood in goes again', async () => {
		const { slots } = open();
		slots()[0]!.querySelector<HTMLButtonElement>('.qm-card-delete')!.click();
		await settle();
		await key(document.querySelector<HTMLElement>('.qm-editor')!);
		slots()[0]!.querySelector<HTMLElement>('.qm-card-header [contenteditable="true"]')!.focus();
		await key(document.activeElement as HTMLElement, true);
		expect(document.activeElement).not.toBe(document.body);
		expect(slots()[0]!.closest('.qm-editor')!.contains(document.activeElement)).toBe(true);
	});

	it('ends the redo at a step that cannot be made again', async () => {
		const { target, doc, editor, can } = open();
		const columns = field(target, 'Columns').querySelector('input')!;
		type(columns, '2');
		typeLeaf(field(target, 'Title'), 'After');
		editor.undo();
		editor.undo();
		await settle();
		q.writer(doc).set('columns', 7);
		editor.refresh();
		await settle();
		const was = doc.toMarkdown();
		expect(can.at(-1)!.canRedo).toBe(false);
		editor.redo();
		editor.redo();
		await settle();
		expect(doc.toMarkdown()).toBe(was);
	});

	it('keeps another writer’s words in the body it takes a step back in', async () => {
		const doc = example(q);
		doc.revise({}, 'One.\n\nTwo.');
		const { target, editor } = open(doc);
		const body = [...target.querySelectorAll<HTMLElement>('.qm-primary .ProseMirror')].at(-1)!;
		paste(leaf(body), 'Mine ');
		doc.revise({}, doc.toMarkdown({}).replace('Two', 'Two and theirs'));
		editor.refresh();
		await settle();
		editor.undo();
		await settle();
		expect(doc.toMarkdown({}).trim()).toBe('One.\n\nTwo and theirs.');
	});
});

describe('a step over another writer’s change', () => {
	const content = (md: string) => {
		const doc = example(q);
		doc.revise({}, md);
		return doc.documentCard.body;
	};
	const edit: Edit = (value, change) => {
		const doc = example(q);
		doc.replace({}, value);
		doc.apply({}, change);
		return doc.documentCard.body;
	};
	const joined = (held: unknown, from: unknown, to: unknown) => merge(held, from, to, edit)?.value;

	it('keeps both where they stand apart', () => {
		expect(joined(['A', 'B', 'c'], ['A', 'b', 'c'], ['a', 'b', 'c'])).toEqual(['a', 'B', 'c']);
		expect(joined(['A', 'b', 'c', 'd'], ['A', 'b', 'c'], ['b', 'c'])).toEqual(['b', 'c', 'd']);
		expect(joined({ x: 1, y: 2 }, { x: 1 }, {})).toEqual({ y: 2 });
		const held = joined(
			content('One X.\n\nTwo Y.'),
			content('One X.\n\nTwo.'),
			content('One.\n\nTwo.')
		);
		expect((held as { text: string }).text).toBe('One.\nTwo Y.');
	});

	it('leaves theirs where they meet', () => {
		expect(joined('theirs', 'mine', 'was')).toBeUndefined();
		expect(joined(content('One Z.'), content('One X.'), content('One.'))).toBeUndefined();
	});

	it('puts text back above what was begun in its place', () => {
		expect(
			(joined(content('Theirs.'), content(''), content('One.\n\nCut.')) as { text: string }).text
		).toBe('One.\nCut.\nTheirs.');
	});
});
