// @vitest-environment jsdom
// A card added or taken out as a review item: drawn where it would stand, stepped through with the
// rest, written by the editor when accepted, and taken back by ⌘Z.
import { describe, it, expect, afterEach } from 'vitest';
import type { Document } from '@quillmark/wasm';
import type { ReviewItem } from '$lib/visual';
import { proposalsBetween } from '$lib/visual/proposals';
import { cut, example } from '../helpers/fixtures.js';
import {
	leaf,
	paste,
	press,
	reviewExample,
	settle,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['columns'], ['section', 'note', 'signoff', 'figure', 'credits']);

afterEach(unmountAll);

const mod = { ctrlKey: true };
const kinds = (doc: Document) => Array.from({ length: doc.cardCount }, (_, i) => doc.card(i).kind);

/** The items an answer makes that adds a note after the second card and takes out the fourth. */
function cardItems(doc: Document, edit?: (answer: Document) => void): ReviewItem[] {
	const answer = doc.clone();
	if (edit) edit(answer);
	else {
		q.writer(answer).addCard('note', {}, 'A note the writer adds.', 2);
		answer.removeCard(4);
	}
	let n = 0;
	return proposalsBetween(q, doc, answer, () => `c${n++}`).items;
}

const mount = (items: (doc: Document) => ReviewItem[]) => reviewExample(q, items);

describe('a proposed card', () => {
	it('is written by the editor when accepted, and ⌘Z takes it back and reopens it', async () => {
		const r = mount((doc) => cardItems(doc));
		await settle();
		const before = kinds(r.doc);
		expect(r.editor.answerReview(['c0'], 'accept')).toEqual(['c0']);
		await settle();
		const added = r.doc.card(2);
		expect(added.kind).toBe('note');
		expect(r.events).toEqual([{ id: 'c0', action: 'accept' }]);
		expect(r.changes.at(-1)).toMatchObject({ source: 'structure', op: { op: 'insert', at: 2 } });
		expect(r.target.querySelector('[data-qm-review="c0"]')).toBeNull();

		press(document.body, 'z', mod);
		await settle();
		expect(kinds(r.doc)).toEqual(before);
		expect(r.events.at(-1)).toEqual({ id: 'c0', action: 'reopen' });
		expect(r.target.querySelector('[data-qm-review="c0"]')).not.toBeNull();
	});

	it('previews each field it fills by name, and names a removal in the header of the card it takes out', async () => {
		const r = mount((doc) =>
			cardItems(doc, (answer) => {
				q.writer(answer).addCard('note', { label: 'Aside' }, 'A note the writer adds.', 2);
				answer.removeCard(4);
			})
		);
		await settle();
		const add = r.target.querySelector<HTMLElement>('.qm-review-card-add[data-qm-review="c0"]')!;
		const values = [...add.querySelectorAll('dd')].map((dd) => dd.textContent);
		expect(values).toContain('Aside');
		expect(add.querySelectorAll('dt')).toHaveLength(values.length);
		const removal = r.target.querySelector<HTMLElement>('.qm-review-card-remove.qm-review-on')!;
		expect(removal.querySelector('.qm-card-header')?.textContent).toContain(
			removal.getAttribute('aria-label')
		);
	});

	it('takes its card out when its removal is accepted, and ⌘Z puts it back where it stood', async () => {
		const r = mount((doc) => cardItems(doc));
		await settle();
		const before = r.doc.toMarkdown();
		r.editor.answerReview(['c1'], 'accept');
		await settle();
		expect(r.doc.cardCount).toBe(example(q).cardCount - 1);
		expect(r.changes.at(-1)).toMatchObject({ op: { op: 'remove', at: 3 } });

		press(document.body, 'z', mod);
		await settle();
		expect(r.doc.toMarkdown()).toBe(before);
		expect(r.events.at(-1)).toEqual({ id: 'c1', action: 'reopen' });
		expect(r.drawn.at(-1)?.open).toContain('c1');
	});
});

describe('a removal of a card the reader writes in', () => {
	const removal = (target: HTMLElement) =>
		target.querySelector<HTMLElement>('.qm-review-card-remove.qm-review-on')!;

	it('is outdated by writing in its body, so Accept All keeps the card and what was written', async () => {
		const r = mount((doc) => cardItems(doc));
		await settle();
		expect(r.drawn.at(-1)?.outdated).toEqual([]);
		const body = [...removal(r.target).querySelectorAll<HTMLElement>('.ProseMirror')].at(-1)!;
		paste(leaf(body), 'Written under the removal.');
		await settle();
		expect(r.drawn.at(-1)?.outdated).toEqual(['c1']);

		expect(r.editor.answerReview('all', 'accept')).toEqual(['c0']);
		await settle();
		expect(r.doc.cardCount).toBe(example(q).cardCount + 1);
		expect(r.doc.toMarkdown()).toContain('Written under the removal.');
		expect(r.drawn.at(-1)).toMatchObject({ open: ['c1'], outdated: ['c1'] });
	});
});
