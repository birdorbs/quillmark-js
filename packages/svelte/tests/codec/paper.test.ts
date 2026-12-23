// @vitest-environment jsdom
// What a paper's body holds past prose, under one edit beside it and under the keys that reach it:
// figures and their captions, labels, references, equations, raised and lowered text. Each is
// something the leaf keeps while the writer edits elsewhere, in the body, a title, a list row and a
// table cell alike.
import { describe, it, expect } from 'vitest';
import { NodeSelection, Selection, TextSelection } from 'prosemirror-state';
import { setBlockType } from 'prosemirror-commands';
import { undo } from 'prosemirror-history';
import type { EditorView } from 'prosemirror-view';
import type { Content, Document } from '@quillmark/wasm';
import { createField, type FieldController, type LeafViews } from '$lib/core/codec';
import { gridOf, islandOf, mergeCells, type TableGrid } from '$lib/core/codec/table.js';
import { core, example, md, mount, press, quill, viewOf } from './_util.js';

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

interface Leaf {
	doc: Document;
	view: EditorView;
	cells(): EditorView[];
	markdown(): string;
	destroy(): void;
}

function body(markdown: string): Leaf {
	const doc = example();
	doc.replace({}, md(markdown));
	const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
	return {
		doc,
		view: viewOf(field),
		cells: () => (field as FieldController & LeafViews).nestedViews(),
		markdown: () => core.exportMarkdown(doc.main.body) as string,
		destroy: () => field.destroy()
	};
}

/** The caret put `offset` into the first textblock whose text is `text`, at its end by default. */
function caretIn(view: EditorView, text: string, offset = text.length): void {
	let at = -1;
	view.state.doc.descendants((node, pos) => {
		if (at < 0 && node.isTextblock && node.textContent === text) at = pos + 1;
	});
	expect(at, `a line reading "${text}"`).toBeGreaterThan(0);
	view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at + offset)));
}

/** Each character of `text` typed, a rule or a menu given its say. */
function type(view: EditorView, text: string): void {
	for (const ch of text) {
		const { from, to } = view.state.selection;
		const plain = () => view.state.tr.insertText(ch, from, to);
		if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, plain)))
			view.dispatch(plain());
	}
}

const insert = (view: EditorView, text: string) => view.dispatch(view.state.tr.insertText(text));

/** Each textblock's type and text, with the figure depth it stands at. */
function lines(view: EditorView): string[] {
	const out: string[] = [];
	view.state.doc.descendants((node, pos) => {
		if (!node.isTextblock) return true;
		const $pos = view.state.doc.resolve(pos);
		let deep = 0;
		for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === 'figure') deep++;
		out.push(`${'>'.repeat(deep)}${node.type.name}:${node.textContent}`);
		return false;
	});
	return out;
}

const PAPER: Record<string, string> = {
	'a labelled heading': '## Methods {#sec:m}',
	'an unnumbered heading': '## Thanks {.unnumbered}',
	'a labelled equation': '$$a+b$$ {#eq:s}',
	'an image at a width': '![d](sun.png){width=60%}',
	'a captioned image': '![d](sun.png)\n\n: The Sun. {#fig:sun placement=top}',
	'a captioned table': '| a |\n| --- |\n| 1 |\n\n: Totals. {#tbl:t span=page}',
	'a captioned listing': '```rust\nfn f() {}\n```\n\n: Code. {#lst:f}',
	'a citation': 'As [@smith, p. 7] shows.',
	'a cross-reference': 'As @fig:sun shows.',
	'raised and lowered text': 'H<sub>2</sub>O and x<sup>2</sup>',
	'a citation in a note': 'Noted[^1].\n\n[^1]: See [@smith] and $x$.',
	'a citation in a cell': '| a |\n| --- |\n| v [@smith] $x$ |'
};

describe('an edit beside it', () => {
	for (const [name, markdown] of Object.entries(PAPER))
		it(`leaves ${name} as it was written`, () => {
			const leaf = body(`Lead\n\n${markdown}`);
			const before = leaf.markdown();
			caretIn(leaf.view, 'Lead');
			insert(leaf.view, 'er');
			expect(leaf.markdown()).toBe(before.replace('Lead', 'Leader'));
			leaf.destroy();
		});
});

