// @vitest-environment jsdom
// A figure's controls and the line that makes one: each caption a writer adds, each picker they
// turn, driven through the controls the leaf draws and read off what the store holds.
import { describe, it, expect } from 'vitest';
import { NodeSelection, Selection } from 'prosemirror-state';
import { undo } from 'prosemirror-history';
import type { EditorView } from 'prosemirror-view';
import type { Document } from '@quillmark/wasm';
import {
	createField,
	DEFAULT_FIGURE_STRINGS as S,
	type FieldController,
	type LeafViews
} from '$lib/core/codec';
import { core, example, md, mount, press, quill, viewOf, type, spelled } from './_util.js';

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
		markdown: () => (core.exportMarkdown(doc.documentCard.body) as string).trim(),
		destroy: () => field.destroy()
	};
}

/** The selection put on the first node `named` picks out: the caret in text, the node itself where
 *  it is an atom. */
function select(view: EditorView, name: string): void {
	let at = -1;
	view.state.doc.descendants((node, pos) => {
		if (at < 0 && node.type.name === name) at = pos;
	});
	expect(at, name).toBeGreaterThanOrEqual(0);
	const { doc, tr } = view.state;
	const atom = doc.nodeAt(at)!.isAtom;
	view.dispatch(
		tr.setSelection(
			atom ? NodeSelection.create(doc, at) : Selection.near(doc.resolve(at + 1)) // its first caret
		)
	);
}

const line = (view: EditorView) => view.dom.querySelector<HTMLButtonElement>('.qm-caption-add');
const bar = (view: EditorView) => view.dom.querySelector<HTMLElement>('.qm-figure-bar');
const picker = (view: EditorView, name: string) =>
	bar(view)!.querySelector<HTMLSelectElement>(`select[aria-label="${name}"]`)!;
function choose(view: EditorView, name: string, value: string): void {
	const select = picker(view, name);
	select.value = value;
	select.dispatchEvent(new Event('change', { bubbles: true }));
}

const IMAGE = '![d](sun.png)';
const TABLE = '| a |\n| --- |\n| 1 |';
const CODE = '```rust\nfn f() {}\n```';

describe('the caption line', () => {
	it.each([
		['a picture', IMAGE, 'island_inline'],
		['a table', TABLE, 'island_block'],
		['a code block', CODE, 'code_block']
	])('under %s captions it, the caret in the caption', (_name, markdown, node) => {
		const { view, destroy, ...leaf } = body(`Lead\n\n${markdown}\n\nTail`);
		expect(line(view)).toBeNull();
		select(view, node);
		line(view)!.click();
		type(view, 'The Sun');
		expect(leaf.markdown()).toBe(spelled(`Lead\n\n${markdown}\n\n: The Sun\n\nTail`));
		expect(line(view)).toBeNull();
		destroy();
	});

	it('stands under no paragraph, and nothing already captioned', () => {
		const prose = body('Only words');
		expect(line(prose.view)).toBeNull();
		prose.destroy();
		const { view, destroy } = body(`${IMAGE}\n\n: The Sun.`);
		select(view, 'island_inline');
		expect(line(view)).toBeNull();
		destroy();
	});
});

describe('`: ` on the line under a block', () => {
	/** A body of a table over an empty line, `: ` typed there. */
	function typed() {
		const leaf = body(`${TABLE}\n\nx`);
		const { view } = leaf;
		const end = view.state.doc.content.size - 1;
		view.dispatch(view.state.tr.delete(end - 1, end));
		view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
		type(view, ': ');
		return leaf;
	}

	it('captions it', () => {
		const leaf = typed();
		type(leaf.view, 'Totals');
		expect(leaf.markdown()).toBe(spelled(`${TABLE}\n\n: Totals`));
		leaf.destroy();
	});
});

describe('Backspace in an empty caption', () => {
	it('takes the caption back, and the block stands alone', () => {
		const { view, destroy, ...leaf } = body(TABLE);
		select(view, 'island_block');
		line(view)!.click();
		press(view, 'Backspace');
		expect(leaf.markdown()).toBe(spelled(TABLE));
		destroy();
	});

	it('leaves the settings of a figure that has some', () => {
		const { view, destroy } = body(`${IMAGE}\n\n: S. {placement=top}`);
		select(view, 'caption');
		const { $from } = view.state.selection;
		view.dispatch(view.state.tr.delete($from.start(), $from.end()));
		press(view, 'Backspace');
		const shapes: string[] = [];
		view.state.doc.descendants((node) => void shapes.push(node.type.name));
		expect(shapes).toContain('figure');
		expect(shapes).not.toContain('caption');
		destroy();
	});
});

describe('the bar', () => {
	const FIGURE = `${IMAGE}\n\n: The Sun.`;

	it('writes one place at a time, and drops it back to nothing', () => {
		const { view, destroy, ...leaf } = body(FIGURE);
		select(view, 'caption');
		choose(view, S.figurePlacement, 'top');
		expect(leaf.markdown()).toBe(spelled(`${FIGURE} {placement=top}`));
		choose(view, S.figurePlacement, 'wide');
		expect(leaf.markdown()).toBe(spelled(`${FIGURE} {span=page}`));
		undo(view.state, view.dispatch);
		expect(leaf.markdown()).toContain('placement=top');
		choose(view, S.figurePlacement, '');
		expect(leaf.markdown()).toBe(spelled(FIGURE));
		destroy();
	});
});
