// @vitest-environment jsdom
// A figure's controls and the line that makes one: each caption a writer adds, each picker they
// turn, driven through the controls the leaf draws and read off what the store holds.
import { describe, it, expect } from 'vitest';
import { NodeSelection, Selection, TextSelection } from 'prosemirror-state';
import { undo } from 'prosemirror-history';
import type { EditorView } from 'prosemirror-view';
import type { Document } from '@quillmark/wasm';
import {
	createField,
	DEFAULT_FIGURE_STRINGS as S,
	type FieldController,
	type LeafViews
} from '$lib/core/codec';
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
		markdown: () => (core.exportMarkdown(doc.main.body) as string).trim(),
		destroy: () => field.destroy()
	};
}

const spelled = (markdown: string): string => (core.exportMarkdown(md(markdown)) as string).trim();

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

function type(view: EditorView, text: string): void {
	for (const ch of text) {
		const { from, to } = view.state.selection;
		const plain = () => view.state.tr.insertText(ch, from, to);
		if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, plain)))
			view.dispatch(plain());
	}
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

	it('stands under a table while the caret is in a cell of it', () => {
		const { view, cells, destroy } = body(TABLE);
		cells()[0]!.focus();
		expect(line(view)).not.toBeNull();
		destroy();
	});

	it('goes with the caret pressed out of the cell, and leaves that caret where it is', async () => {
		const { view, cells, destroy } = body(`${TABLE}\n\nAfter.`);
		cells()[0]!.focus();
		expect(line(view)).not.toBeNull();
		// Firefox's order: the caret, then the focus, then word of the caret.
		const text = view.dom.lastElementChild!.firstChild!;
		const place = () => getSelection()!.collapse(text, 3);
		document.addEventListener('focusin', place, { capture: true, once: true });
		view.dom.focus();
		expect([getSelection()!.anchorNode, getSelection()!.anchorOffset]).toEqual([text, 3]);
		await expect.poll(() => line(view)).toBeNull();
		expect(view.state.selection.$head.parent.textContent).toBe('After.');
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

	it('is taken back by the Backspace after it', () => {
		const leaf = typed();
		press(leaf.view, 'Backspace');
		expect(leaf.view.state.doc.lastChild!.textContent).toBe(': ');
		expect(leaf.doc.main.body.containers ?? []).toEqual([]);
		leaf.destroy();
	});

	it('stays text under a paragraph', () => {
		const { view, destroy, doc } = body('Words');
		view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
		press(view, 'Enter');
		type(view, ': so');
		expect(doc.main.body.text).toBe('Words\n: so');
		destroy();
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

	it.each([
		['a table', TABLE],
		['a code block', '```\ncode\n```']
	])('held down, stops at %s and leaves it selected', (_, block) => {
		const { view, destroy, ...leaf } = body(`${block}\n\n: S.`);
		select(view, 'caption');
		const hold = (repeat: boolean) =>
			view.dom.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true, repeat })
			);
		const { $from } = view.state.selection;
		view.dispatch(view.state.tr.delete($from.start(), $from.end()));
		for (let i = 0; i < 4; i++) hold(i > 0);
		expect(leaf.markdown()).toBe(spelled(block));
		expect(view.state.selection).toBeInstanceOf(NodeSelection);
		hold(false);
		expect(leaf.markdown()).toBe('');
		destroy();
	});
});

describe('the bar', () => {
	const FIGURE = `${IMAGE}\n\n: The Sun.`;

	it('stands while the selection is in the figure, each control named', () => {
		const { view, destroy } = body(`Lead\n\n${FIGURE}`);
		expect(bar(view)).toBeNull();
		select(view, 'caption');
		expect(bar(view)!.getAttribute('aria-label')).toBe(S.figureLabel);
		for (const control of bar(view)!.querySelectorAll<HTMLElement>('select, button'))
			expect(control.getAttribute('aria-label') || control.textContent).toBeTruthy();
		destroy();
	});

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

	it.each([
		['placement=auto', 'auto', false],
		['placement=top span=page', 'top', true],
		['placement=auto span=page', undefined, true]
	] as const)('names the place `%s` holds, which it may not offer', (held, placement, wide) => {
		const { view, destroy } = body(`${FIGURE} {${held}}`);
		select(view, 'caption');
		expect(picker(view, S.figurePlacement).selectedOptions[0]!.textContent).toBe(
			S.figurePlacementOption(placement, wide)
		);
		destroy();
	});
});

it('Escape then Tab goes to the chrome, and Escape back to the text', () => {
	const { view, destroy } = body(`${IMAGE}\n\n: The Sun.`);
	view.focus();
	select(view, 'caption');
	press(view, 'Escape');
	view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
	const control = document.activeElement as HTMLElement;
	expect(bar(view)!.contains(control)).toBe(true);
	control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	expect(document.activeElement).toBe(view.dom);
	expect(view.state.selection).toBeInstanceOf(TextSelection);
	destroy();
});
