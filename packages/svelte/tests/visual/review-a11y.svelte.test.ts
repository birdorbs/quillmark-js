// @vitest-environment jsdom
// A control under a proposal is described by the value it holds now, so the proposal is said in
// more than colour.
import { describe, it, expect, afterEach } from 'vitest';
import { DEFAULT_VISUAL_STRINGS as words } from '$lib/visual/strings';
import { humanize } from '$lib/visual/structure';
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

const documentCard = q.schema.document;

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
		const select = trigger(openField(r.target, documentCard, 'accent'));
		expect(select.textContent?.trim()).toBe(humanize('slate'));
		expect(description(select)).toContain(words.reviewCurrently(humanize('rust')));
		r.editor.answerReview(['accent'], 'dismiss');
		await settle();
		expect(description(trigger(openField(r.target, documentCard, 'accent')))).not.toContain(
			words.reviewCurrently(humanize('rust'))
		);
	});
});
