// @vitest-environment jsdom
// Behavioral input-rule coverage, which is the only kind there is: counting the mounted
// rules proves nothing, a rule that fires at the wrong position still being one rule.
// Typing is simulated the way the browser drives it: per-char through `handleTextInput`
// (the inputrules plugin's entry), falling back to a plain insert when no rule claims
// the char.
import { describe, it, expect } from 'vitest';
import { EditorState, Selection, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { blockSchema, createField, inputRulesPlugin, proseLeafPlugins } from '$lib/core/codec';
import type { FieldController, LeafViews } from '$lib/core/codec';
import type { TableProps } from '@quillmark/wasm';
import { gridOf, rowCells, rowCount } from '$lib/core/codec/table.js';
import { md, mount, press, quill, representable, type } from './_util.js';

function mountView(): EditorView {
	const state = EditorState.create({
		doc: blockSchema.nodes.doc.create(null, blockSchema.nodes.paragraph.create()),
		plugins: [inputRulesPlugin(blockSchema)]
	});
	return new EditorView(document.createElement('div'), { state });
}

// Mid-sentence, after a non-space char, after a char equal to the captured text, at
// line start, and with a char typed after the closing delimiter.
describe('mark input rules fire with exact positions', () => {
	it.each([
		['.*.*', 'doc(paragraph(".", em(".")))'],
		['a **b**', 'doc(paragraph("a ", strong("b")))'],
		['x ~~y~~', 'doc(paragraph("x ", strike("y")))'],
		['x `y`', 'doc(paragraph("x ", code("y")))'],
		['a *b* c', 'doc(paragraph("a ", em("b"), " c"))'],
		['a _em_', 'doc(paragraph("a ", em("em")))'],
		['dunder__init__', 'doc(paragraph("dunder__init__"))'],
		['10*20*30', 'doc(paragraph("10*20*30"))'],
		['2 * 3 * 4', 'doc(paragraph("2 * 3 * 4"))'],
		['a ~~ b ~~', 'doc(paragraph("a ~~ b ~~"))'],
		['a *b c*', 'doc(paragraph("a ", em("b c")))']
	])('%s', (typed, shape) => {
		const view = mountView();
		type(view, typed);
		expect(view.state.doc.toString()).toBe(shape);
		view.destroy();
	});
});

// A typed URL links on the space that closes it, as a paste over a selection does.
describe('a typed URL links on the space after it', () => {
	const href = (view: EditorView): string[] => {
		const out: string[] = [];
		view.state.doc.descendants((node) => {
			for (const mark of node.marks) if (mark.type.name === 'link') out.push(mark.attrs.href);
		});
		return out;
	};

	it.each([
		['see https://example.com/a?b=1 ', 'https://example.com/a?b=1', 'https://example.com/a?b=1'],
		['www.example.com. ', 'www.example.com', 'https://www.example.com'],
		['(mailto:x@y.z) ', null, null],
		['(https://example.com) ', 'https://example.com', 'https://example.com']
	])('%s', (typed, text, link) => {
		const view = mountView();
		type(view, typed);
		expect(view.state.doc.textContent).toBe(typed);
		expect(href(view)).toEqual(link ? [link] : []);
		if (text) {
			let linked = '';
			view.state.doc.descendants((node) => {
				if (node.marks.some((m) => m.type.name === 'link')) linked += node.text;
			});
			expect(linked).toBe(text);
		}
		view.destroy();
	});
});

// A heading holds no `hard_break` (`schema.ts`), and `setBlockType` clears what a new
// type cannot hold by deleting it — which joins the text either side with nothing. The
// retype spaces the break first, which is what the break becomes at every other door.
describe('`## ` over a paragraph carrying a break', () => {
	it('spaces the break rather than running the words together', () => {
		const view = mountView();
		type(view, 'line one');
		view.dispatch(view.state.tr.replaceSelectionWith(blockSchema.nodes.hard_break.create()));
		type(view, 'line two');
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)));
		type(view, '## ');
		expect(view.state.doc.toString()).toBe('doc(heading("line one line two"))');
		expect(view.state.doc.firstChild?.attrs.level).toBe(2);
		expect(representable(view.state)).toBe(true);
		view.destroy();
	});
});

