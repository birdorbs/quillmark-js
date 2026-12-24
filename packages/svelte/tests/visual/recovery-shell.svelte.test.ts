// @vitest-environment jsdom
// The recovery shell: a card whose kind the schema does not declare renders nothing, so the shell
// is the only surface it is reachable from. `insertCard` is schema-agnostic where the Quill-bound
// writer refuses the kind, so it is the door in.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { humanize } from '$lib/visual/structure';
import { cut } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['columns'], ['section', 'note']);

afterEach(unmountAll);

/** A seeded document with one card the schema cannot project, last in the stack. */
function withForeignCard(q: Quill): Document {
	const doc = q.seedDocument();
	doc.unchecked.insertCard({
		kind: 'legacy_kind',
		payloadItems: [{ type: 'field', key: 'label', value: 'Held' }],
		body: 'Trapped legacy body.'
	});
	return doc;
}

const codes = (doc: Document) => q.validate(doc).map((d) => d.code);

const shells = (target: HTMLElement) => [
	...target.querySelectorAll<HTMLElement>('.qm-card-recovery')
];

describe('the recovery shell', () => {
	it('draws for the card whose kind has no schema, and for no other', () => {
		const { target } = mountEditor(q, withForeignCard(q));

		expect(shells(target)).toHaveLength(1);
		const card = target.querySelector<HTMLElement>('.qm-card.qm-unschemable')!;
		expect(card).not.toBeNull();
		// Humanized in the title, and the note beside it.
		expect(card.querySelector('.qm-card-title-static')?.textContent).toBe(humanize('legacy_kind'));
		expect(card.getAttribute('aria-label')).toBe(humanize('legacy_kind'));
		expect(card.querySelector('.qm-recovery-note')?.textContent?.trim()).toBe(
			DEFAULT_VISUAL_STRINGS.unknownKind('legacy_kind')
		);
		// The two exits, both drawn: retype offers every kind the quill declares, and delete
		// sits on the header a declared card carries.
		const options = [
			...card.querySelectorAll<HTMLOptionElement>('.qm-recovery-retype option')
		].filter((o) => o.value);
		expect(options.map((o) => o.value)).toEqual(Object.keys(q.schema).filter((k) => k !== 'main'));
		// Each named as the add menu names it: the kind's `title`, else its humanized key.
		expect(options.map((o) => o.textContent)).toEqual(
			Object.entries(q.schema)
				.filter(([k]) => k !== 'main')
				.map(([kind, s]) => s.title ?? humanize(kind))
		);
		expect(card.querySelector('.qm-card-delete')).not.toBeNull();
	});

	it('retypes through the shell, keeping the payload, and the document validates after', () => {
		const doc = withForeignCard(q);

		// The engine renders past the card and warns: its payload reaches no page.
		expect(codes(doc)).toContain('validation::unknown_card');

		const { target } = mountEditor(q, doc);
		const select = target.querySelector<HTMLSelectElement>('.qm-recovery-retype select')!;
		select.value = 'note';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		flushSync();

		// The retype swaps the kind alone: the fields and the body the card arrived with
		// are still authored.
		expect(shells(target)).toHaveLength(0);
		const markdown = doc.toMarkdown();
		expect(markdown).toContain('Trapped legacy body.');
		expect(markdown).toContain('label: Held');

		expect(codes(doc)).not.toContain('validation::unknown_card');
	});

	it('deletes the card the schema cannot take, the exit that needs no other kind', () => {
		const doc = withForeignCard(q);
		const { target } = mountEditor(q, doc);

		target.querySelector<HTMLButtonElement>('.qm-card.qm-unschemable .qm-card-delete')!.click();
		flushSync();

		expect(shells(target)).toHaveLength(0);
		expect(doc.toMarkdown()).not.toContain('legacy_kind');
		expect(codes(doc)).not.toContain('validation::unknown_card');
	});
});
