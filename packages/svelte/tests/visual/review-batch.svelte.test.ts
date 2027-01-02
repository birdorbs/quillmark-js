// @vitest-environment jsdom
// Review as a batch: what the editor draws of the host's list and why not, answers given by the
// host's call, the one current change every answer moves on from, and the steps and keys that walk
// the list wherever the focus is.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { FIELD_KEYS, REVIEW_KEYS } from '$lib/core/codec';
import type { ReviewItem } from '$lib/visual';
import { core, cut, example } from '../helpers/fixtures.js';
import {
	chord,
	chordInit,
	press,
	settle,
	mountEditor,
	mountReview,
	reviewExample,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['abstract', 'columns', 'contact']);

afterEach(unmountAll);

const batch = (items: (doc: Document) => ReviewItem[], body?: string) =>
	reviewExample(q, items, (doc) => {
		if (body !== undefined) doc.replace({}, core.importMarkdown(body).content);
	});

/** A focused element beside the editor, as a host's chat input is. */
function outside<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	set: (el: HTMLElementTagNameMap[K]) => void = () => {}
): HTMLElementTagNameMap[K] {
	const el = document.createElement(tag);
	set(el);
	document.body.append(el);
	el.focus();
	return el;
}

/** The `n`th block of a rich text field, or of the body: its path and its id. */
function block(doc: Document, field?: string, n = 0): { field: string; id: string } {
	const addr = field ? { field } : {};
	return { field: doc.pathFor(addr), id: doc.blocks(addr)[n].id };
}
/** A proposal rewriting the `n`th block of a rich text field, or of the body, to `after`. */
function over(doc: Document, id: string, after: string, field?: string, n = 0): ReviewItem {
	const at = block(doc, field, n);
	return { id, field: at.field, replace: [at.id], after };
}

const spread = (doc: Document): ReviewItem[] => [
	over(doc, 'body', 'A body line, proposed.'),
	{ id: 'cols', field: doc.pathFor('columns'), after: 2 },
	over(doc, 'abs', 'An abstract, proposed.', 'abstract')
];

describe('the drawn report', () => {
	it('says why each item it does not draw is not drawn', async () => {
		const r = batch((doc) => {
			const first = doc.blocks({})[0].markdown;
			return [
				{
					id: 'nowhere',
					field: doc.pathFor({}),
					replace: ['gone'],
					after: 'Anything.'
				},
				{
					id: 'inside',
					field: `${doc.pathFor('contact')}.no_such_cell`,
					after: 'a@b.c'
				},
				{ id: 'unknown', field: 'document.no_such_field', after: 1 },
				{ id: 'first', field: doc.pathFor('columns'), after: 2 },
				{ id: 'second', field: doc.pathFor('columns'), after: 3 },
				over(doc, 'same', first)
			];
		});
		await settle();
		expect(r.drawn.at(-1)).toEqual({
			open: ['first'],
			outdated: [],
			undrawn: [
				{ id: 'nowhere', reason: 'block' },
				{ id: 'inside', reason: 'field' },
				{ id: 'unknown', reason: 'field' },
				{ id: 'second', reason: 'taken' },
				{ id: 'same', reason: 'applied' }
			]
		});
		expect(await r.editor.revealReview('same')).toBe(false);
	});
});

describe('answering by the host', () => {
	it('answers every item drawn, one event each, and leaves the focus where it was', async () => {
		const r = batch((doc) => [
			over(doc, 'p1', 'The first, proposed.'),
			over(doc, 'p2', 'The second, proposed.', undefined, 1),
			{ id: 'cols', field: doc.pathFor('columns'), after: 2 }
		]);
		await settle();
		const beside = outside('button');
		const answered = r.editor.answerReview('all', 'accept');
		flushSync();
		expect([...answered].sort()).toEqual(['cols', 'p1', 'p2']);
		expect(r.events.map((e) => e.action)).toEqual(['accept', 'accept', 'accept']);
		expect(r.doc.documentCard.body.text).toContain('The first, proposed.');
		expect(r.doc.documentCard.body.text).toContain('The second, proposed.');
		expect(r.doc.getStored('columns')).toBe(2);
		expect(document.activeElement).toBe(beside);
		beside.remove();
	});
});

