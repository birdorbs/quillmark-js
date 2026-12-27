// @vitest-environment jsdom
// An equation and a footnote in a body leaf: atoms the leaf edits beside, each with a panel its
// selection draws. The panel's input writes the TeX or a plain note back as one undo step; a note
// it cannot write losing nothing shows read-only.
import { describe, it, expect } from 'vitest';
import { NodeSelection, Selection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { undo } from 'prosemirror-history';
import type { Document } from '@quillmark/wasm';
import { createField, type FieldController, type LeafViews } from '$lib/core/codec';
import { mathFromSource } from '$lib/core/codec/islands.js';
import { example, md, mount, press, quill, viewOf } from './_util.js';

/** A body over `markdown`, its view, and its first inline island selected. */
function selected(markdown: string): { doc: Document; view: EditorView; destroy(): void } {
	const doc = example();
	doc.replace({}, md(markdown));
	const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
	const view = viewOf(field);
	let at = -1;
	view.state.doc.descendants((node, pos) => {
		if (at < 0 && node.type.name === 'island_inline') at = pos;
		return at < 0;
	});
	view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
	return { doc, view, destroy: () => field.destroy() };
}

const panel = (view: EditorView) => view.dom.querySelector<HTMLElement>('.qm-atom-panel')!;
const input = (view: EditorView) => view.dom.querySelector<HTMLInputElement>('.qm-atom-input')!;
const held = (view: EditorView) => view.dom.querySelector<HTMLElement>('.qm-atom-held')!;

const mark = (view: EditorView) => view.dom.querySelector<HTMLElement>('[data-qm-island="math"]')!;

/** Type `value` into the panel's input and commit it as a blur does. */
function commit(view: EditorView, value: string): void {
	input(view).value = value;
	input(view).dispatchEvent(new Event('change'));
}

describe('an equation', () => {
	it('shows its TeX in the panel its selection draws', () => {
		const { view, destroy } = selected('Inline $x^2$ here.');
		expect(panel(view).hidden).toBe(false);
		expect(input(view).value).toBe('x^2');
		expect(input(view).readOnly).toBe(false);
		const mark = view.dom.querySelector('[data-qm-island="math"]')!;
		expect(mark.getAttribute('role')).toBe('math');
		expect(mark.getAttribute('aria-label')).toBe('x^2');
		destroy();
	});

	it('writes its TeX back, keeping the rest of the island', () => {
		const { doc, view, destroy } = selected('Lead\n\n$$\\frac{a}{b}$$');
		const [before] = doc.documentCard.body.islands!;
		commit(view, '\\frac{c}{d}');
		const [after] = doc.documentCard.body.islands!;
		expect(after).toEqual({ ...before, props: { ...before.props, tex: '\\frac{c}{d}' } });
		expect(mark(view).getAttribute('aria-label')).toBe('\\frac{c}{d}');
		destroy();
	});

	it('an emptied input takes the equation with it, and one undo gives it back', () => {
		const { doc, view, destroy } = selected('Inline $x^2$ here.');
		const before = JSON.stringify(doc.documentCard.body);
		commit(view, '   ');
		expect(doc.documentCard.body.islands ?? []).toEqual([]);
		undo(view.state, view.dispatch);
		expect(JSON.stringify(doc.documentCard.body)).toBe(before);
		destroy();
	});
});

describe('leaving the panel by an arrow key', () => {
	const key = (view: EditorView, name: string) =>
		input(view).dispatchEvent(
			new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
		);

	it.each([
		['ArrowRight', 'end', 1],
		['ArrowDown', 'end', 1],
		['ArrowLeft', 'start', 0],
		['ArrowUp', 'start', 0]
	] as const)('%s at its %s writes the TeX and stands beside it', (name, edge, after) => {
		const { doc, view, destroy } = selected('ab $x$ cd');
		const at = view.state.selection.from;
		input(view).focus();
		input(view).value = 'xy';
		const caret = edge === 'end' ? 2 : 0;
		input(view).setSelectionRange(caret, caret);
		key(view, name);
		expect(doc.documentCard.body.islands![0]!.props).toEqual({ tex: 'xy' });
		expect(view.state.selection.empty).toBe(true);
		expect(view.state.selection.from).toBe(at + after);
		expect(panel(view).hidden).toBe(true);
		destroy();
	});
});

describe("leaving the panel from a phone's keyboard or by a press", () => {
	it('a line entered with no keydown writes the TeX and leaves', () => {
		const { doc, view, destroy } = selected('ab $x$ cd');
		input(view).focus();
		input(view).value = 'xy';
		input(view).dispatchEvent(
			new InputEvent('beforeinput', { inputType: 'insertLineBreak', cancelable: true })
		);
		expect(doc.documentCard.body.islands![0]!.props).toEqual({ tex: 'xy' });
		expect(panel(view).hidden).toBe(true);
		destroy();
	});

	const down = (at: Element) =>
		at.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

	it('a press beside a display equation leaves it', () => {
		const { view, destroy } = selected('$$x$$');
		input(view).focus();
		down(mark(view).parentElement!);
		expect(panel(view).hidden).toBe(true);
		expect(view.state.selection.empty).toBe(true);
		destroy();
	});
});

describe('TeX a save could not hold', () => {
	it.each([
		['a$b', 'a\\$b'],
		['50% x', '50\\% x'],
		['50\\% x', '50\\% x'],
		['a\\', 'a'],
		['{a', '{a}'],
		['a}', 'a\\}'],
		['\\text{if $x$}', '\\text{if $x$}'],
		['$x$', 'x'],
		['$$x$$', 'x'],
		['\\(x\\)', 'x'],
		['\\[x\\]', 'x'],
		['$x$ + $y$', '\\$x\\$ + \\$y\\$'],
		['a \\\\ b', 'a \\\\ b']
	])('`%s` is written as `%s`, which markdown reads back', (typed, tex) => {
		const { doc, view, destroy } = selected('Inline $q$ here.');
		commit(view, typed);
		const [island] = doc.documentCard.body.islands!;
		expect(island!.props).toEqual({ tex });
		expect(mathFromSource(`$${tex}$`)).toEqual({ tex });
		expect(mathFromSource(`$$${tex}$$`)).toEqual({ display: true, tex });
		destroy();
	});
});

describe('an arrow key against a display equation', () => {
	/** Heading, equation, text: the caret at the end of the heading. */
	function above() {
		const at = selected('# Over\n\n$$a$$\n\nUnder');
		at.view.endOfTextblock = () => true;
		const end = at.view.state.doc.firstChild!.nodeSize - 1;
		at.view.dispatch(at.view.state.tr.setSelection(Selection.near(at.view.state.doc.resolve(end))));
		return at;
	}
	const onEquation = ({ state }: EditorView) =>
		state.selection instanceof NodeSelection && state.selection.node.type.name === 'island_inline';

	it.each(['ArrowRight', 'ArrowDown'])('%s from the text above selects it', (key) => {
		const { view, destroy } = above();
		press(view, key);
		expect(onEquation(view)).toBe(true);
		destroy();
	});
});

describe('a footnote', () => {
	it('writes a plain note back, keeping its block', () => {
		const { doc, view, destroy } = selected('Noted[^1] here.\n\n[^1]: The note.');
		const [before] = doc.documentCard.body.islands!;
		commit(view, 'A new note.');
		const [after] = doc.documentCard.body.islands!;
		expect(after.slots!.note.text).toBe('A new note.');
		expect(after.slots!.note.blocks).toEqual(before.slots!.note.blocks);
		expect(after.id).toBe(before.id);
		destroy();
	});

	it('shows a formatted note read-only, and writes nothing over it', () => {
		const { doc, view, destroy } = selected('Noted[^1] here.\n\n[^1]: The **note**.');
		const before = JSON.stringify(doc.documentCard.body);
		expect(input(view).readOnly).toBe(true);
		expect(input(view).value).toBe('The note.');
		expect(held(view).hidden).toBe(false);
		commit(view, 'Overwritten');
		expect(JSON.stringify(doc.documentCard.body)).toBe(before);
		destroy();
	});
});

describe('an atom the insert menu places', () => {
	/** A body holding `markdown`, its caret at the end, `name` picked from the menu there. */
	function placed(name: string, markdown = 'Lead') {
		const doc = example();
		doc.replace({}, md(markdown));
		const field = createField({
			doc,
			quill: quill(),
			addr: {},
			container: mount(),
			onSlash: () => {}
		}) as FieldController & LeafViews;
		const view = viewOf(field);
		view.focus();
		view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
		const { from } = view.state.selection;
		view.dispatch(view.state.tr.insertText(' /', from));
		field.slashPick(name);
		return { doc, view, destroy: () => field.destroy() };
	}

	it('an equation takes what is typed, and one undo takes it whole', () => {
		const { doc, view, destroy } = placed('equation');
		commit(view, 'a+b');
		expect(doc.documentCard.body.islands).toMatchObject([{ props: { display: true, tex: 'a+b' } }]);
		undo(view.state, view.dispatch);
		expect(doc.documentCard.body.islands ?? []).toEqual([]);
		destroy();
	});

	it.each(['equation', 'footnote'])('%s left empty is gone once the caret leaves it', (name) => {
		const { doc, view, destroy } = placed(name);
		expect(doc.documentCard.body.islands).toHaveLength(1);
		view.dispatch(view.state.tr.setSelection(Selection.atStart(view.state.doc)));
		expect(doc.documentCard.body.islands ?? []).toEqual([]);
		destroy();
	});
});
