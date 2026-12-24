// The code-block keys: Tab/Shift-Tab as literal indentation, Enter as
// a newline. Driven through `bodyKeymap`, the composed chains the leaf binds, so
// these cover precedence as much as the commands: the code link is only correct
// relative to the list link it sits ahead of.
//
// Every mutation is also checked for representability (encode → the upstream
// normalizer → decode is a fixpoint), because indentation is only real if it
// survives the boundary verbatim.
import { describe, it, expect } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import type { Node as PMNode } from 'prosemirror-model';
import { blockSchema, bodyKeymap, decode } from '$lib/core/codec';
import { md, startOf, endOf, keyDriver } from './_util.js';

const keys = bodyKeymap(blockSchema);
const { expectPress } = keyDriver(keys);

/** Content start of the doc's first `code_block`: the origin every offset below
 * counts from, so a case reads in the code's own coordinates. */
function codeStart(doc: PMNode): number {
	let pos = -1;
	doc.descendants((node, p) => {
		if (pos < 0 && node.type === blockSchema.nodes.code_block) pos = p + 1;
		return pos < 0;
	});
	if (pos < 0) throw new Error('no code_block in doc');
	return pos;
}

/** A state over `markdown` with a selection at code offsets `[from, to]` (a caret
 * when `to` is omitted). */
function sel(markdown: string, from: number, to = from): EditorState {
	const doc = decode(md(markdown), blockSchema);
	const start = codeStart(doc);
	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, start + from, start + to)
	});
}

const FENCE = '```\nfoo\nbar\n```';
/** A fence under a paragraph, and a fence over one: the two sides of the edge. */
const BELOW = 'head\n\n```\na\nb\n```';
const ABOVE = '```\ncode\n```\n\ntail';

describe('Tab indents', () => {
	it('inserts one unit at the caret', () => {
		expectPress(sel(FENCE, 0), 'Tab', 'doc(code_block("  foo\\nbar"))');
	});

	it('indents every line a multi-line selection covers', () => {
		expectPress(sel(FENCE, 1, 5), 'Tab', 'doc(code_block("  foo\\n  bar"))');
	});
});

describe('Shift-Tab outdents', () => {
	it('removes one level per line across a multi-line selection, either form', () => {
		expectPress(
			sel('```\n    foo\n\tbar\n```', 1, 12),
			'Shift-Tab',
			'doc(code_block("  foo\\nbar"))'
		);
	});
});

describe('Enter takes a newline', () => {
	it('splits the line at the caret', () => {
		expectPress(sel(FENCE, 2), 'Enter', 'doc(code_block("fo\\no\\nbar"))');
	});
});

// Precedence is load-bearing rather than cosmetic: `list_item > code_block` is
// reachable from ordinary imported markdown, and the list link's own meanings there
// are all wrong; Tab nests the item, Shift-Tab lifts the block clean out of the
// list, Enter splits the item in two. The code link ahead of it is what these
// shapes guard.
describe('inside a list item, the code link wins', () => {
	const IN_ITEM = '- item\n\n    ```\n    code\n    ```';

	it('Tab indents the code instead of nesting the item', () => {
		expectPress(
			sel(IN_ITEM, 0),
			'Tab',
			'doc(bullet_list(list_item(paragraph("item"), code_block("  code"))))'
		);
	});

	it('Enter takes a newline instead of splitting the item', () => {
		expectPress(
			sel(IN_ITEM, 2),
			'Enter',
			'doc(bullet_list(list_item(paragraph("item"), code_block("co\\nde"))))'
		);
	});
});

// The edge, from both sides: a press that would join a fence with the prose block it
// stands against retypes the fence and joins nothing, and the press after that is the
// ordinary prose join.
describe('a press at a fence’s edge edits only the caret’s block', () => {
	it('Backspace at a fence’s head', () => {
		const one = expectPress(
			startOf(BELOW, 1),
			'Backspace',
			'doc(paragraph("head"), paragraph("a", hard_break, "b"))'
		);
		expectPress(one, 'Backspace', 'doc(paragraph("heada", hard_break, "b"))');
	});

	it('Backspace at the head of the block after one steps to the fence’s end', () => {
		const one = expectPress(
			startOf(ABOVE, 1),
			'Backspace',
			'doc(code_block("code"), paragraph("tail"))'
		);
		expect(one.selection.$from.parent.type.name).toBe('code_block');
		expect(one.selection.$from.parentOffset).toBe(4);
	});
});

describe('the edge rule declines where a join retypes nothing', () => {
	it('at a container’s edge the block moves whole', () => {
		// No text joins there: the block moves in, and a fence crossing that boundary is
		// still a fence. After a list it joins the last item, as a lifted block does.
		expectPress(
			startOf('> quoted\n\n```\ncode\n```', 1),
			'Backspace',
			'doc(blockquote(paragraph("quoted"), code_block("code")))'
		);
		expectPress(
			startOf('- item\n\n```\ncode\n```', 1),
			'Backspace',
			'doc(bullet_list(list_item(paragraph("item"), code_block("code"))))'
		);
	});
});

describe('↓ on a final fence’s last line opens a line below it', () => {
	const FINAL = 'head\n\n```\na\nb\n```';

	it('a paragraph after the fence, the caret in it', () => {
		const next = expectPress(
			endOf(FINAL, 1),
			'ArrowDown',
			'doc(paragraph("head"), code_block("a\\nb"), paragraph)'
		);
		expect(next.selection.$from.parent.type.name).toBe('paragraph');
		expect(next.selection.$from.index(0)).toBe(2);
	});
});
