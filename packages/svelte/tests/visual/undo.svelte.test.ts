// @vitest-environment jsdom
// A removal is offered back on a toast: the card or row returns where it left, with what it
// held, and the document reads as it did before the removal. A card's step outlives its toast,
// for the key alone and only until the next edit.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { removedCards } from '$lib/visual/removed.js';
import { flushSync } from 'svelte';
import { core, cut, quillFromYaml, example } from '../helpers/fixtures.js';
import { field, leaf, mountEditor, press, settle, unmountAll } from '../helpers/surface.svelte.js';
import { OFFER_MS } from '$lib/visual/undo.svelte';

const q = cut(['authors'], ['section', 'note']);

afterEach(() => {
	unmountAll();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const slots = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>('.qm-card-slot')];
const toast = (target: HTMLElement) => target.querySelector<HTMLElement>('.qm-toast');
const undoButton = (target: HTMLElement) =>
	target.querySelector<HTMLButtonElement>('.qm-toast-action')!;
const deleteButton = (slot: HTMLElement) =>
	slot.querySelector<HTMLButtonElement>('.qm-card-delete')!;
/** A document's markdown less its cards' ids: a card restored after another was added is
 *  minted a new one when the added card took the id it left with. */
const sansIds = (markdown: string) => markdown.replace(/^\$id: .*\n/gm, '');
const lapse = () => {
	vi.advanceTimersByTime(OFFER_MS + 1);
	flushSync();
};

const LIST = `quill:
  name: undo_list
  version: 1.0.0
  backend: typst
  description: A list of lines.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      lines:
        type: array
        items: { type: text }
`;
const CAPPED = LIST.replace('items: { type: text }', 'items: { type: text }\n        max: 2');

describe('structural undo', () => {
	it('puts a deleted card back where it was, holding what it held', async () => {
		const doc = example(q);
		const before = doc.toMarkdown();
		const { target } = mountEditor(q, doc);
		const seeded = slots(target).length;
		expect(target.querySelector('.qm-toast-slot')?.getAttribute('role')).toBe('status');

		deleteButton(slots(target)[0]).click();
		flushSync();
		expect(slots(target)).toHaveLength(seeded - 1);
		expect(toast(target)?.textContent).toMatch(/deleted\s*Undo$/);

		undoButton(target).click();
		flushSync();
		await settle();
		expect(slots(target)).toHaveLength(seeded);
		expect(doc.toMarkdown()).toBe(before);
		expect(toast(target)).toBeNull();
	});

	it('answers ⌘Z off a text control, and lapses on its own when not in use', () => {
		vi.useFakeTimers();
		const doc = example(q);
		const before = doc.toMarkdown();
		const { target } = mountEditor(q, doc);

		// A press on delete takes the button with it, so the key arrives at the body.
		deleteButton(slots(target)[0]).click();
		flushSync();
		press(document.body, 'z', { metaKey: true });
		flushSync();
		expect(doc.toMarkdown()).toBe(before);

		// So does a leaf's, the removal being the last thing that happened.
		deleteButton(slots(target)[0]).click();
		flushSync();
		const title = leaf(target.querySelector<HTMLElement>('.qm-card-header')!);
		press(title, 'z', { ctrlKey: true });
		flushSync();
		expect(doc.toMarkdown()).toBe(before);

		deleteButton(slots(target)[0]).click();
		flushSync();
		// The lapse holds while the toast is in use.
		toast(target)!.dispatchEvent(new Event('pointerenter'));
		vi.advanceTimersByTime(OFFER_MS + 1);
		flushSync();
		expect(toast(target)).not.toBeNull();
		toast(target)!.dispatchEvent(new Event('pointerleave'));
		vi.advanceTimersByTime(OFFER_MS + 1);
		flushSync();
		expect(toast(target)).toBeNull();
	});

	it('takes a double tap on delete as one', () => {
		vi.useFakeTimers();
		const doc = example(q);
		const { target } = mountEditor(q, doc);
		const count = slots(target).length;
		const tap = () => {
			deleteButton(slots(target)[0]).dispatchEvent(
				new MouseEvent('click', { bubbles: true, detail: 1 })
			);
			flushSync();
		};
		tap();
		tap();
		expect(slots(target)).toHaveLength(count - 1);
		vi.advanceTimersByTime(1000);
		tap();
		expect(slots(target)).toHaveLength(count - 2);
	});

	it("keeps a deleted card's toast on a touch screen until the next edit has had its while", () => {
		vi.useFakeTimers();
		vi.stubGlobal('matchMedia', (query: string) => ({
			matches: query === '(pointer: coarse)',
			addEventListener() {},
			removeEventListener() {}
		}));
		const { target, editor } = mountEditor(q, example(q));
		deleteButton(slots(target)[0]).click();
		flushSync();
		lapse();
		expect(toast(target)).not.toBeNull();
		editor.insertCard('section');
		flushSync();
		expect(toast(target)).not.toBeNull();
		lapse();
		expect(toast(target)).toBeNull();
	});

	it('puts a removed card back beside the card it left', () => {
		const doc = example(q);
		const before = sansIds(doc.toMarkdown());
		const { target, editor, errors } = mountEditor(q, doc);

		deleteButton(slots(target)[1]).click();
		flushSync();

		// A card added above moves every index; the neighbour the removed card left has not moved.
		const added = editor.insertCard('section', 0)!;
		flushSync();
		undoButton(target).click();
		flushSync();
		editor.removeCard(added);
		flushSync();
		expect(errors).toEqual([]);
		expect(sansIds(doc.toMarkdown())).toBe(before);
	});

	it('answers ⌘Z for a removed card past its toast only until the next edit lands', () => {
		vi.useFakeTimers();
		const doc = example(q);
		const before = doc.toMarkdown();
		const { target, editor } = mountEditor(q, doc);

		deleteButton(slots(target)[0]).click();
		flushSync();
		lapse();
		press(document.body, 'z', { metaKey: true });
		flushSync();
		expect(doc.toMarkdown()).toBe(before);

		deleteButton(slots(target)[0]).click();
		flushSync();
		lapse();
		editor.insertCard('section');
		flushSync();
		const changed = doc.toMarkdown();
		press(document.body, 'z', { metaKey: true });
		flushSync();
		expect(doc.toMarkdown()).toBe(changed);
		expect(target.textContent).not.toMatch(/Restore/);
	});

	it("puts a removed row back, and takes the row's remove out of the tab order", () => {
		const doc = core.Document.parse(
			['~~~', '$quill: undo_list@1.0.0', 'lines:', '  - one', '  - two', '~~~', ''].join('\n')
		);
		const before = doc.toMarkdown();
		const { target } = mountEditor(quillFromYaml(LIST), doc);
		const lines = field(target, 'Lines');
		const removes = () => [...lines.querySelectorAll<HTMLButtonElement>('.qm-remove')];
		expect(removes().map((b) => b.tabIndex)).toEqual([-1, -1]);

		removes()[0].click();
		flushSync();
		expect(doc.toMarkdown()).not.toContain('- one');
		expect(toast(target)?.textContent).toContain('Lines 1 removed');

		undoButton(target).click();
		flushSync();
		expect(doc.toMarkdown()).toBe(before);
	});

	it("withdraws a row's offer when the list changes shape under it", () => {
		const doc = core.Document.parse(
			['~~~', '$quill: undo_list@1.0.0', 'lines:', '  - one', '  - two', '~~~', ''].join('\n')
		);
		const { target } = mountEditor(quillFromYaml(CAPPED), doc);
		const lines = field(target, 'Lines');
		lines.querySelector<HTMLButtonElement>('.qm-remove')!.click();
		flushSync();
		expect(toast(target)).not.toBeNull();

		lines.querySelector<HTMLButtonElement>('.qm-add-el')!.click();
		flushSync();
		expect(toast(target)).toBeNull();
		expect(doc.toMarkdown()).not.toContain('- one');
	});
});

describe('removedCards', () => {
	it('puts a card back under the card it stood below, wherever that card is now', () => {
		const r = removedCards<string>();
		const gone = r.remove('b', 'B', ['a', 'b', 'c'], 1);
		expect(r.place(gone, ['x', 'c', 'a'])).toBe(3);
	});

	it('renames a restored card in the removals that named it', () => {
		const r = removedCards<string>();
		const b = r.remove('b', 'B', ['a', 'b', 'c'], 1);
		const c = r.remove('c', 'C', ['a', 'c'], 1);
		const a = r.remove('a', 'A', ['a'], 0);
		r.restored(a, 'a2');
		expect(c.above).toBe('a2');
		expect(r.place(c, ['a2'])).toBe(1);
		r.restored(c, 'c2');
		expect(b.below).toBe('c2');
		expect(r.place(b, ['a2', 'c2'])).toBe(1);
	});
});
