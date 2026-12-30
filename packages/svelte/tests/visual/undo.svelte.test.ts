// @vitest-environment jsdom
// A removal is offered back on a toast: the card or row returns where it left, with what it
// held, and the document reads as it did before the removal. The toast is for a host that draws
// no undo of its own.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { core, cut, quillFromYaml, example } from '../helpers/fixtures.js';
import { field, leaf, mountEditor, press, settle, unmountAll } from '../helpers/surface.svelte.js';
import { NOTICE_MS } from '$lib/visual/undo.svelte';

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
		vi.advanceTimersByTime(NOTICE_MS + 1);
		flushSync();
		expect(toast(target)).not.toBeNull();
		toast(target)!.dispatchEvent(new Event('pointerleave'));
		vi.advanceTimersByTime(NOTICE_MS + 1);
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
