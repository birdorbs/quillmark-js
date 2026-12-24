// The list structure keys: Tab/Shift-Tab indent-outdent, and what
// Enter/Backspace/Delete mean inside a list. Driven through the bound commands
// `listKeymap` returns, not through re-derived copies of them, so a rebinding
// breaks these.
//
// Every mutation is also checked for representability: the resulting PM doc is
// encoded, pushed through the upstream normalizer, and re-decoded. A command that
// produces a shape `Content` cannot hold would pass a doc-shape assertion and
// still lose the user's edit on commit.
import { describe, it, expect } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { blockSchema, decode, listKeymap } from '$lib/core/codec';
import {
	md,
	atBlock,
	atBlockEnd,
	startOf,
	endOf,
	run,
	keyDriver,
	docOf,
	li,
	p,
	ul,
	posOf
} from './_util.js';

const keys = listKeymap(blockSchema);
const { press, expectPress } = keyDriver(keys);

/** A state over `markdown` with the caret just after the first `caretAfter`: the
 * mid-text position, where the keys keep their ordinary meaning. */
function after(markdown: string, caretAfter: string): EditorState {
	const doc = decode(md(markdown), blockSchema);
	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, posOf(doc, caretAfter))
	});
}

describe('Tab / Shift-Tab change nesting depth', () => {
	it('Shift-Tab outdents a nested item into the parent list', () => {
		expectPress(
			startOf('- a\n    - b', 1),
			'Shift-Tab',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("b"))))'
		);
	});

	it('Shift-Tab on a top-level item lifts it out to a paragraph, the tail counting from 1', () => {
		const next = expectPress(
			startOf('3. a\n4. b\n5. c', 1),
			'Shift-Tab',
			'doc(ordered_list(list_item(paragraph("a"))), paragraph("b"), ordered_list(list_item(paragraph("c"))))'
		);
		expect(next.doc.child(0).attrs.start).toBe(3);
		expect(next.doc.child(2).attrs.start).toBe(1);
		expectPress(
			startOf('1. a\n2. b', 0),
			'Shift-Tab',
			'doc(paragraph("a"), ordered_list(list_item(paragraph("b"))))'
		);
	});

	it('Shift-Tab undoes the Tab that made a paragraph an item', () => {
		for (const [markdown, index] of [
			['a\n\nb', 1],
			['a\n\nb\n\nc', 1],
			['- a\n\nb', 1]
		] as const) {
			const state = startOf(markdown, index);
			const back = press(press(state, 'Tab'), 'Shift-Tab');
			expect(back.doc.toString(), markdown).toBe(state.doc.toString());
		}
	});

	it('outdenting a middle item splits the parent list around it', () => {
		expectPress(
			startOf('- a\n    - b\n    - c\n    - d', 2),
			'Shift-Tab',
			'doc(bullet_list(list_item(paragraph("a"), bullet_list(list_item(paragraph("b")))), list_item(paragraph("c"), bullet_list(list_item(paragraph("d"))))))'
		);
	});

	it('Tab on an unnumbered line makes that line alone the first item of a sub-list', () => {
		const next = expectPress(
			atBlock(docOf(ul(li(p('a')), li(p('b'), p('cont')))), 2),
			'Tab',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("b"), bullet_list(list_item(paragraph("cont"))))))'
		);
		expect(next.selection.$from.parent.textContent).toBe('cont');
	});

	it('Tab on a paragraph under a paragraph makes it the first item of a bulleted list', () => {
		const next = expectPress(
			after('a\n\nbc', 'b'),
			'Tab',
			'doc(paragraph("a"), bullet_list(list_item(paragraph("bc"))))'
		);
		expect(next.selection.$from.parent.textContent).toBe('bc');
		expect(next.selection.$from.parentOffset).toBe(1);
		expectPress(
			atBlock(docOf(p('a'), p()), 1),
			'Tab',
			'doc(paragraph("a"), bullet_list(list_item(paragraph)))'
		);
	});

	it('Tab over several paragraphs makes each an item of its own', () => {
		const doc = decode(md('a\n\nb\n\nc'), blockSchema);
		const [, b, c] = [1, 4, 7];
		const state = EditorState.create({ doc, selection: TextSelection.create(doc, b, c + 1) });
		expectPress(
			state,
			'Tab',
			'doc(paragraph("a"), bullet_list(list_item(paragraph("b")), list_item(paragraph("c"))))'
		);
	});

	it('Tab declines on a heading, the first block, under a heading, and under a paragraph in a quote', () => {
		for (const [markdown, index] of [
			['a\n\n# h', 1],
			['# h\n\nb', 1],
			['> a\n>\n> b', 1]
		] as const) {
			expect(run(startOf(markdown, index), keys['Tab']), markdown).toBe(null);
		}
	});

	it('Tab on a paragraph after a list makes it the list’s next item', () => {
		const next = expectPress(
			after('1. a\n2. b\n\ncd', 'c'),
			'Tab',
			'doc(ordered_list(list_item(paragraph("a")), list_item(paragraph("b")), list_item(paragraph("cd"))))'
		);
		expect(next.selection.$from.parent.textContent).toBe('cd');
		expect(next.selection.$from.parentOffset).toBe(1);
	});
});

