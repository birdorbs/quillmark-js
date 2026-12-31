// @vitest-environment jsdom
// An array of `text`: rows read and written verbatim, where markdown in one is the text rather
// than markup, and an array of `richtext`, whose rows lower it.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync, tick } from 'svelte';
import { DocumentReader, type Quill, type Document } from '@quillmark/wasm';
import { core, cut, example, literal } from '../helpers/fixtures.js';
import { field, mountEditor, paste, press, settle, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['title', 'errata', 'keywords']);

afterEach(unmountAll);

/** The element leaves labelled `label`, in DOM order, located by the accessible name
 *  each carries (`${label} ${index + 1}`, ArrayField). */
const leaves = (target: HTMLElement, label: string): HTMLElement[] => [
	...target.querySelectorAll<HTMLElement>(`.ProseMirror[aria-label^="${label} "]`)
];
const rows = (target: HTMLElement) => leaves(target, 'Errata');
const add = (target: HTMLElement) => {
	field(target, 'Errata').querySelector<HTMLButtonElement>('.qm-add-el')!.click();
	flushSync();
};

const read = (q: Quill, doc: Document, name: string) => new DocumentReader(q, doc).get(name);

describe('an array of `text`', () => {
	it('removes an element on Backspace only once it reads empty, the focus going up the list', async () => {
		const doc = example(q);
		const { target } = mountEditor(q, doc);

		const seeded = literal(doc.getStored('errata')) as string[];
		// A populated element keeps its row: the emptiness test reads the element's
		// committed value, which a seeded row has.
		press(rows(target)[0], 'Backspace');
		expect(rows(target)).toHaveLength(seeded.length);

		// An added row is the empty one, and it goes.
		add(target);
		press(rows(target).at(-1)!, 'Backspace');
		await settle();
		expect(rows(target).map((r) => r.textContent)).toEqual(seeded);
		expect(document.activeElement).toBe(rows(target).at(-1));
		expect(read(q, doc, 'errata')).toEqual(seeded);
	});

	it('keeps the row an add opened once the focus leaves, unwritten, and goes back to it', async () => {
		const doc = example(q);
		const { target } = mountEditor(q, doc);
		const was = doc.toMarkdown();
		add(target);
		await settle();
		const row = rows(target).at(-1)!;
		expect(document.activeElement).toBe(row);

		const elsewhere = field(target, 'Keywords').querySelector<HTMLElement>('.ProseMirror')!;
		elsewhere.focus();
		await new Promise((done) => setTimeout(done));
		await settle();
		expect(rows(target).at(-1)).toBe(row);
		expect(doc.toMarkdown()).toBe(was);

		const count = rows(target).length;
		add(target);
		await settle();
		expect(rows(target)).toHaveLength(count);
		expect(document.activeElement).toBe(row);
	});

	it('splits a line on Enter short of its end, the caret at the start of the new row', async () => {
		const doc = example(q);
		q.writer(doc).set('errata', ['abcdef', 'ghi']);
		const { target, editor } = mountEditor(q, doc);

		await editor.setCaret({ field: 'document.errata[0]', pos: 3, granularity: 'cluster' });
		await tick();
		press(rows(target)[0], 'Enter', { cancelable: true });
		await settle();
		expect(literal(doc.getStored('errata'))).toEqual(['abc', 'def', 'ghi']);
		expect(rows(target).map((r) => r.textContent)).toEqual(['abc', 'def', 'ghi']);
		expect(document.activeElement).toBe(rows(target)[1]);
		const sel = window.getSelection();
		expect(sel?.anchorNode?.textContent).toBe('def');
		expect(sel?.anchorOffset).toBe(0);
	});

	it('joins a line onto the one above on Backspace at its start', async () => {
		const doc = example(q);
		q.writer(doc).set('errata', ['abc', 'def', 'ghi']);
		const { target, editor } = mountEditor(q, doc);

		await editor.setCaret({ field: 'document.errata[1]', pos: 0, granularity: 'cluster' });
		await tick();
		press(rows(target)[1], 'Backspace', { cancelable: true });
		await settle();
		expect(literal(doc.getStored('errata'))).toEqual(['abcdef', 'ghi']);
		expect(rows(target).map((r) => r.textContent)).toEqual(['abcdef', 'ghi']);
		expect(document.activeElement).toBe(rows(target)[0]);
		const sel = window.getSelection();
		expect(sel?.anchorNode?.textContent).toBe('abcdef');
		expect(sel?.anchorOffset).toBe(3);
		// The first line has nothing above it to join.
		await editor.setCaret({ field: 'document.errata[0]', pos: 0, granularity: 'cluster' });
		await tick();
		press(rows(target)[0], 'Backspace', { cancelable: true });
		await settle();
		expect(literal(doc.getStored('errata'))).toEqual(['abcdef', 'ghi']);
	});

	it('joins the next line onto this one on Delete at its end', async () => {
		const doc = example(q);
		q.writer(doc).set('errata', ['abc', 'def']);
		const { target, editor } = mountEditor(q, doc);

		await editor.setCaret({ field: 'document.errata[0]', pos: 3, granularity: 'cluster' });
		await tick();
		press(rows(target)[0], 'Delete', { cancelable: true });
		await settle();
		expect(literal(doc.getStored('errata'))).toEqual(['abcdef']);
		expect(document.activeElement).toBe(rows(target)[0]);
		expect(window.getSelection()?.anchorOffset).toBe(3);
	});
});

// The `richtext` twin, through `Document.parse`: its elements rest as authored strings, and the
// boundary lowers their emphasis at the codec the declared type names.
describe('an array of richtext loaded from markdown', () => {
	it('keeps the marks on both halves of a split, and a join mends them', async () => {
		const doc = example(q);
		q.writer(doc).set('keywords', [core.importMarkdown('*Schema* shapes').content]);
		const { target, editor } = mountEditor(q, doc);
		const keywords = () => leaves(target, 'Keywords');

		await editor.setCaret({ field: 'document.keywords[0]', pos: 3, granularity: 'cluster' });
		await tick();
		press(keywords()[0], 'Enter', { cancelable: true });
		await settle();
		expect((doc.getStored('keywords') as unknown[]).length).toBe(2);
		expect(keywords().map((el) => el.querySelector('em')?.textContent)).toEqual(['Sch', 'ema']);

		press(keywords()[1], 'Backspace', { cancelable: true });
		await settle();
		expect((doc.getStored('keywords') as unknown[]).length).toBe(1);
		expect(keywords()[0].innerHTML).toBe('<p><em>Schema</em> shapes</p>');
	});
});

// An empty list draws one row to type into, which is no element until it holds one.
describe('an empty list of lines', () => {
	const emptied = (): Document => {
		const doc = example(q);
		doc.removeField('errata');
		return doc;
	};
	const errata = (target: HTMLElement) => field(target, 'Errata');
	const standingRows = (target: HTMLElement) =>
		errata(target).querySelectorAll('.qm-array-row.standing');

	it('becomes the first element at its first edit, keeping its leaf', () => {
		const doc = emptied();
		const { target } = mountEditor(q, doc);

		const leaf = rows(target)[0];
		paste(leaf, 'Page 3 transposes two figures.');
		expect(literal(doc.getStored('errata'))).toEqual(['Page 3 transposes two figures.']);
		expect(rows(target)).toEqual([leaf]);
		expect(standingRows(target)).toHaveLength(0);
		expect(errata(target).querySelectorAll('.qm-remove')).toHaveLength(1);
	});
});