// A code block is the one block a gap cursor will not sit beside, so a fence at the end
// of a body strands the caret harder than a divider would: no arrow key reaches past it.
// The rule therefore mints the same exit `---` and a block island do. It fires on Enter,
// so the language typed after the backticks is there to keep.
describe('the ` ``` ` fence shorthand', () => {
	function leafView(): EditorView {
		const state = EditorState.create({
			doc: blockSchema.nodes.doc.create(null, blockSchema.nodes.paragraph.create()),
			plugins: proseLeafPlugins(blockSchema, { inline: false })
		});
		return new EditorView(document.createElement('div'), { state });
	}

	it('opens the paragraph after it, so the end of a body is not a dead end', () => {
		const view = leafView();
		type(view, '```');
		press(view, 'Enter');
		expect(view.state.doc.toString()).toBe('doc(code_block, paragraph)');
		expect(view.state.doc.firstChild!.attrs.lang).toBe(null);
		// The caret stays in the fence, not in the exit it minted.
		expect(view.state.selection.$from.parent.type.name).toBe('code_block');
		view.destroy();
	});

	it('keeps the language typed after the backticks', () => {
		const view = leafView();
		type(view, '```rust');
		press(view, 'Enter');
		expect(view.state.doc.toString()).toBe('doc(code_block, paragraph)');
		expect(view.state.doc.firstChild!.attrs.lang).toBe('rust');
		view.destroy();
	});
});

// A shorthand is a prefix, so it fires at a block's head alone: mid-sentence it would eat
// a dash. The slash menu's list pick runs at any caret (`slash.test.ts`); this door
// keeps the guard.
it('a list shorthand stays literal past the head of a block', () => {
	const view = mountView();
	type(view, 'alpha - ');
	expect(view.state.doc.toString()).toBe('doc(paragraph("alpha - "))');
	view.destroy();
});

// A list shorthand at the head of an item that already exists is the item's: wrapping
// there would mint an item whose only content is another item. On a first item it
// retypes the list; on a later one the other kind sinks it into a sub-list, under the
// previous sibling, which is the shape a nesting has. A marker the item already shows
// is taken as typed.
describe('the list shorthands at the head of an existing item', () => {
	/** A view over `markdown`'s list, typed, caret at the head of item `index`. */
	function itemView(lines: string[], index = 0): EditorView {
		const view = mountView();
		lines.forEach((line, i) => {
			if (i) view.dispatch(view.state.tr.split(view.state.selection.from, 2));
			type(view, line);
		});
		let at = -1;
		let seen = 0;
		view.state.doc.descendants((node, pos) => {
			if (node.type.name === 'paragraph' && seen++ === index) at = pos + 1;
			return at < 0;
		});
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
		return view;
	}

	it('`1. ` on a first item numbers a bulleted list, every item with it', () => {
		const view = itemView(['- alpha', 'beta'], 0);
		type(view, '1. ');
		expect(view.state.doc.toString()).toBe(
			'doc(ordered_list(list_item(paragraph("alpha")), list_item(paragraph("beta"))))'
		);
		view.destroy();
	});

	it('numbers typed down a list read as the list they spell, not "2. 2. Second"', () => {
		const view = mountView();
		type(view, '1. First');
		view.dispatch(view.state.tr.split(view.state.selection.from, 2));
		type(view, '2. Second');
		view.dispatch(view.state.tr.split(view.state.selection.from, 2));
		type(view, '3. Third');
		expect(view.state.doc.toString()).toBe(
			'doc(ordered_list(list_item(paragraph("First")), list_item(paragraph("Second")), list_item(paragraph("Third"))))'
		);
		view.destroy();
	});

	it('`N. ` on a first item sets where the list counts from, back to 1 included', () => {
		const view = itemView(['7. alpha', 'beta']);
		type(view, '1. ');
		expect(view.state.doc.child(0).attrs.start).toBe(1);
		expect(view.state.doc.textContent).toBe('alphabeta');
		view.destroy();
	});

	it('the other kind on a later item opens a sub-list under the item above', () => {
		const view = itemView(['1. alpha', 'beta'], 1);
		type(view, '- ');
		expect(view.state.doc.toString()).toBe(
			'doc(ordered_list(list_item(paragraph("alpha"), bullet_list(list_item(paragraph("beta"))))))'
		);
		expect(representable(view.state)).toBe(true);
		view.destroy();
	});
});