describe('Enter', () => {
	it('splits a non-empty item into two', () => {
		expectPress(
			after('- ab', 'a'),
			'Enter',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("b"))))'
		);
	});

	it('on an empty top-level item, exits the list to a paragraph', () => {
		expectPress(
			atBlock(docOf(ul(li(p('a')), li(p()))), 1),
			'Enter',
			'doc(bullet_list(list_item(paragraph("a"))), paragraph)'
		);
	});

	it('on an empty NESTED item, lifts exactly one level', () => {
		expectPress(
			atBlock(docOf(ul(li(p('a'), ul(li(p('b')), li(p()))))), 2),
			'Enter',
			'doc(bullet_list(list_item(paragraph("a"), bullet_list(list_item(paragraph("b")))), list_item(paragraph)))'
		);
	});
});

describe('Enter on an empty line inside a list', () => {
	it('on an empty MIDDLE item, takes the line out of the list to full width', () => {
		const next = expectPress(
			atBlock(docOf(ul(li(p('a')), li(p()), li(p('c')))), 1),
			'Enter',
			'doc(bullet_list(list_item(paragraph("a"))), paragraph, bullet_list(list_item(paragraph("c"))))'
		);
		expect(next.selection.$from.parent.type).toBe(blockSchema.nodes.paragraph);
		expect(next.selection.$from.depth).toBe(1);
	});

	it('on an empty continuation line, puts the marker back on as the next item', () => {
		expectPress(
			atBlock(docOf(ul(li(p('a'), p()), li(p('c')))), 1),
			'Enter',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph), list_item(paragraph("c"))))'
		);
	});

	it('on an empty continuation line of the last item, leaves the list, the item keeping its marker', () => {
		expectPress(
			atBlock(docOf(ul(li(p('a')), li(p('b'), p()))), 2),
			'Enter',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("b"))), paragraph)'
		);
	});
});

describe('Backspace takes an item’s marker off', () => {
	it('at the start of the first item, lifts out of the list', () => {
		expectPress(
			startOf('- a\n- b', 0),
			'Backspace',
			'doc(paragraph("a"), bullet_list(list_item(paragraph("b"))))'
		);
	});

	it('at the start of a later item, its text stays under the item above', () => {
		const one = expectPress(
			startOf('1. a\n2. b\n3. c', 1),
			'Backspace',
			'doc(ordered_list(list_item(paragraph("a"), paragraph("b")), list_item(paragraph("c"))))'
		);
		expect(one.doc.child(0).attrs.start).toBe(1);
		expect(one.selection.$from.parent.textContent).toBe('b');
		expect(one.selection.$from.parentOffset).toBe(0);
		// The press after takes the line out to full width, and the one after that joins it,
		// the list it split off joining back as it goes.
		const two = expectPress(
			one,
			'Backspace',
			'doc(ordered_list(list_item(paragraph("a"))), paragraph("b"), ordered_list(list_item(paragraph("c"))))'
		);
		const three = expectPress(
			two,
			'Backspace',
			'doc(ordered_list(list_item(paragraph("ab")), list_item(paragraph("c"))))'
		);
		expect(three.selection.$from.parent.textContent).toBe('ab');
		expect(three.selection.$from.parentOffset).toBe(1);
	});

	it('an item’s other blocks come with it, its nested list among them', () => {
		expectPress(
			startOf('1. a\n2. b\n    1. x\n3. c', 1),
			'Backspace',
			'doc(ordered_list(list_item(paragraph("a"), paragraph("b"), ordered_list(list_item(paragraph("x")))), list_item(paragraph("c"))))'
		);
	});

	it('at a top-level continuation line, takes it out to full width', () => {
		expectPress(
			atBlock(docOf(ul(li(p('a'), p('b')))), 1),
			'Backspace',
			'doc(bullet_list(list_item(paragraph("a"))), paragraph("b"))'
		);
	});
});

describe('Delete joins the line below onto the caret’s', () => {
	it('the item below joins, the list closing up', () => {
		expectPress(
			endOf('1. a\n2. b\n3. c', 0),
			'Delete',
			'doc(ordered_list(list_item(paragraph("ab")), list_item(paragraph("c"))))'
		);
	});

	it('the item below keeps its nested list under the joined line', () => {
		expectPress(
			endOf('1. a\n2. b\n    1. x\n3. c', 0),
			'Delete',
			'doc(ordered_list(list_item(paragraph("ab"), ordered_list(list_item(paragraph("x")))), list_item(paragraph("c"))))'
		);
	});

	it('joins a list’s first line onto the line above it', () => {
		expectPress(
			endOf('head\n\n- a\n- b', 0),
			'Delete',
			'doc(paragraph("heada"), bullet_list(list_item(paragraph("b"))))'
		);
	});

	it('spends an empty item rather than unmarking the one below it', () => {
		expectPress(
			atBlockEnd(docOf(ul(li(p('a')), li(p()), li(p('c')))), 1),
			'Delete',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("c"))))'
		);
	});

	it('takes only the marker off a fence below: a fence takes no prose line', () => {
		const fence = blockSchema.nodes.code_block.create(null, blockSchema.text('code'));
		expectPress(
			atBlockEnd(docOf(ul(li(p('a')), li(fence))), 0),
			'Delete',
			'doc(bullet_list(list_item(paragraph("a"), code_block("code"))))'
		);
	});

	it('at a seam inside one item, declines: two blocks of an item are not two items', () => {
		expect(run(atBlockEnd(docOf(ul(li(p('a'), p('b')))), 0), keys['Delete'])).toBe(null);
	});
});

describe('ordered lists carry their numbering through a mutation', () => {
	it('a list that starts at 3 keeps its start when an item sinks', () => {
		const next = expectPress(
			startOf('3. a\n4. b', 1),
			'Tab',
			'doc(ordered_list(list_item(paragraph("a"), ordered_list(list_item(paragraph("b"))))))'
		);
		expect(next.doc.child(0).attrs.start).toBe(3);
	});
});
