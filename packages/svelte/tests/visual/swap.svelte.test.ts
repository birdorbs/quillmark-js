// @vitest-environment jsdom
// The document swap, driven through a document-card leaf: cards key on session id and remount on their
// own, while the document card's prose leaves close over the `doc` they mounted with, so a swap the
// surface does not re-key on leaves them committing to the previous document. Asserted as the
// remount: a new DOM node over the new content.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Quill, Document } from '@quillmark/wasm';
import { cut } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['title', 'authors']);

afterEach(unmountAll);

/** A document whose `title` is `text`, seeded off the reference quill. */
function docWith(q: Quill, text: string): Document {
	const doc = q.seedDocument();
	q.writer(doc).set('title', text);
	return doc;
}

/** The document card's `title` leaf, by the key the registry stamps on it. */
const titleLeaf = (target: HTMLElement) => target.querySelector('[data-leaf-key$="title"]');

describe('swapping the doc prop', () => {
	it('remounts the document card leaf onto the new handle', () => {
		const a = docWith(q, 'FIRST SUBJECT');
		const b = docWith(q, 'SECOND SUBJECT');
		const { target, props, errors } = mountEditor(q, a);

		const before = titleLeaf(target);
		expect(before).not.toBeNull();
		expect(before?.textContent).toContain('FIRST SUBJECT');

		props.doc = b;
		flushSync();

		const after = titleLeaf(target);
		expect(after).not.toBeNull();
		// A remount, not a re-render: the node itself is replaced, which is what
		// `createField` running again against `b` looks like from outside.
		expect(after).not.toBe(before);
		expect(after?.textContent).toContain('SECOND SUBJECT');
		// And the leaf carries none of the previous document's text.
		expect(after?.textContent).not.toContain('FIRST SUBJECT');
		// And reports nothing: the re-key covers the swap.
		expect(errors).toEqual([]);
	});
});

describe('swapping the quill prop alone', () => {
	it('reports rebind-ignored once, at dev severity, and throws it', () => {
		const a = docWith(q, 'A');
		const { target, props, errors } = mountEditor(q, a);
		const fieldView = () => titleLeaf(target)?.querySelector('.ProseMirror')?.firstChild;
		const valueView = () => target.querySelector('.qm-prose-value .ProseMirror')?.firstChild;
		const field = fieldView();
		const value = valueView();
		expect(field).toBeInstanceOf(Node);
		expect(value).toBeInstanceOf(Node);

		// A distinct handle over the same fixture: the pairing is what the guard
		// watches, not the schema's contents.
		props.quill = Object.create(q) as Quill;
		// The guard throws after it reports, under the `DEV` this suite builds with.
		let thrown: Error | undefined;
		try {
			flushSync();
		} catch (e) {
			thrown = e as Error;
		}
		props.quill = Object.create(q) as Quill;
		try {
			flushSync();
		} catch {
			/* reported once, so the second swap is silent */
		}

		const reported = errors.filter((e) => e.code === 'rebind-ignored');
		expect(reported).toHaveLength(1);
		expect(reported[0].severity).toBe('dev');
		expect(thrown?.message).toContain('rebind-ignored');
		// Reported, not acted on: an addressed leaf and a by-value one each keep the
		// view they mounted. Read at the first node the view drew, not the view's root:
		// a by-value leaf's view mounts onto its own element, which a remount reuses.
		expect(fieldView()).toBe(field);
		expect(valueView()).toBe(value);
	});
});