// `---` replaces its whole block, which is what the other block shorthands never do:
// a divider holds no content to retype into. So the cases are about what it consumes.
describe('the `---` divider shorthand', () => {
	it('replaces its block and opens the paragraph after it', () => {
		const view = mountView();
		type(view, '---');
		expect(view.state.doc.toString()).toBe('doc(horizontal_rule, paragraph)');
		// The caret is in the exit, not on the divider.
		expect(view.state.selection.$from.parent.type.name).toBe('paragraph');
		view.destroy();
	});
});

// The press right after a rule fired is where a writer says the shorthand guessed wrong,
// so Backspace there leaves the text it consumed. Driven through a leaf's whole stack,
// where the body's own Backspace chain would otherwise answer first.
describe('a `# ` line', () => {
	const line = (typed: string) => {
		const state = EditorState.create({
			doc: blockSchema.nodes.doc.create(null, blockSchema.nodes.paragraph.create()),
			plugins: proseLeafPlugins(blockSchema, { inline: false })
		});
		const view = new EditorView(document.createElement('div'), { state });
		type(view, typed);
		return view;
	};

	it('is text until Enter makes it a heading and goes on under it', () => {
		const view = line('# Results');
		expect(view.state.doc.toString()).toBe('doc(paragraph("# Results"))');
		press(view, 'Enter');
		expect(view.state.doc.toString()).toBe('doc(heading("Results"), paragraph)');
		expect(view.state.doc.firstChild?.attrs.level).toBe(1);
		expect(view.state.selection.$from.parent.type.name).toBe('paragraph');
		view.destroy();
	});

	it('parts at the caret, and says nothing with nothing on it', () => {
		const view = line('# Two three');
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 6)));
		press(view, 'Enter');
		expect(view.state.doc.toString()).toBe('doc(heading("Two"), paragraph(" three"))');
		view.destroy();
		const bare = line('# ');
		press(bare, 'Enter');
		expect(bare.state.doc.toString()).not.toContain('heading');
		bare.destroy();
	});
});

describe('an undo after a list a shorthand made', () => {
	it.each(['- ', '1. '])('leaves the typed `%s`', (typed) => {
		const doc = quill().seedDocument();
		doc.replace({}, md(''));
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		const { view } = field as FieldController & LeafViews;
		type(view, typed);
		expect(field.getContent().text).toBe('');
		press(view, 'z', { ctrlKey: true });
		expect(view.state.doc.toString()).toBe(`doc(paragraph("${typed}"))`);
		press(view, 'y', { ctrlKey: true });
		expect(view.state.doc.firstChild!.type.name).toMatch(/_list$/);
		field.destroy();
	});
});

describe('a typed URL links on the Enter after it', () => {
	it('and the line goes on under it', () => {
		const state = EditorState.create({
			doc: blockSchema.nodes.doc.create(null, blockSchema.nodes.paragraph.create()),
			plugins: proseLeafPlugins(blockSchema, { inline: false })
		});
		const view = new EditorView(document.createElement('div'), { state });
		type(view, 'see www.birdorbs.com.');
		press(view, 'Enter');
		const doc = view.state.doc;
		expect(doc.toString()).toBe('doc(paragraph("see ", link("www.birdorbs.com"), "."), paragraph)');
		view.destroy();
	});
});

describe('Backspace right after a shorthand takes it back', () => {
	function leafView(schema = blockSchema, inline = false): EditorView {
		const state = EditorState.create({
			doc: schema.nodes.doc.create(null, schema.nodes.paragraph.create()),
			plugins: proseLeafPlugins(schema, { inline })
		});
		return new EditorView(document.createElement('div'), { state });
	}

	it.each(['## ', '1. ', '---', 'a **b**'])('%s', (typed) => {
		const view = leafView();
		type(view, typed);
		expect(view.state.doc.toString()).not.toBe(`doc(paragraph("${typed}"))`);
		press(view, 'Backspace');
		expect(view.state.doc.toString()).toBe(`doc(paragraph("${typed}"))`);
		view.destroy();
	});

	it('only on that press: a keystroke between keeps the shorthand', () => {
		const view = leafView();
		type(view, '## x');
		// The browser's own deletion of the `x`, which no keymap claims.
		view.dispatch(view.state.tr.delete(1, 2));
		press(view, 'Backspace');
		// The heading's own Backspace answers instead: its shape goes, and the `## ` the
		// shorthand consumed stays consumed.
		expect(view.state.doc.toString()).toBe('doc(paragraph)');
		view.destroy();
	});
});

