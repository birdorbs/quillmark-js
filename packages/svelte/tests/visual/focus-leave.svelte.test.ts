// @vitest-environment jsdom
// `onFocusLeave` reports the focus leaving the editor, and a move between two of its own fields
// is not one: a host holding the active field's mark on the page takes it down on the first and
// keeps it through the second.
import { describe, it, expect, afterEach } from 'vitest';
import { cut, example } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['title']);

afterEach(unmountAll);

describe('the focus leaving the editor', () => {
	it('reports once it is outside, and not between two fields', async () => {
		let left = 0;
		const { editor } = mountEditor(q, example(q), { onFocusLeave: () => left++ });
		const outside = document.createElement('button');
		document.body.appendChild(outside);

		await editor.focusField('main.title');
		await editor.focusField('main.body');
		expect(left).toBe(0);

		outside.focus();
		expect(left).toBe(1);
		outside.remove();
	});
});
