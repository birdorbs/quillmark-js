// Alt+↑/↓ in a list (`codec/list-move.ts`), driven through the body's composed keymap so
// a rebinding breaks these.
import { describe, it } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { blockSchema, bodyKeymap, decode } from '$lib/core/codec';
import { md, keyDriver, posOf } from './_util.js';

const keys = bodyKeymap(blockSchema);
const { expectPress } = keyDriver(keys);

/** A state over `markdown` selecting from the head of `from`'s text to the end of `to`'s. */
function selecting(markdown: string, from: string, to = from): EditorState {
	const doc = decode(md(markdown), blockSchema);
	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, posOf(doc, from, true), posOf(doc, to))
	});
}

describe('Alt+↑/↓ moves the item', () => {
	it('up, its sub-items with it', () => {
		const state = selecting('1. Alpha\n2. Bravo\n   1. sub', 'Bravo');
		expectPress(
			state,
			'Alt-ArrowUp',
			'doc(ordered_list(list_item(paragraph("Bravo"), ordered_list(list_item(paragraph("sub")))), list_item(paragraph("Alpha"))))'
		);
	});
});
