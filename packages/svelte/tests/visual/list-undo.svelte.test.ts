// @vitest-environment jsdom
// A list's own undo: a change to its rows lives in no leaf's history, so ⌘/Ctrl+Z
// anywhere in the list takes the latest one back, and ⌘/Ctrl+Shift+Z puts it forward,
// while the rows stand where that change left them. An edit in a row since is the row's
// to undo first.
import { describe, it, expect, afterEach } from 'vitest';
import { tick } from 'svelte';
import { cut, example, literal } from '../helpers/fixtures.js';
import { mountEditor, paste, press, settle, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const q = cut(['errata', 'contributors', 'revisions']);

const rows = (target: HTMLElement): HTMLElement[] => [
	...target.querySelectorAll<HTMLElement>('.ProseMirror[aria-label^="Errata "]')
];
const undo = (el: HTMLElement) => press(el, 'z', { ctrlKey: true, cancelable: true });
const redo = (el: HTMLElement) =>
	press(el, 'z', { ctrlKey: true, shiftKey: true, cancelable: true });

function open(errata: string[]) {
	const doc = example(q);
	q.writer(doc).set('errata', errata);
	const mounted = mountEditor(q, doc);
	const stored = () => literal(doc.getStored('errata'));
	return { ...mounted, doc, stored };
}

describe('Enter on a line that holds nothing', () => {
	it('adds no line in the middle of the list', async () => {
		const { target, editor, stored } = open(['abc', '', 'def']);
		await editor.setCaret({ field: 'document.errata[1]', pos: 0, granularity: 'cluster' });
		await tick();
		press(rows(target)[1], 'Enter', { cancelable: true });
		await settle();
		expect(stored()).toEqual(['abc', '', 'def']);
		expect(rows(target)).toHaveLength(3);
	});
});

describe('a list’s undo', () => {
	it('takes a split back, the caret where it was, and redo splits again', async () => {
		const { target, editor, stored } = open(['abcdef', 'ghi']);
		await editor.setCaret({ field: 'document.errata[0]', pos: 3, granularity: 'cluster' });
		await tick();
		press(rows(target)[0], 'Enter', { cancelable: true });
		await settle();
		expect(stored()).toEqual(['abc', 'def', 'ghi']);

		undo(rows(target)[1]);
		await settle();
		expect(stored()).toEqual(['abcdef', 'ghi']);
		expect(rows(target).map((r) => r.textContent)).toEqual(['abcdef', 'ghi']);
		expect(document.activeElement).toBe(rows(target)[0]);
		expect(window.getSelection()?.anchorOffset).toBe(3);

		redo(rows(target)[0]);
		await settle();
		expect(stored()).toEqual(['abc', 'def', 'ghi']);
		expect(document.activeElement).toBe(rows(target)[1]);
	});

	it('takes a paste over several rows back whole, in one step', async () => {
		const { target, editor, stored } = open(['abcdef']);
		await editor.setCaret({ field: 'document.errata[0]', pos: 3, granularity: 'cluster' });
		await tick();
		paste(rows(target)[0], 'one\ntwo\nthree');
		await settle();
		expect(stored()).toEqual(['abcone', 'two', 'threedef']);

		undo(rows(target)[2]);
		await settle();
		expect(stored()).toEqual(['abcdef']);
		// The paste's first line left no step in the row's own history to undo again.
		undo(rows(target)[0]);
		await settle();
		expect(stored()).toEqual(['abcdef']);
	});

	it('takes a move back', async () => {
		const { target, stored } = open(['abc', 'def']);
		const first = rows(target)[0];
		first.focus();
		press(first, 'ArrowDown', { altKey: true, cancelable: true });
		await settle();
		expect(stored()).toEqual(['def', 'abc']);

		undo(first);
		await settle();
		expect(stored()).toEqual(['abc', 'def']);
		expect(rows(target)[0]).toBe(first);
	});

	it('takes an insert back, and the removal of an empty row', async () => {
		const { target, editor, stored } = open(['abc', 'def']);
		await editor.setCaret({ field: 'document.errata[0]', pos: 3, granularity: 'cluster' });
		await tick();
		press(rows(target)[0], 'Enter', { cancelable: true });
		await settle();
		expect(stored()).toEqual(['abc', '', 'def']);
		press(rows(target)[1], 'Backspace', { cancelable: true });
		await settle();
		expect(stored()).toEqual(['abc', 'def']);

		undo(rows(target)[0]);
		await settle();
		expect(stored()).toEqual(['abc', '', 'def']);
		undo(rows(target)[1]);
		await settle();
		expect(stored()).toEqual(['abc', 'def']);
	});

	it('takes back a row opened at the end and not yet typed in, ahead of any edit', async () => {
		const { target, editor, stored } = open(['abc', 'def']);
		press(rows(target)[0], 'ArrowDown', { altKey: true, cancelable: true });
		await settle();
		await editor.setCaret({ field: 'document.errata[1]', pos: 3, granularity: 'cluster' });
		await tick();
		press(rows(target)[1], 'Enter', { cancelable: true });
		await settle();
		expect(rows(target)).toHaveLength(3);

		undo(rows(target)[2]);
		await settle();
		expect(rows(target)).toHaveLength(2);
		expect(stored()).toEqual(['def', 'abc']);
	});

	it('leaves an edit typed since to the row, and takes the change once the row is back', async () => {
		const { target, editor, stored } = open(['abcdef']);
		await editor.setCaret({ field: 'document.errata[0]', pos: 3, granularity: 'cluster' });
		await tick();
		press(rows(target)[0], 'Enter', { cancelable: true });
		await settle();
		const lower = rows(target)[1];
		// jsdom types nothing through a contenteditable, so the edit goes in as a paste.
		paste(lower, 'X');
		await settle();
		expect(stored()).toEqual(['abc', 'Xdef']);

		undo(lower);
		await settle();
		expect(stored()).toEqual(['abc', 'def']);
		undo(lower);
		await settle();
		expect(stored()).toEqual(['abcdef']);
	});

	it('keeps the caret in its row through a row another writer adds above it', async () => {
		const { target, editor, doc } = open(['abc', 'def']);
		await editor.setCaret({ field: 'document.errata[1]', pos: 1, granularity: 'cluster' });
		await tick();
		const held = rows(target)[1];
		q.writer(doc).set('errata', ['new', 'abc', 'def']);
		editor.applyExternal('document.errata');
		await settle();
		expect(rows(target).map((r) => r.textContent)).toEqual(['new', 'abc', 'def']);
		expect(rows(target)[2]).toBe(held);
		expect(document.activeElement).toBe(held);
	});
});
