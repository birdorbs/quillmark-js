// @vitest-environment jsdom
// An equation and a footnote in a body leaf: atoms the leaf edits beside, each with a panel its
// selection draws. The panel's input writes the TeX or a plain note back as one undo step; a note
// it cannot write losing nothing shows read-only.
import { describe, it, expect, vi } from 'vitest';
import { NodeSelection, Selection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { undo } from 'prosemirror-history';
import type { Document } from '@quillmark/wasm';
import { createField, type FieldController, type LeafViews } from '$lib/core/codec';
import { mathFromSource } from '$lib/core/codec/islands.js';
import { example, md, mount, press, quill, viewOf } from './_util.js';

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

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
		const [before] = doc.main.body.islands!;
		commit(view, '\\frac{c}{d}');
		const [after] = doc.main.body.islands!;
		expect(after).toEqual({ ...before, props: { ...before.props, tex: '\\frac{c}{d}' } });
		expect(mark(view).getAttribute('aria-label')).toBe('\\frac{c}{d}');
		destroy();
	});

	it('one undo takes the commit back', () => {
		const { doc, view, destroy } = selected('Inline $x^2$ here.');
		const before = JSON.stringify(doc.main.body);
		commit(view, 'y^3');
		expect(JSON.stringify(doc.main.body)).not.toBe(before);
		undo(view.state, view.dispatch);
		expect(JSON.stringify(doc.main.body)).toBe(before);
		destroy();
	});

	it('an emptied input takes the equation with it, and one undo gives it back', () => {
		const { doc, view, destroy } = selected('Inline $x^2$ here.');
		const before = JSON.stringify(doc.main.body);
		commit(view, '   ');
		expect(doc.main.body.islands ?? []).toEqual([]);
		undo(view.state, view.dispatch);
		expect(JSON.stringify(doc.main.body)).toBe(before);
		destroy();
	});

	it('Enter on the selected equation takes the caret into its input', () => {
		const { view, destroy } = selected('Inline $x^2$ here.');
		press(view, 'Enter');
		expect(document.activeElement).toBe(input(view));
		destroy();
	});
});

describe("an equation's input", () => {
	const key = (view: EditorView, name: string, shiftKey = false) =>
		input(view).dispatchEvent(
			new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true })
		);

	it('Shift+Enter begins a row of a display equation at the caret', () => {
		const { view, destroy } = selected('$$a$$');
		input(view).focus();
		input(view).setSelectionRange(1, 1);
		key(view, 'Enter', true);
		expect(input(view).value).toBe('a \\\\ ');
		expect(panel(view).hidden).toBe(false);
		destroy();
	});

	it('Backspace takes the equation once the input is empty, and not before', () => {
		const { doc, view, destroy } = selected('Inline $x$ here.');
		input(view).focus();
		key(view, 'Backspace');
		expect(doc.main.body.islands).toHaveLength(1);
		input(view).value = '';
		key(view, 'Backspace');
		expect(doc.main.body.islands ?? []).toHaveLength(0);
		destroy();
	});
});

it.each(['ArrowLeft', 'ArrowUp'])('%s stays on an equation with nothing above it', (key) => {
	const { view, destroy } = selected('$$a$$\n\nUnder');
	press(view, key);
	expect(view.state.selection).toBeInstanceOf(NodeSelection);
	destroy();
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
		expect(doc.main.body.islands![0]!.props).toEqual({ tex: 'xy' });
		expect(view.state.selection.empty).toBe(true);
		expect(view.state.selection.from).toBe(at + after);
		expect(panel(view).hidden).toBe(true);
		destroy();
	});

	it('one inside its text moves in the input alone', () => {
		const { view, destroy } = selected('ab $xyz$ cd');
		input(view).focus();
		input(view).setSelectionRange(1, 1);
		key(view, 'ArrowRight');
		expect(panel(view).hidden).toBe(false);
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
		expect(doc.main.body.islands![0]!.props).toEqual({ tex: 'xy' });
		expect(panel(view).hidden).toBe(true);
		destroy();
	});

	const down = (at: Element) =>
		at.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

	it('a press on the equation keeps the caret in its input', () => {
		const { view, destroy } = selected('$$x$$');
		input(view).focus();
		down(mark(view));
		expect(view.dom.ownerDocument.activeElement).toBe(input(view));
		destroy();
	});

	it('a tap that moves no focus closes it, with its TeX written', async () => {
		const { doc, view, destroy } = selected('ab $x$ cd');
		input(view).focus();
		input(view).value = 'xy';
		input(view).dispatchEvent(new Event('input'));
		document.body.dispatchEvent(
			new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })
		);
		await vi.waitFor(() => expect(document.activeElement).not.toBe(input(view)));
		input(view).dispatchEvent(new Event('change'));
		expect(doc.main.body.islands![0]!.props).toEqual({ tex: 'xy' });
		destroy();
	});

	it('a mouse let go outside it, dragging a selection in its TeX, leaves it open', async () => {
		const { view, destroy } = selected('ab $x$ cd');
		input(view).focus();
		document.body.dispatchEvent(
			new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' })
		);
		await new Promise((done) => setTimeout(done, 100));
		expect(document.activeElement).toBe(input(view));
		destroy();
	});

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
		const [island] = doc.main.body.islands!;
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

	it.each(['ArrowLeft', 'ArrowUp'])('%s off it goes to the text above', (key) => {
		const { view, destroy } = above();
		press(view, 'ArrowRight');
		press(view, key);
		expect(onEquation(view)).toBe(false);
		expect(view.state.selection.$from.parent.textContent).toBe('Over');
		destroy();
	});
});