describe('a caption', () => {
	const FIGURE = '```\nx\n```\n\n: The caption. {#fig:x}\n\nAfter';

	it('outside a figure, or in one of any other shape, is the paragraph it prints as', () => {
		const stray = md('One\n\nTwo\n\nThree');
		const content: Content = {
			...stray,
			blocks: [
				{ ...stray.blocks[0]!, path: ['f0'], kind: 'caption' },
				{ ...stray.blocks[1]!, path: ['f0'], kind: 'caption' },
				{ ...stray.blocks[2]!, kind: 'caption' }
			] as Content['blocks'],
			containers: [{ id: 'f0', kind: 'figure' }]
		};
		const doc = example();
		doc.replace({}, content);
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		const view = viewOf(field);
		expect(lines(view)).toEqual(['paragraph:One', 'paragraph:Two', 'paragraph:Three']);
		caretIn(view, 'One');
		insert(view, '!');
		expect(doc.main.body.blocks.map((b) => b.kind)).toEqual(['para', 'para', 'para']);
		field.destroy();
	});

	it('stored over its block stays there, and goes above it with the figure', () => {
		const doc = example();
		doc.replace({}, {
			text: 'Code.\nx\nAfter',
			blocks: [
				{ id: 'b0', kind: 'caption', path: ['f0'] },
				{ id: 'b1', kind: 'code', path: ['f0'] },
				{ id: 'b2', kind: 'para' }
			],
			containers: [{ id: 'f0', kind: 'figure', attrs: { label: 'lst:x' } }]
		} as Content);
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		const view = viewOf(field);
		caretIn(view, 'After');
		insert(view, '!');
		expect(lines(view)).toEqual(['>caption:Code.', '>code_block:x', 'paragraph:After!']);
		expect(doc.main.body.blocks.map((b) => b.kind)).toEqual(['caption', 'code', 'para']);
		caretIn(view, 'x');
		setBlockType(view.state.schema.nodes.paragraph!)(view.state, view.dispatch);
		expect(lines(view)).toEqual(['paragraph:Code.', 'paragraph:x', 'paragraph:After!']);
		field.destroy();
	});

	it('Enter leaves the figure, taking what stands after the caret', () => {
		const leaf = body(FIGURE);
		caretIn(leaf.view, 'The caption.', 4);
		press(leaf.view, 'Enter');
		expect(lines(leaf.view)).toEqual([
			'>code_block:x',
			'>caption:The ',
			'paragraph:caption.',
			'paragraph:After'
		]);
		expect(leaf.view.state.selection.$from.parent.textContent).toBe('caption.');
		leaf.destroy();
	});

	it('takes no shorthand', () => {
		const leaf = body(FIGURE);
		caretIn(leaf.view, 'The caption.', 0);
		insert(leaf.view, '#');
		const { from, to } = leaf.view.state.selection;
		const taken = leaf.view.someProp('handleTextInput', (f) =>
			f(leaf.view, from, to, ' ', () => leaf.view.state.tr)
		);
		expect(taken).toBeFalsy();
		expect(lines(leaf.view)[1]).toBe('>caption:#The caption.');
		leaf.destroy();
	});

	it('no delete joins a line across its edges', () => {
		const leaf = body(`${SUN}\n\n: Cap.\n\nAfter`);
		const before = leaf.markdown();
		caretIn(leaf.view, 'Cap.', 0);
		press(leaf.view, 'Backspace');
		atPicture(leaf.view, 'after');
		press(leaf.view, 'Delete');
		caretIn(leaf.view, 'After', 0);
		press(leaf.view, 'Backspace');
		expect(leaf.markdown()).toBe(before);
		leaf.destroy();
	});

	it('emptied, a Backspace takes it and leaves a labelled figure', () => {
		const leaf = body(`${SUN}\n\n: C {#fig:sun}`);
		caretIn(leaf.view, 'C');
		const { from } = leaf.view.state.selection;
		leaf.view.dispatch(leaf.view.state.tr.delete(from - 1, from));
		press(leaf.view, 'Backspace');
		expect(lines(leaf.view)).toEqual(['>paragraph:']);
		leaf.destroy();
	});
});

const SUN = '![d](sun.png)';

/** The caret on one side of the body's first picture. */
function atPicture(view: EditorView, side: 'before' | 'after'): void {
	let at = -1;
	view.state.doc.descendants((node, pos) => {
		if (at < 0 && node.type.name === 'island_inline') at = pos;
	});
	const pos = side === 'before' ? at : at + 1;
	view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
}

