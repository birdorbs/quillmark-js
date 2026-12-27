// @vitest-environment jsdom
// A real quill, drawn (fixtures/README.md).
import { describe, it, expect, afterEach } from 'vitest';
import { schemaOf } from '$lib/core/schema';
import { quill } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const memo = () => quill('usaf_memo');

describe('the shipped quill on the surface', () => {
	it('draws a labelled control for every field of every card it seeds', () => {
		const q = memo();
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		const schema = schemaOf(q);
		// The seed lays the document card and one `indorsement`; both are declared kinds, so
		// neither falls to the recovery shell.
		expect(target.querySelectorAll('.qm-card').length).toBe(2);
		expect(target.querySelector('.qm-card-recovery')).toBeNull();

		const declared =
			Object.keys(schema.document.fields).length + Object.keys(schema.indorsement.fields).length;
		expect(target.querySelectorAll('.qm-field').length).toBe(declared);
		// A control nothing names is a control nobody can reach: every field carries its
		// label, closed sections included (a closed panel is inert, not unmounted).
		expect(target.querySelectorAll('.qm-field-label').length).toBe(declared);
	});
});

// The one schema-named hook a host's stylesheet is promised (THEMING §"What a stylesheet may aim at").
describe('the card hook', () => {
	it("names each card's box by the card's kind, in document order", () => {
		const q = memo();
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		const hooked = [...target.querySelectorAll<HTMLElement>('.qm-card')].map(
			(el) => el.dataset.qmCard
		);
		expect(hooked).toEqual([doc.documentCard.kind, ...doc.cards.map((card) => card.kind)]);
		expect(target.querySelectorAll('[data-qm-card]').length).toBe(hooked.length);
	});
});