describe('a footnote', () => {
	it('shows its note in the panel, named on its mark', () => {
		const { view, destroy } = selected('Noted[^1] here.\n\n[^1]: The note.');
		expect(input(view).value).toBe('The note.');
		expect(held(view).hidden).toBe(true);
		const mark = view.dom.querySelector('sup[data-qm-island="footnote"]')!;
		expect(mark.getAttribute('aria-label')).toBe('Footnote: The note.');
		destroy();
	});

	it('writes a plain note back, keeping its block', () => {
		const { doc, view, destroy } = selected('Noted[^1] here.\n\n[^1]: The note.');
		const [before] = doc.main.body.islands!;
		commit(view, 'A new note.');
		const [after] = doc.main.body.islands!;
		expect(after.slots!.note.text).toBe('A new note.');
		expect(after.slots!.note.blocks).toEqual(before.slots!.note.blocks);
		expect(after.id).toBe(before.id);
		destroy();
	});

	it('shows a formatted note read-only, and writes nothing over it', () => {
		const { doc, view, destroy } = selected('Noted[^1] here.\n\n[^1]: The **note**.');
		const before = JSON.stringify(doc.main.body);
		expect(input(view).readOnly).toBe(true);
		expect(input(view).value).toBe('The note.');
		expect(held(view).hidden).toBe(false);
		commit(view, 'Overwritten');
		expect(JSON.stringify(doc.main.body)).toBe(before);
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

	it.each(['equation', 'inline-equation', 'footnote'])('%s opens on its input', (name) => {
		const { view, destroy } = placed(name);
		expect(panel(view).hidden).toBe(false);
		expect(document.activeElement).toBe(input(view));
		destroy();
	});

	it('an equation takes what is typed, and one undo takes it whole', () => {
		const { doc, view, destroy } = placed('equation');
		commit(view, 'a+b');
		expect(doc.main.body.islands).toMatchObject([{ props: { display: true, tex: 'a+b' } }]);
		undo(view.state, view.dispatch);
		expect(doc.main.body.islands ?? []).toEqual([]);
		destroy();
	});

	it.each(['equation', 'footnote'])('%s left empty is gone once the caret leaves it', (name) => {
		const { doc, view, destroy } = placed(name);
		expect(doc.main.body.islands).toHaveLength(1);
		view.dispatch(view.state.tr.setSelection(Selection.atStart(view.state.doc)));
		expect(doc.main.body.islands ?? []).toEqual([]);
		destroy();
	});
});

describe('the panel', () => {
	it('stores a line broken in the TeX as a space', () => {
		const { doc, view, destroy } = selected('Inline $x^2$ here.');
		commit(view, 'a +\nb');
		expect(doc.main.body.islands).toMatchObject([{ props: { tex: 'a + b' } }]);
		destroy();
	});

	it('closes as the focus goes to something past it', () => {
		const { view, destroy } = selected('Inline $x^2$ here.');
		press(view, 'Enter');
		// jsdom's document has no focus while it moves.
		const held = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
		const other = document.body.appendChild(document.createElement('button'));
		other.focus();
		expect(panel(view).hidden).toBe(true);
		held.mockRestore();
		other.remove();
		destroy();
	});
});
