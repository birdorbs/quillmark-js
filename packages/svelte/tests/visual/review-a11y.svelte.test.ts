// @vitest-environment jsdom
// A proposal says itself to assistive tech in more than colour: a marked control is described by
// the value it holds now, and each step names the field it lands on.
import { describe, it, expect, afterEach } from 'vitest';
import { DEFAULT_VISUAL_STRINGS as words } from '$lib/visual/strings';
import { fieldTitle, humanize } from '$lib/visual/structure';
import { cut } from '../helpers/fixtures.js';
import {
	openField,
	reviewExample,
	settle,
	trigger,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['subtitle', 'accent', 'issued', 'contributors']);

afterEach(unmountAll);

const main = q.schema.main;

/** What assistive tech reads after an element's name. */
const description = (el: Element): string =>
	(el.getAttribute('aria-describedby') ?? '')
		.split(' ')
		.filter(Boolean)
		.map((id) => document.getElementById(id)?.textContent ?? '')
		.join(' ');

describe('a control under a proposal', () => {
	it('is described by the value it holds now, while the proposal stands', async () => {
		const r = reviewExample(
			q,
			(doc) => [{ id: 'accent', field: doc.pathFor('accent'), before: 'rust', after: 'slate' }],
			(doc) => q.writer(doc).set('accent', 'rust')
		);
		await settle();
		const select = trigger(openField(r.target, main, 'accent'));
		expect(select.textContent?.trim()).toBe(humanize('slate'));
		expect(description(select)).toContain(words.reviewCurrently('rust'));
		r.editor.answerReview(['accent'], 'dismiss');
		await settle();
		expect(description(trigger(openField(r.target, main, 'accent')))).not.toContain(
			words.reviewCurrently('rust')
		);
	});

	it('describes each segment of a date, at the top level and in a table cell', async () => {
		const r = reviewExample(
			q,
			(doc) => [
				{ id: 'issued', field: doc.pathFor('issued'), before: '2026-03-01', after: '2026-04-01' },
				{ id: 'since', field: `${doc.pathFor('contributors')}[0].since`, after: '2026-04-01' }
			],
			(doc) => {
				q.writer(doc).set('issued', '2026-03-01');
				q.writer(doc).set('contributors', [{ name: 'Pam', role: 'author', since: '2025-11-03' }]);
			}
		);
		await settle();
		for (const [key, held] of [
			['issued', '2026-03-01'],
			['contributors', '2025-11-03']
		]) {
			const segments = [
				...openField(r.target, main, key).querySelectorAll('[data-qm-proposed] [role="spinbutton"]')
			];
			expect(segments.length).toBeGreaterThan(0);
			for (const segment of segments)
				expect(description(segment)).toContain(words.reviewCurrently(held));
		}
	});
});

describe('a step through the review', () => {
	it('names the field it lands on beside its place', async () => {
		const r = reviewExample(q, (doc) => [
			{
				id: 'sub',
				field: doc.pathFor('subtitle'),
				before: 'Birdorbs Paper Company, for new hires',
				after: 'Birdorbs Paper Company, for every new hire'
			}
		]);
		await settle();
		const status = r.target.querySelector('.qm-visually-hidden[role="status"]');
		const name = fieldTitle('subtitle', main.fields.subtitle);
		expect(status?.textContent).toBe(words.reviewPosition(1, 1, name));
	});
});