describe('a figure holds one thing', () => {
	it.each([
		['after', ['>paragraph:', '>caption:The Sun.', 'paragraph:ab']],
		['before', ['paragraph:ab', '>paragraph:', '>caption:The Sun.']]
	] as const)('text typed %s its picture goes on a line beside it', (side, expected) => {
		const leaf = body(`${SUN}\n\n: The Sun.`);
		atPicture(leaf.view, side);
		type(leaf.view, 'ab');
		expect(lines(leaf.view)).toEqual(expected);
		leaf.destroy();
	});

	it('Enter at its picture opens a line there', () => {
		const leaf = body(`${SUN}\n\n: The Sun.`);
		atPicture(leaf.view, 'after');
		press(leaf.view, 'Enter');
		expect(lines(leaf.view)).toEqual(['>paragraph:', '>caption:The Sun.', 'paragraph:']);
		leaf.destroy();
	});

	it('its picture deleted, its caption stays as a paragraph, and an undo brings both back', () => {
		const leaf = body(`Lead\n\n${SUN}\n\n: The Sun. {#fig:sun}\n\nTail`);
		const before = leaf.markdown();
		let at = -1;
		leaf.view.state.doc.descendants((node, pos) => {
			if (node.type.name === 'island_inline') at = pos;
		});
		const { doc, tr } = leaf.view.state;
		leaf.view.dispatch(tr.setSelection(NodeSelection.create(doc, at)));
		press(leaf.view, 'Backspace');
		expect(lines(leaf.view)).toEqual([
			'paragraph:Lead',
			'paragraph:',
			'paragraph:The Sun.',
			'paragraph:Tail'
		]);
		undo(leaf.view.state, leaf.view.dispatch);
		expect(leaf.markdown()).toBe(before);
		leaf.destroy();
	});

	it('a code block retyped as text takes the figure with it', () => {
		const leaf = body('```\nx\n```\n\n: Code.');
		caretIn(leaf.view, 'x');
		setBlockType(leaf.view.state.schema.nodes.paragraph!)(leaf.view.state, leaf.view.dispatch);
		expect(lines(leaf.view)).toEqual(['paragraph:x', 'paragraph:Code.']);
		leaf.destroy();
	});

	it('blocks pasted at its picture go under it', () => {
		const leaf = body(`${SUN}\n\n: The Sun.`);
		atPicture(leaf.view, 'after');
		leaf.view.pasteHTML('<h2>One</h2><p>Two</p>', new Event('paste') as ClipboardEvent);
		expect(leaf.view.state.doc.check()).toBeUndefined();
		expect(lines(leaf.view)).toEqual([
			'>paragraph:',
			'>caption:The Sun.',
			'heading:One',
			'paragraph:Two'
		]);
		leaf.destroy();
	});
});

describe('a label', () => {
	const headings = (doc: Document) =>
		doc.main.body.blocks.map((b) => (b.kind === 'heading' ? (b.attrs.label ?? null) : b.kind));

	it('stays with the first half of a split', () => {
		const leaf = body('## Methods {#sec:m}');
		caretIn(leaf.view, 'Methods', 4);
		press(leaf.view, 'Enter');
		expect(headings(leaf.doc)).toEqual(['sec:m', null]);
		leaf.destroy();
	});

	it('goes from a copy pasted above its original', () => {
		const leaf = body('Lead\n\n## Methods {#sec:m}');
		const heading = leaf.view.state.doc.child(1);
		leaf.view.dispatch(leaf.view.state.tr.insert(0, heading));
		expect(headings(leaf.doc)).toEqual([null, 'para', 'sec:m']);
		undo(leaf.view.state, leaf.view.dispatch);
		expect(headings(leaf.doc)).toEqual(['para', 'sec:m']);
		leaf.destroy();
	});

	it('goes from a copied figure and a copied equation', () => {
		const leaf = body('```\nx\n```\n\n: C {#fig:x}\n\n$$a$$ {#eq:a}');
		const { view } = leaf;
		const all = Selection.fromJSON(view.state.doc, { type: 'all' });
		const { dom } = view.serializeForClipboard(all.content());
		view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
		press(view, 'Enter');
		view.pasteHTML(dom.innerHTML, new Event('paste') as ClipboardEvent);
		const { containers, islands } = leaf.doc.main.body;
		expect(containers!.map((c) => (c.kind === 'figure' ? c.attrs?.label : c.kind))).toEqual([
			'fig:x',
			undefined
		]);
		expect(islands!.map((i) => (i.props as { label?: string }).label)).toEqual(['eq:a', undefined]);
		leaf.destroy();
	});

	it('a heading retyped to another level keeps', () => {
		const leaf = body('## Methods {#sec:m}');
		caretIn(leaf.view, 'Methods', 0);
		insert(leaf.view, '###');
		const { from, to } = leaf.view.state.selection;
		leaf.view.someProp('handleTextInput', (f) =>
			f(leaf.view, from, to, ' ', () => leaf.view.state.tr)
		);
		expect(leaf.markdown().trim()).toBe('### Methods {#sec:m}');
		leaf.destroy();
	});
});

// ── References ──────────────────────────────────────────────────────────────

function selectAtom(view: EditorView): HTMLInputElement {
	let at = -1;
	view.state.doc.descendants((node, pos) => {
		if (at < 0 && node.type.name === 'island_inline') at = pos;
	});
	view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
	return view.dom.querySelector<HTMLInputElement>('.qm-atom-input')!;
}

function commit(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('change'));
}

