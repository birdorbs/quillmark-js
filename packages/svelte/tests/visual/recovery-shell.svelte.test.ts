// @vitest-environment jsdom
// The recovery shell: a card whose kind the schema does not declare renders nothing, so the shell
// is the only surface it is reachable from. `insertCard` is schema-agnostic where the Quill-bound
// writer refuses the kind, so it is the door in.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill } from '@quillmark/wasm';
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
