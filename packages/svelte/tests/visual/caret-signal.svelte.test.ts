// @vitest-environment jsdom
// `onCaretMove` reports a place, so a transaction that moves the caret nowhere is silent, while
// leaving a leaf and coming back to the same offset is two moves.
import { describe, it, expect, afterEach } from 'vitest';
import type { ContentHit, Document } from '@quillmark/wasm';
import type { Place } from '$lib/core';
import { cut, example } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['title', 'columns']);

afterEach(unmountAll);

function open(doc: Document) {
	const places: Place[] = [];
	return { places, ...mountEditor(q, doc, { onCaretMove: (at: Place) => places.push(at) }) };
}

const at = (field: string, pos: number) => ({ field, pos }) as ContentHit;

describe('the caret signal reports places, not transactions', () => {
	it('landing the caret where it already sits reports once', async () => {
		const { editor, places } = open(example(q));

		await editor.setCaret(at('document.body', 3));
		const first = places.length;
		expect(places.at(-1)).toEqual({ field: 'document.body', pos: 3 });

		await editor.setCaret(at('document.body', 3));
		await editor.setCaret(at('document.body', 3));
		expect(places.length).toBe(first);
	});

	it('a place left and returned to is two moves, across leaves', async () => {
		const { editor, places } = open(example(q));

		await editor.setCaret(at('document.body', 3));
		places.length = 0;

		await editor.setCaret(at('document.title', 3));
		await editor.setCaret(at('document.body', 3));
		expect(places).toEqual([
			{ field: 'document.title', pos: 3 },
			{ field: 'document.body', pos: 3 }
		]);
	});
});

// A host holding the active field's mark on the page takes it down on this signal.
describe('the focus leaving the editor', () => {
	it('reports once it is outside, and not between two fields', async () => {
		let left = 0;
		const { editor } = mountEditor(q, example(q), { onFocusLeave: () => left++ });
		const outside = document.createElement('button');
		document.body.appendChild(outside);

		await editor.focusField('document.title');
		await editor.focusField('document.body');
		expect(left).toBe(0);

		outside.focus();
		expect(left).toBe(1);
		outside.remove();
	});
});
