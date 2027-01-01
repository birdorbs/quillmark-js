// @vitest-environment jsdom
// A removal is offered back on a toast: the card or row returns where it left, with what it
// held, and the document reads as it did before the removal. A host that draws an undo of its own
// gets a card's toast and no row's.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { core, cut, quillFromYaml, example } from '../helpers/fixtures.js';
import {
	field,
	leaf,
	mountEditor,
	press,
	removeRow,
	settle,
	unmountAll,
	deleteCard
} from '../helpers/surface.svelte.js';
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

describe('structural undo', () => {
	it('puts a deleted card back where it was, holding what it held', async () => {
		const doc = example(q);
		const before = doc.toMarkdown();
		const { target } = mountEditor(q, doc);
		const seeded = slots(target).length;
		expect(target.querySelector('.qm-toast-slot')?.getAttribute('role')).toBe('status');

		deleteCard(slots(target)[0]);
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
		deleteCard(slots(target)[0]);
		flushSync();
		press(document.body, 'z', { metaKey: true });
		flushSync();
		expect(doc.toMarkdown()).toBe(before);

		// So does a leaf's, the removal being the last thing that happened.
		deleteCard(slots(target)[0]);
		flushSync();
		const title = leaf(target.querySelector<HTMLElement>('.qm-card-header')!);
		press(title, 'z', { ctrlKey: true });
		flushSync();
		expect(doc.toMarkdown()).toBe(before);

		deleteCard(slots(target)[0]);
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

	it('says a card went where the host draws undo too, and leaves a row to it', () => {
		vi.useFakeTimers();
		vi.stubGlobal('matchMedia', () => ({ matches: true }));
		const onHistory = () => {};
		const cards = mountEditor(q, example(q), { onHistory }).target;
		deleteCard(slots(cards)[0]);
		flushSync();
		expect(toast(cards)).not.toBeNull();
		vi.advanceTimersByTime(NOTICE_MS + 1);
		flushSync();
		expect(toast(cards)).toBeNull();

		const doc = core.Document.parse(
			['~~~', '$quill: undo_list@1.0.0', 'lines:', '  - one', '~~~', ''].join('\n')
		);
		const list = mountEditor(quillFromYaml(LIST), doc, { onHistory }).target;
		removeRow(field(list, 'Lines'), 0);
		flushSync();
		expect(toast(list)).toBeNull();
	});

	it('puts a removed row back', () => {
		const doc = core.Document.parse(
			['~~~', '$quill: undo_list@1.0.0', 'lines:', '  - one', '  - two', '~~~', ''].join('\n')
		);
		const before = doc.toMarkdown();
		const { target } = mountEditor(quillFromYaml(LIST), doc);

		removeRow(field(target, 'Lines'), 0);
		flushSync();
		expect(doc.toMarkdown()).not.toContain('- one');
		expect(toast(target)?.textContent).toContain('one');

		undoButton(target).click();
		flushSync();
		expect(doc.toMarkdown()).toBe(before);
	});
});
