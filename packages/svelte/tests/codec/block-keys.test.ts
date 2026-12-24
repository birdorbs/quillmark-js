// The block link: the cases that are about the body, or about the caret's own line,
// rather than about the surface either stands in — the body's very start, the one
// position no surface owns and the only route to a block above a first block a gap
// cursor will not sit beside; a selection spanning two textblocks, which upstream's
// `splitBlock` computes against the pre-delete document; and a Delete on an empty
// line, which upstream joins the block below into. Driven through `bodyKeymap` over
// `baseKeymap`, so the link is under test at its place in the chain rather than on
// its own.
import { describe, it, expect } from 'vitest';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { blockSchema, bodyKeymap, decode } from '$lib/core/codec';
import { islandOf, newTable } from '$lib/core/codec/table.js';
import { md, atBlock, startOf, keyDriver, textblocks, docOf, li, p, ul } from './_util.js';

const { expectPress } = keyDriver(bodyKeymap(blockSchema));

/** A state over `markdown` with the caret at `offset` in the `index`-th textblock. */
function at(markdown: string, index: number, offset: number): EditorState {
	const doc = decode(md(markdown), blockSchema);
	const block = textblocks(doc)[index];
	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, block.start + offset)
	});
}

describe('a first block a gap cursor declines gets a paragraph above it', () => {
	it('a fence that opens the body', () => {
		expectPress(startOf('```\ncode\n```', 0), 'Enter', 'doc(paragraph, code_block("code"))');
	});
});

describe('everywhere else the key keeps its meaning', () => {
	it('a fence below a block takes a newline — there is a block above to reach', () => {
		expectPress(
			at('head\n\n```\ncode\n```', 1, 0),
			'Enter',
			'doc(paragraph("head"), code_block("\\ncode"))'
		);
	});
});

describe('Enter over a selection spanning two textblocks', () => {
	/** A state over `markdown` selecting `[from, to]` in PM coordinates. */
	function span(markdown: string, from: number, to: number): EditorState {
		const doc = decode(md(markdown), blockSchema);
		return EditorState.create({
			doc,
			selection: TextSelection.between(doc.resolve(from), doc.resolve(to))
		});
	}

	// The shape is the selection's own delete plus a split at the caret it leaves:
	// upstream throws here instead, retyping a `list_item` to a paragraph.
	it("a range from a heading's head into a list", () => {
		expectPress(
			span('# head\n\n1. item\n2. two', 1, 10),
			'Enter',
			'doc(ordered_list(list_item(paragraph, paragraph("tem")), list_item(paragraph("two"))))'
		);
	});
});

describe('Delete on an empty line takes the line', () => {
	it('the line between two lists goes, and the two are one list', () => {
		expectPress(
			atBlock(docOf(ul(li(p('a'))), p(), ul(li(p('b')))), 1),
			'Delete',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("b"))))'
		);
	});

	// Taken, not eaten: the island stands and the selection lands on it, which is the
	// state `atoms.ts` draws before a press that would take it (INVARIANTS §"The table
	// island"). So the table goes on the press after, never on this one.
	it('an island below the line stands, armed for the press after', () => {
		const next = expectPress(
			atBlock(
				docOf(
					p(),
					blockSchema.nodes.island_block.create({
						id: 'isl-0',
						islandType: 'table',
						...islandOf(newTable(1, 0))
					})
				),
				0
			),
			'Delete',
			'doc(island_block)'
		);
		expect(next.selection).toBeInstanceOf(NodeSelection);
		expect((next.selection as NodeSelection).node.type.name).toBe('island_block');
	});

	it('an item’s continuation line goes, and the item below stays an item', () => {
		expectPress(
			atBlock(docOf(ul(li(p('a'), p()), li(p('b')))), 1),
			'Delete',
			'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("b"))))'
		);
	});
});

describe('and declines where the line is a construct, or the last of them', () => {
	// The list link spends the empty item on the seam below (`lists.ts`), ahead of the
	// base keymap, which unmarks the item below to fill it instead.
	it('an empty item is the list keys’, the line being the whole of the item', () => {
		expectPress(
			atBlock(docOf(ul(li(p()), li(p('b')))), 0),
			'Delete',
			'doc(bullet_list(list_item(paragraph("b"))))'
		);
	});
});

describe('Backspace at a heading’s head unmarks it', () => {
	it('a heading after a block becomes a paragraph, its text kept', () => {
		expectPress(at('a\n\n## Title', 1, 0), 'Backspace', 'doc(paragraph("a"), paragraph("Title"))');
	});
});