describe('a reference', () => {
	const held = (view: EditorView) => view.dom.querySelector<HTMLElement>('.qm-atom-held')!;

	it('draws and edits as it is written', () => {
		const leaf = body('As [@smith, p. 7] shows.');
		const input = selectAtom(leaf.view);
		expect(leaf.view.dom.querySelector('[data-qm-island="ref"]')!.textContent).toBe(
			'[@smith, p. 7]'
		);
		expect(input.value).toBe('[@smith, p. 7]');
		commit(input, '[@smith; @roe, ch. 2]');
		expect(leaf.markdown().trim()).toBe('As [@smith; @roe, ch. 2] shows.');
		leaf.destroy();
	});

	for (const refused of ['smith', '[@smith] and more', '[@a] [@b]', '**x**', '$x$'])
		it(`refuses "${refused}", keeping what was written until it is left`, () => {
			const leaf = body('As [@smith] shows.');
			const before = leaf.markdown();
			const input = selectAtom(leaf.view);
			commit(input, refused);
			expect(leaf.markdown()).toBe(before);
			expect(input.value).toBe(refused);
			expect(held(leaf.view).hidden).toBe(false);
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			expect(input.value).toBe('[@smith]');
			expect(held(leaf.view).hidden).toBe(true);
			leaf.destroy();
		});
});

// ── A line's equations and references ───────────────────────────────────────

describe('a one-line field', () => {
	function title(markdown: string) {
		const doc = example();
		doc.replace({ field: 'title' }, md(markdown));
		const field = createField({
			doc,
			quill: quill(),
			addr: { field: 'title' },
			inline: true,
			container: mount()
		});
		const text = () => (core.exportMarkdown(doc.getStored('title') as Content) as string).trim();
		return { view: viewOf(field), text, destroy: () => field.destroy() };
	}

	it('keeps and edits its equation and its reference', () => {
		const leaf = title('On $x^2$ and [@smith]');
		insert(leaf.view, 'Z');
		expect(leaf.text()).toBe('ZOn $x^2$ and [@smith]');
		commit(selectAtom(leaf.view), 'y^3');
		expect(leaf.text()).toBe('ZOn $y^3$ and [@smith]');
		leaf.destroy();
	});

	it('Backspace selects an equation before it deletes it', () => {
		const leaf = title('On $x^2$!');
		const { doc } = leaf.view.state;
		const end = TextSelection.atEnd(doc).head;
		leaf.view.dispatch(leaf.view.state.tr.setSelection(TextSelection.create(doc, end - 1)));
		press(leaf.view, 'Backspace');
		expect(leaf.view.state.selection).toBeInstanceOf(NodeSelection);
		expect(leaf.text()).toBe('On $x^2$!');
		press(leaf.view, 'Backspace');
		expect(leaf.text()).toBe('On !');
		leaf.destroy();
	});

	it('takes a display equation as one in its line, and no picture', () => {
		const leaf = title('On');
		const from = body('$$a$$ {#eq:a}\n\n![d](a.png)');
		const atoms = from.view.state.doc.children.map((p) => p.firstChild!.toJSON());
		const { schema, tr } = leaf.view.state;
		leaf.view.dispatch(
			tr.insert(
				1,
				atoms.map((json) => schema.nodeFromJSON(json))
			)
		);
		expect(leaf.text()).toBe('$a$On');
		from.destroy();
		leaf.destroy();
	});
});

describe('a table cell', () => {
	const grid = (doc: Document): TableGrid => {
		const [table] = doc.main.body.islands!;
		return gridOf(table!.props as never, table!.slots as never);
	};
	it('keeps its equation under an edit to it and to the cell beside it', () => {
		const leaf = body('| a | b |\n| --- | --- |\n| v $x$ [@smith] | w |');
		const before = grid(leaf.doc);
		for (const view of leaf.cells().slice(2)) insert(view, 'Z');
		const after = grid(leaf.doc);
		expect(after.rows[0]!.map((c) => c.text[0])).toEqual(['Z', 'Z']);
		expect(after.rows[0]![0]!.islands).toEqual(before.rows[0]![0]!.islands);
		expect(leaf.cells()[2]!.dom.querySelector('[data-qm-island="ref"]')!.textContent).toBe(
			'[@smith]'
		);
		leaf.destroy();
	});

	it('merged with another, holds the equations of both', () => {
		const leaf = body('| a | b |\n| --- | --- |\n| v $x$ | w $y$ |');
		const merged = mergeCells(grid(leaf.doc), { r0: 1, c0: 0, r1: 1, c1: 1 });
		const at = leaf.view.state.doc.firstChild!;
		leaf.view.dispatch(
			leaf.view.state.tr.setNodeMarkup(0, null, { ...at.attrs, ...islandOf(merged) })
		);
		const [cell] = grid(leaf.doc).rows[0]!;
		expect(cell!.islands!.map((i) => (i.props as { tex: string }).tex)).toEqual(['x', 'y']);
		leaf.destroy();
	});
});
