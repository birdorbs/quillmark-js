// @vitest-environment jsdom
// Reorder by a drag handle at the row’s start, and by Alt+↑/↓ as its keyboard twin: the array
// commits whole and the element keeps everything mounted under it.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill } from '@quillmark/wasm';
import { cut, example } from '../helpers/fixtures.js';
import {
	mountEditor,
	openField,
	press,
	settle,
	summaries,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['revisions', 'appendices', 'contributors', 'authors', 'keywords']);

afterEach(unmountAll);

function threeRows(): Document {
	const doc = example(q);
	doc.unchecked.storeField('revisions', [
		{ note: 'A', pages: 1 },
		{ note: 'B', pages: 2 },
		{ note: 'C', pages: 3 }
	]);
	return doc;
}
const order = (q: Quill, doc: Document) =>
	(q.reader(doc).get('revisions') as Array<{ note: string }>).map((r) => r.note);

const revisions = (target: HTMLElement) => openField(target, q.schema.document, 'revisions');
const rows = (arr: HTMLElement) => [...arr.querySelectorAll<HTMLElement>('.qm-element')];
const handle = (arr: HTMLElement, k: number) =>
	rows(arr)[k].querySelector<HTMLElement>('.qm-row-handle')!;
/** Stand the rows 40px tall at `tops`, which jsdom lays out as none. */
function stand(arr: HTMLElement, tops: number[]): void {
	rows(arr).forEach((row, i) => {
		const top = tops[i];
		row.getBoundingClientRect = () => ({ top, bottom: top + 40 }) as DOMRect;
	});
}
/** The rows 10px apart from the top. */
const layOut = (arr: HTMLElement) => stand(arr, [0, 50, 100]);
/** Drive a handle drag: the press, the travel and the release, all on the handle, which
 *  holds the pointer once pressed. jsdom implements no pointer capture. */
function dragHandle(el: HTMLElement, ys: number[], end = 'pointerup'): void {
	const at = (type: string, y: number) =>
		el.dispatchEvent(
			new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientY: y })
		);
	at('pointerdown', ys[0]);
	for (const y of ys.slice(1)) at('pointermove', y);
	flushSync();
	at(end, ys[ys.length - 1]);
	flushSync();
}

