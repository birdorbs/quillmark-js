// @vitest-environment jsdom
// `onCaretMove` reports a place, so a transaction that moves the caret nowhere is silent, while
// leaving a leaf and coming back to the same offset is two moves. A form control reports no caret,
// so the focus arriving in one is what tells the memo the leaf was left.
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

		await editor.setCaret(at('main.body', 3));
		const first = places.length;
		expect(places.at(-1)).toEqual({ field: 'main.body', pos: 3 });

		await editor.setCaret(at('main.body', 3));
		await editor.setCaret(at('main.body', 3));
		expect(places.length).toBe(first);
	});

	it('a place left and returned to is two moves, across leaves', async () => {
		const { editor, places } = open(example(q));

		await editor.setCaret(at('main.body', 3));
		places.length = 0;

		await editor.setCaret(at('main.title', 3));
		await editor.setCaret(at('main.body', 3));
		expect(places).toEqual([
			{ field: 'main.title', pos: 3 },
			{ field: 'main.body', pos: 3 }
		]);
	});

	it('a focus into a leaf with no caret is what makes the return a move', async () => {
		const { editor, places, active } = open(example(q));

		await editor.setCaret(at('main.body', 3));
		places.length = 0;
		active.length = 0;

		// A form control has no offset to name, so it reports its arrival and no caret:
		// the memo would otherwise still read `main.body`/3 when the body is returned to.
		await editor.focusField('main.columns');
		expect(places).toEqual([]);
		expect(active).toEqual([{ field: 'main.columns', cardId: 'main' }]);

		await editor.setCaret(at('main.body', 3));
		expect(places).toEqual([{ field: 'main.body', pos: 3 }]);
	});
});
