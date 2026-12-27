// @vitest-environment jsdom
// The slash menu: the trigger's word boundary, the dismissals that edit no text, and
// a pick that consumes exactly the trigger run in one commit.
import { describe, it, expect, beforeAll } from 'vitest';
import type { EditorView } from 'prosemirror-view';
import { createField } from '$lib/core/codec';
import type { FieldController, LeafViews, SlashState } from '$lib/core/codec';
import { filterItems } from '$lib/core/codec/slash.js';
import type { Document, TableProps } from '@quillmark/wasm';
import { mount, press, quill, md, stubRects, levelsOf } from './_util.js';

/** Whether the body's exit link took an Escape: the view leaves the next Tab to the browser. */
const leaving = (view: EditorView): boolean =>
	view.dom.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
	);

// jsdom has no layout, and ProseMirror measures: the caret it scrolls into view
// after a structural key, and the trigger the menu anchors on. One stub for both,
// since neither number is what these tests assert.
beforeAll(stubRects);

/** A body leaf over `markdown`, with the menu's reports captured. */
function leaf(markdown = 'para') {
	const doc: Document = quill().seedDocument();
	doc.replace({}, md(markdown));
	const reports: (SlashState | undefined)[] = [];
	// One count per committed edit (`field.ts` §`dispatchTransaction`), which is what a
	// host recompiles on: the currency a pick is measured in.
	let commits = 0;
	const field = createField({
		doc,
		quill: quill(),
		addr: {},
		container: mount(),
		onChange: () => commits++,
		onSlash: (state) => reports.push(state)
	});
	const view = (field as FieldController & LeafViews).view;
	return { doc, field, view, reports, state: () => reports.at(-1), commits: () => commits };
}

/** Type `text` at the caret, one character per transaction, the way a keyboard does:
 *  the trigger reads the char before the caret, so a bulk insert is a different edit. */
function type(view: EditorView, text: string): void {
	for (const ch of text) {
		view.dispatch(view.state.tr.insertText(ch, view.state.selection.head));
	}
}

/** Put the caret at a USV offset and type. */
function typeAt(field: FieldController, view: EditorView, pos: number, text: string): void {
	field.setCaret(pos);
	type(view, text);
}

describe('the trigger is a word boundary', () => {
	it('stays shut mid-word, so `and/or` and a URL are prose', () => {
		const { field, view, state } = leaf('and');
		typeAt(field, view, 3, '/or');
		expect(state()).toBeUndefined();
		expect(field.getContent().text).toBe('and/or');
		field.destroy();
	});

	it('stays shut inside a code block, which reinterprets nothing', () => {
		const { field, view, state } = leaf('```\ncode\n```');
		typeAt(field, view, field.getContent().text.length, ' /');
		expect(state()).toBeUndefined();
		field.destroy();
	});

	it('is absent from a constrained inline leaf, which holds no island and no block', () => {
		const doc = quill().seedDocument();
		const reports: (SlashState | undefined)[] = [];
		const field = createField({
			doc,
			quill: quill(),
			addr: { field: 'title' },
			container: mount(),
			inline: true,
			onSlash: (state) => reports.push(state)
		});
		const view = (field as FieldController & LeafViews).view;
		field.setCaret(0);
		type(view, '/');
		expect(reports.at(-1)).toBeUndefined();
		field.destroy();
	});
});

describe('the vocabulary is the block shapes a pick fills, one implementation behind two doors', () => {
	it('offers the turns a shorthand mints, and the things a caret inserts', () => {
		const { field, view, state } = leaf('');
		typeAt(field, view, 0, '/');
		expect(state()?.items).toEqual([
			'heading',
			'subheading',
			'list',
			'numbered-list',
			'quote',
			'code',
			'table',
			'equation',
			'inline-equation',
			'footnote'
		]);
		field.destroy();
	});

	/** Type `name` as a trigger run at the head of the block holding USV `pos`, and pick
	 *  it. What each case asserts is that the pick lands what the shorthand lands. */
	function pick(field: FieldController, view: EditorView, pos: number, name: string): void {
		field.setCaret(pos);
		type(view, `/${name}`);
		press(view, 'Enter');
	}

	it.each([
		['quote', [{ container: 'quote' }]],
		['list', [{ container: 'list_item', attrs: { ordered: false, start: 1, ordinal: 0 } }]],
		['numbered-list', [{ container: 'list_item', attrs: { ordered: true, start: 1, ordinal: 0 } }]]
	])('`/%s` wraps the block in the container its shorthand opens', (name, containers) => {
		const { field, view } = leaf('alpha');
		pick(field, view, 0, name);
		const stored = field.getContent();
		expect(stored.text).toBe('alpha');
		expect(levelsOf(stored)[0]).toEqual(containers);
		field.destroy();
	});
});