describe('the review bar', () => {
	it('stands in the box the host names while a change is open, steps with the focus left where it was, and answers them all', async () => {
		const box = outside('div');
		const input = outside('input');
		const doc = example(q);
		const r = mountReview(q, doc, spread(doc), (quill, d, extra) =>
			mountEditor(quill, d, { ...extra, reviewBar: () => box })
		);
		await settle();
		const order = r.drawn.at(-1)!.open;
		const buttons = () => [...box.querySelectorAll('button')];
		expect(buttons()).toHaveLength(4);
		buttons()[1].click();
		await settle();
		expect(r.lit.at(-1)).toBe(order[1]);
		expect(document.activeElement).toBe(input);
		buttons()[3].click();
		await settle();
		expect(r.events.map((e) => e.action)).toEqual(order.map(() => 'accept'));
		expect(box.childElementCount).toBe(0);
		box.remove();
		input.remove();
	});

	it("answers them all by its key, drops the steps for one change, and says the host's note", async () => {
		const box = outside('div');
		const doc = example(q);
		const r = mountReview(q, doc, spread(doc), (quill, d, extra) =>
			mountEditor(quill, d, { ...extra, reviewBar: () => box, reviewNote: 'Aviary Ledger' })
		);
		await settle();
		const order = r.drawn.at(-1)!.open;
		expect(box.textContent).toContain('Aviary Ledger');
		r.editor.answerReview(order.slice(1), 'dismiss');
		await settle();
		expect(box.querySelectorAll('.qm-icon-btn')).toHaveLength(0);
		chord(document.body, REVIEW_KEYS.acceptAll);
		await settle();
		expect(r.events.at(-1)).toEqual({ id: order[0], action: 'accept' });
		expect(box.childElementCount).toBe(0);
		box.remove();
	});
});

describe('the current change', () => {
	it('is the first drawn as a review starts, and steps walk the rest in page order, round from the end', async () => {
		const r = batch(spread);
		await settle();
		const { open: order } = r.drawn.at(-1)!;
		expect(r.lit.at(-1)).toBe(order[0]);
		const walked: (string | undefined)[] = [];
		for (let i = 0; i < order.length; i++)
			walked.push(await r.editor.stepReview(1, { focus: false }));
		expect(walked).toEqual([...order.slice(1), order[0]]);
		expect(await r.editor.stepReview(-1, { focus: false })).toBe(order.at(-1));
	});

	it('moves on to the next open one after every answer, by key, by the card and by the host', async () => {
		const r = batch(spread);
		await settle();
		const order = r.drawn.at(-1)!.open;
		chord(document.body, REVIEW_KEYS.dismiss);
		expect(r.events).toEqual([{ id: order[0], action: 'dismiss' }]);
		expect(r.lit.at(-1)).toBe(order[1]);
		r.target.querySelector<HTMLButtonElement>('.qm-review-card-accept')!.click();
		flushSync();
		expect(r.events.at(-1)).toEqual({ id: order[1], action: 'accept' });
		expect(r.lit.at(-1)).toBe(order[2]);
		await settle();
		expect(r.editor.answerReview([order[2]], 'dismiss')).toEqual([order[2]]);
		await settle();
		expect(r.lit.at(-1)).toBeUndefined();
	});

	it('is answered and stepped by the keys wherever the focus is, but in a text box outside the editor', async () => {
		const r = batch(spread);
		await settle();
		const order = r.drawn.at(-1)!.open;
		const root = r.target.querySelector<HTMLElement>('.qm-editor')!;
		chord(root, REVIEW_KEYS.next);
		await settle();
		expect(r.lit.at(-1)).toBe(order[1]);

		const button = outside('button');
		chord(button, REVIEW_KEYS.previous);
		await settle();
		expect(r.lit.at(-1)).toBe(order[0]);
		expect(document.activeElement).toBe(button);
		chord(button, REVIEW_KEYS.dismiss);
		expect(r.events).toEqual([{ id: order[0], action: 'dismiss' }]);
		button.remove();

		const input = outside('input');
		chord(input, REVIEW_KEYS.accept);
		chord(input, REVIEW_KEYS.next);
		await settle();
		expect(r.events).toHaveLength(1);
		expect(r.lit.at(-1)).toBe(order[1]);
		input.remove();
	});

	it('brings the card typing put aside back on the first accept in the leaf, its hint rung, and answers on the next', async () => {
		const r = batch(spread);
		await settle();
		const order = r.drawn.at(-1)!.open;
		const body = r.target.querySelector<HTMLElement>('.qm-card .ProseMirror')!;
		const asked = () => r.target.querySelector('.qm-review-card-asked');
		press(body, 'a');
		chord(body, REVIEW_KEYS.accept);
		expect(r.events).toEqual([]);
		expect(asked()?.matches('.qm-review-card-accept kbd')).toBe(true);
		chord(body, REVIEW_KEYS.accept);
		expect(r.events).toEqual([{ id: order[0], action: 'accept' }]);
		expect(asked()).toBeNull();
	});
});

