// @vitest-environment jsdom
// A document a consumer loaded rather than seeded (`Document.parse`, the
// transport door every saved document comes back through) rests as authored: a
// content field holds the string it parsed, not the `Content`. The leaf reads through
// `reader.getContent`, which decodes by declared type, so it takes both rest forms
// and an edit lands back in the same document.
import { describe, it, expect } from 'vitest';
import { createField } from '$lib/core/codec';
import { core, mount, quill, example, viewOf } from './_util.js';

describe('a document loaded from markdown', () => {
	it('mounts a prose leaf over a field resting as a string, and commits back', () => {
		const q = quill();
		const saved = example();
		q.writer(saved).set('colophon', 'Reloaded line');
		const doc = core.Document.parse(saved.toMarkdown());
		saved.free();
		expect(typeof doc.getStored({ field: 'colophon' })).toBe('string');
		const field = createField({
			doc,
			quill: q,
			addr: { field: 'colophon' },
			container: mount(),
			inline: true
		});
		expect(field.getContent().text).toContain('Reloaded line');

		// The half a tolerant read alone would not buy: the commit has to land too,
		// and it brings the field to content rest, so the authored shape is transient.
		const view = viewOf(field);
		view.dispatch(view.state.tr.insertText('!', 1));
		expect(doc.toMarkdown()).toContain('!Reloaded line');
		expect(typeof doc.getStored({ field: 'colophon' })).toBe('object');

		field.destroy();
		doc.free();
	});
});
