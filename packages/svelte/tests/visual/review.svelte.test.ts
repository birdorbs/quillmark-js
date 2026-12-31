// @vitest-environment jsdom
// Review on the surface: a host's list drawn where each item is, answered on the one answer card
// or by the review keys, a proposal taken as the editor's own edit, and every answer handed back
// as an event.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import type { ReviewItem } from '$lib/visual';
import { cut } from '../helpers/fixtures.js';
import {
	openField,
	press,
	settle,
	reviewExample,
	unmountAll,
	type Reviewed
} from '../helpers/surface.svelte.js';

const q = cut(['subtitle', 'columns', 'draft_watermark'], ['note']);

afterEach(unmountAll);
/** One of the answer card's two buttons. */
const answer = (target: HTMLElement, action: 'accept' | 'dismiss') =>
	target.querySelector<HTMLButtonElement>(`.qm-review-card .qm-review-card-${action}`)!;
const mod = { ctrlKey: true };
const documentCard = q.schema.document;
const review = (items: (doc: Document) => ReviewItem[]) => reviewExample(q, items);

describe('a proposed field value', () => {
	const proposed =
		(after: unknown) =>
		(doc: Document): ReviewItem[] => [{ id: 'r1', field: doc.pathFor('columns'), after }];

	it('strikes the number its control holds and tints the one that would come, writing nothing', async () => {
		const r = review(proposed(2));
		const columns = openField(r.target, documentCard, 'columns');
		const input = columns.querySelector<HTMLInputElement>('.qm-field-control input')!;
		const held = input.value;
		const drawn = columns.querySelector('.qm-number-review')!;
		expect(drawn.querySelector('del')?.textContent).toBe(held);
		expect(drawn.querySelector('ins')?.textContent).toBe('2');
		expect(drawn.querySelector('ins')?.getAttribute('data-qm-review')).toBe('r1');
		expect(columns.querySelector('[data-qm-proposed]')).toBeNull();
		await settle();
		expect(r.target.querySelector('.qm-review-card')?.textContent).not.toContain('2');
		expect(r.doc.getStored('columns')).toBeUndefined();
	});

	it('is written down the field lane when taken, and ⌘Z writes back what it replaced', async () => {
		const r = review(proposed(2));
		await settle();
		answer(r.target, 'accept').click();
		flushSync();
		expect(r.doc.getStored('columns')).toBe(2);
		expect(r.changes.map((c) => c.source)).toEqual(['field']);
		expect(r.events).toEqual([{ id: 'r1', action: 'accept' }]);
		expect(r.target.querySelector('[data-qm-review~="r1"]')).toBeNull();
		expect(r.target.querySelector('.qm-toast')).toBeNull();

		press(document.body, 'z', mod);
		await settle();
		expect(r.doc.getStored('columns')).toBeUndefined();
		expect(r.events.at(-1)).toEqual({ id: 'r1', action: 'reopen' });
	});

	it('stands, unanswered, where the field’s writer refuses it', () => {
		const r = review(proposed('several'));
		expect(r.editor.answerReview(['r1'], 'accept')).toEqual([]);
		flushSync();
		expect(r.events).toEqual([]);
		expect(r.errors.map((e) => e.code)).toEqual(['commit-refused']);
		expect(r.target.querySelector('[data-qm-review~="r1"]')).not.toBeNull();
	});
});

describe('an item in a closed group', () => {
	const items = (doc: Document): ReviewItem[] => [
		{ id: 'r1', field: doc.pathFor('columns'), after: 2 }
	];
	const marked = (r: Reviewed) =>
		[...r.target.querySelectorAll('.qm-flag-reviewed')].map((flag) =>
			flag.closest('.qm-group-header')!.getAttribute('aria-expanded')
		);

	it('marks the header that opens it, and is brought to the reader by its id, lit', async () => {
		const r = review(items);
		expect(marked(r)).toEqual(['false']);
		expect(await r.editor.revealReview('r1')).toBe(true);
		flushSync();
		expect(marked(r)).toEqual([]);
		expect(r.lit.at(-1)).toBe('r1');
		expect(await r.editor.revealReview('nowhere')).toBe(false);
	});
});

describe('a removed card’s step', () => {
	it('leaves a removed card the key’s once an answer given over it is taken back', () => {
		const r = review((doc) => [{ id: 'r1', field: doc.pathFor('columns'), after: 2 }]);
		const before = r.doc.toMarkdown();
		r.target.querySelector<HTMLButtonElement>('.qm-card-delete')!.click();
		flushSync();
		const without = r.doc.toMarkdown();
		r.editor.answerReview(['r1'], 'accept');
		flushSync();
		press(document.body, 'z', mod);
		flushSync();
		expect(r.doc.toMarkdown()).toBe(without);
		press(document.body, 'z', mod);
		flushSync();
		expect(r.doc.toMarkdown()).toBe(before);
	});
});