describe('reorder on an object row', () => {
	it('moves the row by its handle onto the row it is dropped on, and commits the order', () => {
		const doc = threeRows();
		const mounted = mountEditor(q, doc);
		const arr = revisions(mounted.target);
		layOut(arr);
		expect(order(q, doc)).toEqual(['A', 'B', 'C']);
		const grip = handle(arr, 0);
		// Pointer-only: nothing a screen reader reaches, the summary declaring the keys.
		expect(grip.getAttribute('aria-hidden')).toBe('true');
		expect(summaries(arr)[0].getAttribute('aria-keyshortcuts')).toMatch(
			/^Alt\+ArrowUp Alt\+ArrowDown /
		);

		dragHandle(grip, [20, 70, 120]);
		expect(order(q, doc)).toEqual(['B', 'C', 'A']);
		expect(mounted.changes.at(-1)).toMatchObject({ source: 'field', path: 'document.revisions' });
		// Just past either end lands at that end.
		layOut(arr);
		dragHandle(handle(arr, 2), [120, -10]);
		expect(order(q, doc)).toEqual(['A', 'B', 'C']);
	});

	it('ends the drag with no move on Escape, and the release after it moves nothing', () => {
		const doc = threeRows();
		const mounted = mountEditor(q, doc);
		const arr = revisions(mounted.target);
		layOut(arr);
		const grip = handle(arr, 0);
		const at = (type: string, y: number) =>
			grip.dispatchEvent(new PointerEvent(type, { bubbles: true, clientY: y }));
		at('pointerdown', 20);
		at('pointermove', 70);
		flushSync();
		expect(rows(arr)[1].dataset.drop).toBe('after');
		const n = mounted.changes.length;
		const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		grip.dispatchEvent(esc);
		flushSync();
		expect(esc.defaultPrevented).toBe(true);
		expect(arr.querySelector('.lifted, [data-drop]')).toBeNull();
		at('pointermove', 120);
		at('pointerup', 120);
		flushSync();
		expect(order(q, doc)).toEqual(['A', 'B', 'C']);
		expect(mounted.changes).toHaveLength(n);
	});

	it('carries the row under a finger, inside the list, and leaves the focus where it was', async () => {
		const doc = threeRows();
		const mounted = mountEditor(q, doc);
		const arr = revisions(mounted.target);
		const [row] = rows(arr);
		// A box that moves with what the drag writes, as a laid-out row's does.
		rows(arr).forEach((el, i) => {
			el.getBoundingClientRect = () => {
				const top = i * 50 + (parseFloat(el.style.translate.split(' ')[1]) || 0);
				return { top, bottom: top + 40 } as DOMRect;
			};
		});
		const focused = document.activeElement;
		const grip = handle(arr, 0);
		const at = (type: string, y: number) => {
			grip.dispatchEvent(
				new PointerEvent(type, { bubbles: true, clientY: y, pointerType: 'touch' })
			);
			flushSync();
		};
		at('pointerdown', 20);
		at('pointermove', 70);
		expect(row.style.translate).toBe('0 50px');
		expect(rows(arr)[1].dataset.drop).toBe('after');
		at('pointermove', 150);
		expect(row.style.translate).toBe('0 100px');
		expect(rows(arr)[2].dataset.drop).toBe('after');
		at('pointerup', 150);
		await settle();
		expect(order(q, doc)).toEqual(['B', 'C', 'A']);
		expect(row.style.translate).toBe('');
		expect(document.activeElement).toBe(focused);
	});

	it('moves nothing on a press that stays in the dead zone, or a drop on its own row', () => {
		const doc = threeRows();
		const mounted = mountEditor(q, doc);
		const arr = revisions(mounted.target);
		layOut(arr);
		const n = mounted.changes.length;
		dragHandle(handle(arr, 1), [70, 72]);
		dragHandle(handle(arr, 1), [70, 30, 75]);
		expect(order(q, doc)).toEqual(['A', 'B', 'C']);
		expect(mounted.changes).toHaveLength(n);
	});

	it('moves the row by Alt+arrow from its summary, and keeps the open row open', async () => {
		const doc = threeRows();
		const mounted = mountEditor(q, doc);
		const arr = revisions(mounted.target);

		// Open the middle row, then move it up from its own summary.
		const summary = summaries(arr)[1];
		summary.click();
		flushSync();
		const row = arr.querySelector<HTMLElement>('.qm-element.open')!;
		expect(row.dataset.qmIndex).toBe('1');
		summary.focus();
		press(summary, 'ArrowUp', { altKey: true });
		expect(order(q, doc)).toEqual(['B', 'A', 'C']);
		// The same row, still open, now first: the id moved with the value.
		expect(arr.querySelectorAll('.qm-element.open')).toHaveLength(1);
		expect(arr.querySelector('.qm-element.open')).toBe(row);
		expect(row.dataset.qmIndex).toBe('0');
		expect(summaries(arr)[0]).toBe(summary);
		await settle();
		expect(document.activeElement).toBe(summary);

		// A bare arrow is not the gesture: the summary's own keys are untouched.
		press(summary, 'ArrowDown');
		expect(order(q, doc)).toEqual(['B', 'A', 'C']);
		// At the edge the move is a no-op that commits nothing.
		const before = mounted.changes.length;
		press(summary, 'ArrowUp', { altKey: true });
		expect(order(q, doc)).toEqual(['B', 'A', 'C']);
		expect(mounted.changes).toHaveLength(before);
	});

	it('moves a table row and a line by the same handle', () => {
		const doc = example(q);
		const mounted = mountEditor(q, doc);
		// `contributors` is a table, `authors` is `text[]` and `keywords` `richtext[]`.
		for (const name of ['contributors', 'authors', 'keywords']) {
			const f = openField(mounted.target, q.schema.document, name);
			const lines = [
				...f.querySelectorAll<HTMLElement>(
					'.qm-array-rows > .qm-array-row, .qm-array-table-scroller > .qm-array-row'
				)
			];
			const before = q.reader(doc).get(name) as unknown[];
			expect(lines.length).toBeGreaterThan(1);
			lines.forEach((row, i) => {
				const top = i * 50;
				row.getBoundingClientRect = () => ({ top, bottom: top + 40 }) as DOMRect;
			});
			const grip = lines[0].querySelector<HTMLElement>(':scope > .qm-row-handle')!;
			expect(grip.getAttribute('aria-hidden')).toBe('true');
			dragHandle(grip, [20, 50 * (lines.length - 1) + 20]);
			expect(q.reader(doc).get(name)).toEqual([...before.slice(1), before[0]]);
			expect(mounted.changes.at(-1)).toMatchObject({ path: `document.${name}` });
		}
	});

	it('gives a press on a handle to what it stands over, and a drag none', () => {
		const doc = example(q);
		const mounted = mountEditor(q, doc);
		const f = openField(mounted.target, q.schema.document, 'contributors');
		const [row] = f.querySelectorAll<HTMLElement>('.qm-array-table-row');
		row.getBoundingClientRect = () => ({ top: 0, bottom: 40 }) as DOMRect;
		const cell = row.querySelector<HTMLElement>('[data-qm-prop]')!;
		const grip = row.querySelector<HTMLElement>(':scope > .qm-row-handle')!;
		// jsdom lays nothing out, so it has no element at a point.
		document.elementsFromPoint = () => [grip, cell];
		try {
			dragHandle(grip, [20, 35]);
			grip.click();
			expect(cell.contains(document.activeElement)).toBe(false);
			dragHandle(grip, [20]);
			grip.click();
			expect(cell.contains(document.activeElement)).toBe(true);

			const arr = revisions(mounted.target);
			const summary = summaries(arr)[0];
			const was = summary.getAttribute('aria-expanded');
			document.elementsFromPoint = () => [handle(arr, 0), summary];
			dragHandle(handle(arr, 0), [20]);
			handle(arr, 0).click();
			flushSync();
			expect(summary.getAttribute('aria-expanded')).not.toBe(was);
		} finally {
			Reflect.deleteProperty(document, 'elementsFromPoint');
		}
	});
});
