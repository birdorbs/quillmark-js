// @vitest-environment jsdom
// The list toggle (Mod-Shift-7 / Mod-Shift-8): every line of a selection made the
// kind, or every one's marker taken off, driven through the bound keys. Each result
// is checked for representability too, as the list keys are (`list-commands.test.ts`).
import { describe, it, expect } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { keymap } from 'prosemirror-keymap';
import { blockSchema, bodyKeymap, decode, listKeymap } from '$lib/core/codec';
import { md, keyDriver, press as pressAt, textblocks } from './_util.js';

const keys = listKeymap(blockSchema);
const { press, expectPress } = keyDriver(keys);

/** A state over `markdown` selecting from the head of textblock `first` to the end of
 *  textblock `last`. */
function lines(markdown: string, first: number, last = first): EditorState {
	const doc = decode(md(markdown), blockSchema);
	const blocks = textblocks(doc);
	const to = blocks[last];
	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, blocks[first].start, to.start + to.node.content.size)
	});
}

const NUMBER = 'Mod-Shift-7';
const BULLET = 'Mod-Shift-8';

describe('the toggle makes every line of a selection the kind', () => {
	it('numbers a run of paragraphs as one list, one item a line', () => {
		expectPress(
			lines('Alpha\n\nBravo\n\nCharlie', 0, 2),
			NUMBER,
			'doc(ordered_list(list_item(paragraph("Alpha")), list_item(paragraph("Bravo")), list_item(paragraph("Charlie"))))'
		);
	});

	it('joins the lists of its kind the new items touch, above and below', () => {
		expectPress(
			lines('1. Alpha\n\nBravo\n\nCharlie\n\n1. Delta', 1, 2),
			NUMBER,
			'doc(ordered_list(list_item(paragraph("Alpha")), list_item(paragraph("Bravo")), list_item(paragraph("Charlie")), list_item(paragraph("Delta"))))'
		);
	});

	it('retypes a whole list of the other kind, and wraps the plain lines beside it', () => {
		expectPress(
			lines('Alpha\n\n- Bravo\n- Charlie', 0, 2),
			NUMBER,
			'doc(ordered_list(list_item(paragraph("Alpha")), list_item(paragraph("Bravo")), list_item(paragraph("Charlie"))))'
		);
	});

	it('splits the selected items out of a list of the other kind, and no more', () => {
		expectPress(
			lines('Alpha\n\n- Bravo\n- Charlie', 0, 1),
			NUMBER,
			'doc(ordered_list(list_item(paragraph("Alpha")), list_item(paragraph("Bravo"))), bullet_list(list_item(paragraph("Charlie"))))'
		);
	});

	it('leaves a fence where it stands, the lines either side of it two lists', () => {
		expectPress(
			lines('Alpha\n\n```\ncode\n```\n\nBravo', 0, 2),
			NUMBER,
			'doc(ordered_list(list_item(paragraph("Alpha"))), code_block("code"), ordered_list(list_item(paragraph("Bravo"))))'
		);
	});
});

describe('the toggle takes the marker off where every line already carries it', () => {
	it('lifts a whole list out to paragraphs', () => {
		expectPress(
			lines('1. Alpha\n2. Bravo', 0, 1),
			NUMBER,
			'doc(paragraph("Alpha"), paragraph("Bravo"))'
		);
	});

	it('is its own inverse over a run of paragraphs', () => {
		const state = lines('Alpha\n\nBravo\n\nCharlie', 0, 2);
		expect(press(press(state, BULLET), BULLET).doc.toString()).toBe(state.doc.toString());
	});

	it('lifts middle items out, the tail counting from 1 again', () => {
		const next = expectPress(
			lines('3. Alpha\n4. Bravo\n5. Charlie\n6. Delta', 1, 2),
			NUMBER,
			'doc(ordered_list(list_item(paragraph("Alpha"))), paragraph("Bravo"), paragraph("Charlie"), ordered_list(list_item(paragraph("Delta"))))'
		);
		expect(next.doc.child(0).attrs.start).toBe(3);
		expect(next.doc.child(3).attrs.start).toBe(1);
	});
});

describe('a line under an item, its marker not its own', () => {
	const UNDER = '1. Alpha\n\n   Line\n\n2. Bravo';

	it('opens a sub-list of the kind under its item, the item keeping its marker', () => {
		expectPress(
			lines(UNDER, 1),
			NUMBER,
			'doc(ordered_list(list_item(paragraph("Alpha"), ordered_list(list_item(paragraph("Line")))), list_item(paragraph("Bravo"))))'
		);
		expectPress(
			lines(UNDER, 1),
			BULLET,
			'doc(ordered_list(list_item(paragraph("Alpha"), bullet_list(list_item(paragraph("Line")))), list_item(paragraph("Bravo"))))'
		);
	});
});

describe('the chord', () => {
	it('reaches the toggle as the browser reports it, the shifted digit read by its key code', () => {
		const state = lines('Alpha', 0);
		const view = new EditorView(document.createElement('div'), {
			state: EditorState.create({
				doc: state.doc,
				selection: state.selection,
				plugins: [keymap(bodyKeymap(blockSchema))]
			})
		});
		pressAt(view, '&', { ctrlKey: true, shiftKey: true, keyCode: 55 });
		expect(view.state.doc.toString()).toBe('doc(ordered_list(list_item(paragraph("Alpha"))))');
		pressAt(view, '*', { ctrlKey: true, shiftKey: true, keyCode: 56 });
		expect(view.state.doc.toString()).toBe('doc(bullet_list(list_item(paragraph("Alpha"))))');
		view.destroy();
	});
});