describe('a name is offered only where its command would run', () => {
	it("offers the lists and the islands past a block's head, the rest turning the block", () => {
		const { field, view, state } = leaf('para');
		typeAt(field, view, 4, ' /');
		expect(state()?.items).toEqual([
			'list',
			'numbered-list',
			'table',
			'equation',
			'inline-equation',
			'footnote'
		]);
		field.destroy();
	});

	it('a retyping pick on a first item turns the whole list and consumes the run', () => {
		const { field, view } = leaf('- alpha\n- beta');
		field.setCaret(0);
		type(view, '/numbered');
		field.slashPick('numbered-list');
		expect(view.state.doc.toString()).toBe(
			'doc(ordered_list(list_item(paragraph("alpha")), list_item(paragraph("beta"))))'
		);
		field.destroy();
	});
});

// The shorthand's head guard is a prefix's: `- ` firing mid-sentence would eat a dash.
// A pick is a gesture at the caret the writer has, so a list pick runs anywhere in the
// block and the guard stays with the shorthand (`inputrules.test.ts`).
describe('a list pick runs at any caret in the block', () => {
	/** The `list_item` container an item at `ordinal` carries. */
	const item = (ordered: boolean, ordinal = 0) => ({
		container: 'list_item',
		attrs: { ordered, start: 1, ordinal }
	});

	describe.each([
		['list', false],
		['numbered-list', true]
	] as const)('`/%s`', (name, ordered) => {
		it("at a block's head, wraps it in place", () => {
			const { field, view, state } = leaf('alpha beta');
			typeAt(field, view, 0, `/${name}`);
			expect(state()?.items).toContain(name);
			press(view, 'Enter');
			const stored = field.getContent();
			expect(stored.text).toBe('alpha beta');
			expect(levelsOf(stored)).toEqual([[item(ordered)]]);
			field.destroy();
		});

		it('mid-block, wraps the whole block rather than splitting it', () => {
			const { field, view, state } = leaf('alpha beta');
			typeAt(field, view, 6, `/${name}`);
			expect(state()?.items).toContain(name);
			press(view, 'Enter');
			const stored = field.getContent();
			expect(stored.text).toBe('alpha beta');
			expect(levelsOf(stored)).toEqual([[item(ordered)]]);
			// The caret stays where the run was.
			const { $head } = view.state.selection;
			expect($head.parent.textContent.slice($head.parentOffset)).toBe('beta');
			field.destroy();
		});

		it('at the end of a non-empty block, opens a fresh empty item below it', () => {
			const { field, view, state } = leaf('alpha');
			typeAt(field, view, 5, ` /${name}`);
			expect(state()?.items).toContain(name);
			press(view, 'Enter');
			const stored = field.getContent();
			expect(stored.text).toBe('alpha \n');
			expect(levelsOf(stored)).toEqual([[], [item(ordered)]]);
			// The caret is in the fresh item, where its text goes.
			const { $head } = view.state.selection;
			expect($head.parent.content.size).toBe(0);
			expect($head.node(-1).type.name).toBe('list_item');
			field.destroy();
		});
	});
});

describe('the query filters, and a miss draws nothing', () => {
	it('keeps every key with the body while nothing is offered', () => {
		const { field, view, state } = leaf('');
		typeAt(field, view, 0, '/zzz');
		expect(state()?.items).toEqual([]);
		// A surface only a keyboard can reach is worse than no surface: the run is live
		// and undrawn, so it claims none of the keys it claims over offers.
		for (const key of ['ArrowDown', 'ArrowUp']) {
			expect(
				view.someProp('handleKeyDown', (f) => f(view, new KeyboardEvent('keydown', { key })))
			).toBeFalsy();
		}
		view.focus();
		press(view, 'Escape');
		expect(leaving(view)).toBe(true);
		press(view, 'Enter');
		// Enter split the paragraph rather than inserting: no offer, no pick.
		expect(field.getContent().islands ?? []).toHaveLength(0);
		expect(field.getContent().text).toBe('/zzz\n');
		field.destroy();
	});

	it('closes on a space: a menu that survives one eats a sentence', () => {
		const { field, view, state } = leaf('');
		typeAt(field, view, 0, '/ta ');
		expect(state()).toBeUndefined();
		field.destroy();
	});

	// Over a vocabulary of its own, so the rule is stated rather than illustrated by
	// whichever names the menu happens to carry.
	it('matches a case-insensitive prefix of the name or of any of its words', () => {
		const vocab = ['table', 'numbered-list', 'footnote'];
		expect(filterItems(vocab, 'TAB')).toEqual(['table']);
		// The noun a writer has, wherever it sits in the name.
		expect(filterItems(vocab, 'list')).toEqual(['numbered-list']);
		// A prefix and not a substring: `note` is inside `footnote` and completes nothing.
		expect(filterItems(vocab, 'note')).toEqual([]);
		expect(filterItems(vocab, '')).toEqual(vocab);
		// The drawn name counts, in whatever language it is drawn.
		expect(filterItems(vocab, 'tab', () => 'Liste numérotée')).toEqual(['table']);
		expect(filterItems(['table'], 'lis', () => 'Liste numérotée')).toEqual(['table']);
	});
});

