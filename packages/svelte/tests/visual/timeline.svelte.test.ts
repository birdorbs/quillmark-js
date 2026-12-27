// @vitest-environment jsdom
// The document's one history: whatever control made an edit, undo takes the latest back and
// redo makes it again, across fields, cards and lists.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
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
});
