// @vitest-environment jsdom
// The review state without an editor: where the card items draw, what an answer takes off, the
// answer journal, batches, and where a nested proposal lands.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import type { Card } from '@quillmark/wasm';
import { locate, type FieldProposal } from '$lib/visual/review';
import { createReview } from '$lib/visual/review.svelte';
import { createStructuralUndo } from '$lib/visual/undo.svelte';
import type { ReviewAction } from '$lib/core/codec';
import type { ReviewItem } from '$lib/visual';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

// Two proposals in the body's leaf, and one under the title's control.
const ITEMS: ReviewItem[] = [
	{ id: 'first', field: 'document.body', replace: ['b0'], after: 'Now.' },
	{ id: 'title', field: 'document.title', before: 'Old', after: 'New' },
	{ id: 'proposal', field: 'document.body', insert: 'end', after: 'New.' }
];

function store(
	refuse = false,
	cards: { listed: string[]; live: string[] } = { listed: [], live: [] }
) {
	let items = $state<ReviewItem[]>(ITEMS);
	let live = $state(cards.live);
	const answers: [string, ReviewAction][] = [];
	const answered: [string, (readonly string[])?][] = [];
	const undone: string[] = [];
	const undo = createStructuralUndo();
	const review = createReview({
		items: () => items,
		keyFor: (path) => path,
		exact: () => true,
		leafFor: (path) => path,
		valueAt: () => undefined,
		nested: () => undefined,
		layout: () => [
			{ key: 'document', leaves: [{ key: 'document.title' }, { key: 'document.body' }] }
		],
		listedCards: () => cards.listed,
		liveCards: () => live,
		cardFor: () => undefined,
		undo,
		answer(id, item, action) {
			answers.push([id, action]);
			if (refuse) return false;
			if (action === 'reopen') return true;
			return () => {
				undone.push(id);
				review.heard(id, 'reopen', item && 'field' in item ? item.field : '');
			};
		},
		answerProse(key, id, action) {
			review.heard(id, action, key);
			return !refuse;
		},
		answered: (id, order) => answered.push(order ? [id, order] : [id])
	});
	review.drew('document.body', { ids: ['first', 'proposal'], outdated: [], undrawn: [] });
	return {
		review,
		answers,
		answered,
		undone,
		undo,
		list: (next: ReviewItem[]) => (items = next),
		cards: (next: string[]) => (live = next)
	};
}

describe('the card items', () => {
	const card = (kind: string): Card => ({ kind, payloadItems: [], body: {} as Card['body'] });
	const CARDS: ReviewItem[] = [
		{ id: 'add-a', add: card('a'), after: 0 },
		{ id: 'add-b', add: card('b'), after: 0 },
		{ id: 'head', add: card('c') },
		{ id: 'gone', add: card('d'), after: 1 },
		{ id: 'take', remove: 0 },
		{ id: 'taken', remove: 1 }
	];

	it('draw after the card they name in list order, at the head, or last where it is gone', () => {
		const { review, list } = store(false, { listed: ['k0', 'k1'], live: ['k0'] });
		list(CARDS);
		const adds = review.cards.adds;
		expect(adds.get('k0')?.map((a) => a.id)).toEqual(['add-a', 'add-b']);
		expect(adds.get('head')?.map((a) => a.id)).toEqual(['head']);
		expect(adds.get('end')?.map((a) => a.id)).toEqual(['gone']);
		expect(review.cards.removes.get('k0')?.id).toBe('take');
		expect(review.fieldUndrawn).toEqual([{ id: 'taken', reason: 'applied' }]);
	});

	it('stand after the card an earlier one of their place wrote, so a run keeps its order', () => {
		const { review, list, cards } = store(false, { listed: ['k0'], live: ['k0'] });
		list(CARDS.slice(0, 2));
		review.act('add-a', 'accept');
		review.wrote('add-a', 'k-a');
		cards(['k0', 'k-a']);
		expect(review.cards.adds.get('k-a')?.map((a) => a.id)).toEqual(['add-b']);
		review.wrote('add-a', undefined);
		expect(review.cards.adds.get('k0')?.map((a) => a.id)).toEqual(['add-b']);
	});

	it('outdate a removal by the reader writing in its card, until a list is set anew', () => {
		const { review, list } = store(false, { listed: ['k0', 'k1'], live: ['k0', 'k1'] });
		list(CARDS.slice(4, 5));
		review.edited('k1');
		expect([...review.fieldOutdated]).toEqual([]);
		review.writing(true);
		review.edited('k0');
		review.writing(false);
		expect([...review.fieldOutdated]).toEqual([]);
		review.edited('k0');
		expect([...review.fieldOutdated]).toEqual(['take']);
		list(CARDS.slice(4, 5).map((item) => ({ ...item })));
		expect([...review.fieldOutdated]).toEqual([]);
	});
});