describe('the answer keys at their edges', () => {
	it('hears a text box the host marks as yielding the keys it names, and neither any other editable nor a modal', async () => {
		const r = batch(spread);
		await settle();
		const order = r.drawn.at(-1)!.open;

		const plain = outside('div', (el) => el.setAttribute('contenteditable', 'plaintext-only'));
		chord(plain, REVIEW_KEYS.accept);
		const dialog = outside('div', (el) => el.setAttribute('aria-modal', 'true'));
		const inModal = document.createElement('button');
		dialog.append(inModal);
		chord(inModal, REVIEW_KEYS.accept);
		chord(document.body, REVIEW_KEYS.accept);
		expect(r.events).toEqual([]);
		plain.remove();
		dialog.remove();

		const prompt = outside('textarea', (el) => el.setAttribute('data-qm-review-keys', ''));
		chord(prompt, REVIEW_KEYS.accept);
		expect(r.events).toEqual([{ id: order[0], action: 'accept' }]);
		expect(document.activeElement).toBe(prompt);
		prompt.remove();

		const draft = outside('textarea', (el) => el.setAttribute('data-qm-review-keys', 'accept'));
		chord(draft, REVIEW_KEYS.dismiss);
		expect(r.events).toHaveLength(1);
		chord(draft, REVIEW_KEYS.accept);
		expect(r.events.at(-1)).toEqual({ id: order[1], action: 'accept' });
		draft.remove();
	});

	it('answers once for a held accept, and lets no repeat through to a task item’s tick', async () => {
		const r = batch(
			(doc) => [
				over(doc, 'r1', '- [ ] the quick red fox'),
				over(doc, 'r2', '- [ ] a third task', undefined, 1)
			],
			'- [ ] the quick brown fox\n\n- [ ] a second task'
		);
		await settle();
		const body = r.target.querySelector<HTMLElement>('.qm-card .ProseMirror')!;
		chord(body, REVIEW_KEYS.accept);
		const repeat = new KeyboardEvent('keydown', {
			...chordInit(REVIEW_KEYS.accept),
			bubbles: true,
			cancelable: true,
			repeat: true
		});
		body.dispatchEvent(repeat);
		flushSync();
		expect(r.events).toEqual([{ id: 'r1', action: 'accept' }]);
		expect(r.lit.at(-1)).toBe('r2');
		expect(repeat.defaultPrevented).toBe(true);

		chord(body, REVIEW_KEYS.accept);
		const after = new KeyboardEvent('keydown', {
			...chordInit(REVIEW_KEYS.accept),
			bubbles: true,
			cancelable: true,
			repeat: true
		});
		body.dispatchEvent(after);
		flushSync();
		expect(r.events.map((e) => e.id)).toEqual(['r1', 'r2']);
		expect(after.defaultPrevented).toBe(true);
		expect(r.doc.toMarkdown()).not.toContain('[x]');
	});

	it('answers and steps on the card by the review’s keys alone', async () => {
		const r = batch(spread);
		await settle();
		const order = r.drawn.at(-1)!.open;
		const card = r.target.querySelector<HTMLElement>('.qm-review-card')!;
		const accept = card.querySelector<HTMLElement>('.qm-review-card-accept')!;
		accept.focus();

		for (const key of ['Backspace', 'Delete', 'ArrowDown', 'ArrowUp']) press(accept, key);
		await settle();
		expect(r.events).toEqual([]);
		expect(r.lit.at(-1)).toBe(order[0]);

		chord(accept, REVIEW_KEYS.dismiss);
		await settle();
		expect(r.events).toEqual([{ id: order[0], action: 'dismiss' }]);
		expect(card.contains(document.activeElement)).toBe(true);
	});

	it('brings the card typing put aside back on Alt-F10, so the next accept answers', async () => {
		const r = batch(spread);
		await settle();
		const order = r.drawn.at(-1)!.open;
		const body = r.target.querySelector<HTMLElement>('.qm-card .ProseMirror')!;
		press(body, 'a');
		chord(body, FIELD_KEYS.formatBar);
		await settle();
		chord(body, REVIEW_KEYS.accept);
		expect(r.events).toEqual([{ id: order[0], action: 'accept' }]);
	});
});
