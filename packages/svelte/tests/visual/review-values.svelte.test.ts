// @vitest-environment jsdom
// Every control under a proposal shows what Accept would write, and a commit on a control that
// shows one value answers the proposal on it.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import type { ReviewItem } from '$lib/visual';
import { proposalsBetween } from '$lib/visual';
import { DEFAULT_VISUAL_STRINGS as words } from '$lib/visual/strings';
import { humanize } from '$lib/visual/structure';
import { cut, example } from '../helpers/fixtures.js';
import {
	activeView,
	drawnOf,
	mountInner,
	mountReview,
	openField,
	press,
	settle,
	trigger,
	type InnerRef,
	type Reviewed,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut([
	'title',
	'subtitle',
	'columns',
	'accent',
	'issued',
	'draft_watermark',
	'status',
	'distribution',
	'errata'
]);

afterEach(unmountAll);

const documentCard = q.schema.document;

function review(items: (doc: Document) => ReviewItem[], seed?: (doc: Document) => void) {
	const doc = example(q);
	seed?.(doc);
	return mountReview(q, doc, items(doc), mountInner);
}

const text = (value: unknown): unknown => (value as { text?: string } | undefined)?.text ?? value;
const undo = (r: Reviewed<InnerRef>): void => {
	press(r.target.querySelector<HTMLElement>('.qm-editor') ?? document.body, 'z', { ctrlKey: true });
	flushSync();
};

describe('a line of words under a proposal', () => {
	const subtitle = (doc: Document): ReviewItem[] => [
		{
			id: 'sub',
			field: doc.pathFor('subtitle'),
			before: 'Birdorbs Paper Company, for new hires',
			after: 'Birdorbs Paper Company, for all new hires'
		}
	];

	it('leaves the reader’s typing beside it unstruck, and Accept keeps both', async () => {
		const r = review(subtitle);
		await settle();
		await r.editor.focusField('document.subtitle');
		const view = activeView(r.editor);
		view.dispatch(view.state.tr.insertText(', in print', view.state.doc.content.size - 1));
		flushSync();
		await settle();
		const field = openField(r.target, documentCard, 'subtitle');
		expect(drawnOf(field, 'sub')).toEqual(['', 'all ']);
		expect(r.drawn.at(-1)?.outdated).toEqual([]);
		r.editor.answerReview(['sub'], 'accept');
		flushSync();
		expect(text(r.doc.getStored('subtitle'))).toBe(
			'Birdorbs Paper Company, for all new hires, in print'
		);
	});

	it('is outdated where the reader rewrote the words it rewrites, and Accept writes it whole', async () => {
		const r = review((doc) => [
			{
				id: 'sub',
				field: doc.pathFor('subtitle'),
				before: 'Birdorbs Paper Company, for new hires',
				after: 'A revised document'
			}
		]);
		await settle();
		await r.editor.focusField('document.subtitle');
		const view = activeView(r.editor);
		view.dispatch(view.state.tr.insertText('ref', 3, 12));
		flushSync();
		await settle();
		expect(r.drawn.at(-1)?.outdated).toEqual(['sub']);
		expect(r.target.querySelector('.qm-review-card')?.textContent).toContain(words.reviewReplaces);
		r.editor.answerReview(['sub'], 'accept');
		flushSync();
		expect(text(r.doc.getStored('subtitle'))).toBe('A revised document');
	});
});

describe('a control that shows one value', () => {
	const watermark = (doc: Document): ReviewItem[] => [
		{ id: 'wm', field: doc.pathFor('draft_watermark'), after: true }
	];

	it('answers a switch’s proposal with a press: the other state written and the proposal dismissed, ⌘Z bringing both back', async () => {
		const r = review(watermark);
		await settle();
		const field = openField(r.target, documentCard, 'draft_watermark');
		const sw = () => field.querySelector<HTMLElement>('[role="switch"]')!;
		expect(sw().getAttribute('aria-checked')).toBe('true');
		sw().click();
		flushSync();
		expect(r.events).toEqual([{ id: 'wm', action: 'dismiss' }]);
		expect(r.doc.getStored('draft_watermark')).toBe(false);
		expect(sw().getAttribute('aria-checked')).toBe('false');
		expect(field.querySelector('[data-qm-review~="wm"]')).toBeNull();
		undo(r);
		await settle();
		expect(r.events.at(-1)).toEqual({ id: 'wm', action: 'reopen' });
		expect(r.doc.getStored('draft_watermark')).toBeUndefined();
		expect(sw().getAttribute('aria-checked')).toBe('true');
	});
});

describe('the answer card', () => {
	it('says what a date or a choice holds, as its control shows it, and nothing of a switch', async () => {
		const r = review(
			(doc) => [
				{ id: 'text', field: doc.pathFor('subtitle'), after: 'A revised document' },
				{ id: 'choice', field: doc.pathFor('accent'), after: 'slate' },
				{ id: 'switch', field: doc.pathFor('draft_watermark'), after: true },
				{ id: 'date', field: doc.pathFor('issued'), after: '2026-02-01' }
			],
			(doc) => {
				q.writer(doc).set('accent', 'rust');
				q.writer(doc).set('issued', '2026-11-05');
				q.writer(doc).set('draft_watermark', false);
			}
		);
		const said = async (id: string) => {
			await r.editor.revealReview(id);
			await settle();
			return r.target.querySelector('.qm-review-card-was')?.textContent;
		};
		expect(await said('text')).toBeUndefined();
		expect(await said('choice')).toBe(words.reviewWas(humanize('rust')));
		expect(await said('switch')).toBeUndefined();
		const date = await said('date');
		r.editor.answerReview(['date'], 'dismiss');
		await settle();
		const segments = openField(r.target, documentCard, 'issued').querySelectorAll('[data-segment]');
		expect(date).toBe(words.reviewWas([...segments].map((s) => s.textContent).join('')));
	});

	it('says a removal takes the reader’s edit, Accept quiet, and nothing where an addition meets one', async () => {
		const r = review(
			(doc) => [
				{ id: 'cleared', field: doc.pathFor('issued'), before: '2026-02-01' },
				{
					id: 'added',
					field: `${doc.pathFor('errata')}[0]`,
					ahead: 'No longer there.',
					after: ['Added.']
				}
			],
			(doc) => void q.writer(doc).set('issued', '2026-11-05')
		);
		await settle();
		expect(new Set(r.drawn.at(-1)?.outdated)).toEqual(new Set(['cleared', 'added']));
		const card = r.target.querySelector('.qm-review-card')!;
		const says = async (id: string) => {
			await r.editor.revealReview(id);
			await settle();
			return [
				card.querySelector('.qm-review-card-note')?.textContent,
				card.querySelector('.qm-review-card-accept')!.matches('.quiet')
			];
		};
		expect(await says('cleared')).toEqual([words.reviewReplaces, true]);
		expect(await says('added')).toEqual([undefined, false]);
	});
});

describe('an answer’s list over a choice with variants and a checklist', () => {
	function between(edit: (doc: Document) => void) {
		return (doc: Document): ReviewItem[] => {
			const answer = doc.clone();
			edit(answer);
			const { items } = proposalsBetween(
				q,
				doc,
				answer,
				(() => {
					let n = 0;
					return () => `p${n++}`;
				})()
			);
			answer.free();
			return items;
		};
	}

	it('proposes the discriminant and each cell of its world apart, each drawn on its own control', async () => {
		const r = review(
			between(
				(answer) =>
					void q.writer(answer).set('distribution', { value: 'embargoed', lift_on: 'June' })
			)
		);
		await settle();
		expect(r.drawn.at(-1)?.undrawn).toEqual([]);
		expect(r.drawn.at(-1)?.open).toHaveLength(2);
		const field = openField(r.target, documentCard, 'distribution');
		expect(trigger(field).textContent?.trim()).toBe(humanize('embargoed'));
		expect(drawnOf(field, 'p1')).toEqual(['', 'June']);
		r.editor.answerReview('all', 'accept');
		flushSync();
		expect(r.doc.getStored('distribution')).toMatchObject({ value: 'embargoed' });
	});
});