// A pipe table typed line by line is the table a paste of the same lines lands: the Enter
// closing its delimiter row turns the two lines into a table island, and the caret goes on
// into the body row the Enter was opening.
describe('a pipe table typed as markdown', () => {
	function body() {
		const doc = quill().seedDocument();
		doc.replace({}, md('para'));
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		const views = field as FieldController & LeafViews;
		const view = views.view;
		view.focus();
		view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
		press(view, 'Enter');
		return { field, view, cells: () => views.nestedViews() };
	}

	/** Each typed line, an Enter after every one. */
	function lines(view: EditorView, ...typed: string[]): void {
		for (const line of typed) {
			type(view, line);
			press(view, 'Enter');
		}
	}

	function tableOf(field: FieldController) {
		const island = field.getContent().islands?.[0];
		if (!island) return undefined;
		const grid = gridOf(island.props as TableProps, island.slots ?? null);
		return {
			grid,
			text: Array.from({ length: rowCount(grid) }, (_, r) => rowCells(grid, r).map((c) => c.text))
		};
	}

	it('the Enter after the delimiter row makes the table, and the caret is in its body row', () => {
		const { field, view, cells } = body();
		lines(view, '| Role | Name |', '|---|---|');
		expect(tableOf(field)?.text).toEqual([
			['Role', 'Name'],
			['', '']
		]);
		expect(view.state.doc.textContent).not.toContain('|');
		const first = cells()[2]!;
		expect(first.hasFocus()).toBe(true);
		type(first, 'Primary');
		expect(tableOf(field)?.text[1]).toEqual(['Primary', '']);
		field.destroy();
	});

	it('the delimiter row sets the alignments, and a header cell keeps its marks and an escaped pipe', () => {
		const { field, view } = body();
		lines(view, 'Role | **Unit** | A\\|B', ':--- | ---: | :-:');
		const table = tableOf(field)!;
		expect(table.text[0]).toEqual(['Role', 'Unit', 'A|B']);
		expect(table.grid.header[1]!.marks).toEqual([{ start: 0, end: 4, type: 'strong' }]);
		expect(table.grid.aligns).toEqual(['left', 'right', 'center']);
		field.destroy();
	});
});

// The second dollar makes the equation, but for one that opens on a digit, which waits to be told
// from a sum of money by what is typed next.
describe('dollars around TeX are an equation', () => {
	const equations = (view: EditorView) => {
		const out: unknown[] = [];
		view.state.doc.descendants((node) => {
			if (node.type.name === 'island_inline') out.push(node.attrs.props);
		});
		return out;
	};

	it.each([
		['where $\\alpha + 1$.', [{ tex: '\\alpha + 1' }], 'where \uFFFC.'],
		['so $2x$ is', [{ tex: '2x' }], 'so \uFFFC is'],
		['pay $a\\$b$ now', [{ tex: 'a\\$b' }], 'pay \uFFFC now'],
		['so $5\\% + 5%$ is', [{ tex: '5\\% + 5\\%' }], 'so \uFFFC is'],
		['so $$a+b$$', [{ display: true, tex: 'a+b' }], 'so \uFFFC']
	])('%s', (typed, props, text) => {
		const view = mountView();
		type(view, typed);
		expect(equations(view)).toEqual(props);
		expect(view.state.doc.textBetween(0, view.state.doc.content.size, '', '\uFFFC')).toBe(text);
		view.destroy();
	});

	it.each(['from $20 to $30', 'a $ x $ b', '`$x$'])('%s stays as typed', (typed) => {
		const view = mountView();
		type(view, typed);
		expect(view.state.doc.textContent).toBe(typed);
		view.destroy();
	});
});