describe('an answer', () => {
	it('takes the item off what is drawn until a list arrives without it', () => {
		const { review, answers, list } = store();
		review.act('proposal', 'dismiss');
		review.act('title', 'accept');
		expect(answers).toEqual([
			['proposal', 'dismiss'],
			['title', 'accept']
		]);
		expect(review.textAt('document.body').map((item) => item.id)).toEqual(['first']);
		expect(review.at('document.title')).toEqual({});

		list([...ITEMS]);
		expect(review.textAt('document.body').map((item) => item.id)).toEqual(['first']);
		list(ITEMS.slice(0, 2));
		expect(review.textAt('document.body').map((item) => item.id)).toEqual(['first']);
		list(ITEMS);
		expect(review.textAt('document.body').map((item) => item.id)).toEqual(['first', 'proposal']);
	});
});

describe('the report', () => {
	// The title's field holds nothing here, so its proposal's `before` is not what it holds.
	it('lists the open items in the page’s order, with no editor mounted', () => {
		const { review } = store();
		expect(review.order).toEqual(['title', 'first', 'proposal']);
		expect(review.report).toEqual({ open: review.order, outdated: ['title'], undrawn: [] });
	});
});

describe('the answer journal', () => {
	it('ends at an edit that is no answer’s, and not at an answer’s own write', () => {
		const { review, undone, undo } = store();
		review.act('title', 'accept');
		review.writing(true);
		review.settled();
		review.writing(false);
		review.act('first', 'dismiss');
		review.settled();
		expect(undo.take()).toBe(false);
		expect(undone).toEqual([]);
	});

	it('starts over once another step has taken the key', () => {
		const { review, undone, undo } = store();
		review.act('title', 'accept');
		undo.offer('', () => undefined);
		review.act('first', 'dismiss');
		expect(undo.take()).toBe(true);
		expect(undo.take()).toBe(false);
		expect(undone).toEqual(['first']);
	});
});

describe('a batch of answers', () => {
	it('answers in the page’s order, and is taken back whole, last answer first', () => {
		const { review, answers, undone, undo } = store();
		expect(review.answer(['proposal', 'title'], 'dismiss')).toEqual(['title', 'proposal']);
		expect(answers).toEqual([
			['title', 'dismiss'],
			['proposal', 'dismiss']
		]);
		expect(undo.take()).toBe(true);
		expect(undone).toEqual(['proposal', 'title']);
		expect(review.items).toEqual(ITEMS);
		expect(undo.take()).toBe(false);
	});

	it('leaves the outdated items open when every item is accepted, and takes them when dismissed', () => {
		const { review } = store();
		const { outdated } = review.report;
		expect(outdated.length).toBeGreaterThan(0);
		const accepted = review.answer('all', 'accept');
		expect(accepted.length).toBeGreaterThan(0);
		expect(review.items.map((item) => item.id)).toEqual(outdated);
		expect(review.answer('all', 'dismiss')).toEqual(outdated);
		expect(review.items).toEqual([]);
	});
});

const proposal = (before?: unknown): FieldProposal =>
	before === undefined
		? { id: 'p', field: 'document.list[0]' }
		: { id: 'p', field: 'document.list[0]', before };

describe('a member a proposal read', () => {
	it('is found at its index, else at the nearest index holding it', () => {
		expect(locate(['a', 'b', 'c'], [1], proposal('b'), new Set())).toEqual({
			steps: [1],
			found: true
		});
		expect(locate(['b', 'c'], [1], proposal('b'), new Set())).toEqual({ steps: [0], found: true });
		expect(locate(['a', 'c'], [1], proposal('b'), new Set()).found).toBe(false);
	});

	it('is not one another proposal of the list already holds', () => {
		const claimed = new Set<string>();
		expect(locate(['x', 'x'], [0], proposal('x'), claimed).steps).toEqual([0]);
		expect(locate(['x', 'x'], [0], proposal('x'), claimed).steps).toEqual([1]);
	});
});