describe('a dismissal edits no text; a pick consumes exactly the run', () => {
	it('an Escape sticks: the run is gone, so typing on does not raise it again', () => {
		const { field, view, state } = leaf('');
		typeAt(field, view, 0, '/ta');
		press(view, 'Escape');
		expect(state()).toBeUndefined();
		type(view, 'b');
		// Escape says the `/` was prose. Recomputing the run from the text before the
		// caret would overrule that on the next keystroke.
		expect(state()).toBeUndefined();
		expect(field.getContent().text).toBe('/tab');
		field.destroy();
	});

	it("the arrows are the menu's while it is open, and walk it as a ring", () => {
		const { field, view, state } = leaf('');
		typeAt(field, view, 0, '/');
		const claimed = (key: string) =>
			view.someProp('handleKeyDown', (f) => f(view, new KeyboardEvent('keydown', { key })));
		expect(claimed('ArrowDown')).toBe(true);
		expect(state()?.index).toBe(1);
		expect(claimed('ArrowUp')).toBe(true);
		expect(state()?.index).toBe(0);
		// A ring, so no press is a no-op: Up off the first row lands on the last.
		expect(claimed('ArrowUp')).toBe(true);
		expect(state()?.index).toBe(state()!.items.length - 1);
		field.destroy();
	});

	it('Enter picks: the run is gone and the island opened, in ONE commit', () => {
		const { field, view, state, commits } = leaf('');
		typeAt(field, view, 0, '/tab');
		expect(state()?.items[0]).toBe('table');
		const before = commits();
		press(view, 'Enter');
		// The delete and the insert are one transaction, so the gesture recompiles the
		// document once rather than through a state with the run's text still in it.
		expect(commits()).toBe(before + 1);
		// The empty block the run was typed in is replaced, and a paragraph after the
		// island is the exit.
		expect(field.getContent().blocks.map((l) => l.kind)).toEqual(['para', 'para']);
		field.destroy();
	});

	it('a table pick mints the next island id and lands the caret in the first cell', () => {
		const { doc, field, view } = leaf('para');
		field.setCaret(4);
		view.dispatch(view.state.tr.split(view.state.selection.head));
		type(view, '/table');
		press(view, 'Enter');
		const body = doc.documentCard.body;
		expect(body.islands?.map((i) => i.id)).toEqual(['isl-0']);
		expect(body.islands![0].type).toBe('table');
		const props = body.islands![0].props as TableProps;
		expect(props.columns).toHaveLength(3);
		expect(props.rows).toHaveLength(3);
		// The island opened a line of its own, and a paragraph after it: a block island
		// at the end of a body would otherwise leave nowhere to type.
		expect(body.text).toBe('para\n￼\n');
		expect(body.blocks.map((l) => l.kind)).toEqual(['para', 'para', 'para']);
		// And the caret is in the fresh table rather than on it.
		const focused = (field as FieldController & LeafViews).focusedView();
		expect((field as FieldController & LeafViews).nestedViews()).toContain(focused);
		field.destroy();
	});
});

describe('a pick lands in the container the caret was writing in', () => {
	/** Run `/table` with the trigger typed at the start of the block holding USV `pos`: a
	 *  boundary the menu opens on, and the one that leaves the block's own text intact
	 *  once the run is consumed, so an assertion reads the structure and nothing else. */
	function pick(field: FieldController, view: EditorView, pos: number): void {
		field.setCaret(pos);
		type(view, '/table');
		press(view, 'Enter');
	}

	/** The `list_item` container an item at `ordinal` carries. */
	// No `instance`: a canonical read omits the zero, which every container here is.
	const item = (ordinal: number, ordered = false) => ({
		container: 'list_item',
		attrs: { ordered, start: 1, ordinal }
	});

	it('nests a table in the bullet item the caret was in', () => {
		const { field, view } = leaf('- alpha\n- beta');
		pick(field, view, 0);
		const stored = field.getContent();
		// Three lines, no exit paragraph: a fourth would be an empty continuation of item 0,
		// which the reference quill typesets as an unnumbered paragraph.
		expect(stored.text).toBe('alpha\n￼\nbeta');
		expect(stored.blocks.map((l) => l.kind)).toEqual(['para', 'para', 'para']);
		expect(levelsOf(stored)[1]).toEqual([item(0)]);
		// The caret lands in the fresh cell all the same.
		const focused = (field as FieldController & LeafViews).focusedView();
		expect((field as FieldController & LeafViews).nestedViews()).toContain(focused);
		field.destroy();
	});
});
