// @vitest-environment jsdom
// How a body's equation is set follows where it stands, in the edit that moved it.
import { describe, it, expect } from 'vitest';
import { Selection, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { undo } from 'prosemirror-history';
import { createField } from '$lib/core/codec';
import { example, md, mount, posOf, press, quill, spelled, core, type, viewOf } from './_util.js';

function body(markdown: string) {
	const doc = example();
	doc.replace({}, md(markdown));
	const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
	const view = viewOf(field);
	const caret = (at: Selection) => view.dispatch(view.state.tr.setSelection(at));
	return {
		view,
		field,
		doc,
		text: () => (core.exportMarkdown(doc.documentCard.body) as string).trim(),
		atEnd: () => caret(Selection.atEnd(view.state.doc)),
		at: (text: string, head = false) =>
			caret(TextSelection.create(view.state.doc, posOf(view.state.doc, text, head)))
	};
}

const remove = (view: EditorView, text: string) => {
	const from = posOf(view.state.doc, text, true);
	view.dispatch(view.state.tr.delete(from, from + text.length));
};

describe('an equation is set by where it stands', () => {
	it('goes into the line as text comes beside it, and one undo takes back both', () => {
		const { view, field, text, atEnd } = body('Lead\n\n$$x$$');
		atEnd();
		type(view, 'y');
		expect(text()).toBe(spelled('Lead\n\n$x$y'));
		undo(view.state, view.dispatch);
		expect(text()).toBe(spelled('Lead\n\n$$x$$'));
		field.destroy();
	});

	it('is centered once the text beside it goes, and one undo takes back both', () => {
		const { view, field, text } = body('where $x$');
		remove(view, 'where ');
		expect(text()).toBe(spelled('$$x$$'));
		undo(view.state, view.dispatch);
		expect(text()).toBe(spelled('where $x$'));
		field.destroy();
	});

	it('is centered on the line Enter gives it', () => {
		const { view, field, text, at } = body('where.$x$');
		at('where.');
		press(view, 'Enter');
		expect(text()).toBe(spelled('where.\n\n$$x$$'));
		field.destroy();
	});

	it('typed alone is centered, and typed on from is in the line', () => {
		const { view, field, text, atEnd } = body('Lead');
		atEnd();
		press(view, 'Enter');
		type(view, '$x$');
		expect(text()).toBe(spelled('Lead\n\n$$x$$'));
		type(view, ' is');
		expect(text()).toBe(spelled('Lead\n\n$x$ is'));
		field.destroy();
	});

	it('typed alone goes back to its dollars on Backspace', () => {
		const { view, field, atEnd } = body('Lead');
		atEnd();
		press(view, 'Enter');
		type(view, '$x$');
		press(view, 'Backspace');
		expect(view.state.doc.textContent).toBe('Lead$x$');
		field.destroy();
	});

	it('typed in a sentence is in the line, whichever dollars it takes', () => {
		const { view, field, text, atEnd } = body('Lead');
		atEnd();
		type(view, ' so $$x$$');
		expect(text()).toBe(spelled('Lead so $x$'));
		field.destroy();
	});

	it.each([
		['a paragraph edited elsewhere', 'Lead\n\n$x$\n\nso $$y$$ is', 'Lead'],
		['a heading', '# Lead $x$', 'Lead '],
		['a list item', '- Lead $x$', 'Lead ']
	])('%s leaves it as it is written', (_name, markdown, gone) => {
		const { view, field, text } = body(markdown);
		const before = text();
		remove(view, gone);
		expect(text()).toBe(before.replace(gone, '').trim());
		field.destroy();
	});

	it('a labelled one stays centered, keeping its label', () => {
		const { view, field, text, atEnd } = body('Lead\n\n$$x$$ {#eq-one}');
		atEnd();
		type(view, 'y');
		expect(text()).toContain('$$x$$ {#eq-one}');
		field.destroy();
	});

	it('another writer’s edit leaves it as they wrote it', () => {
		const { doc, field, text } = body('where $x$');
		doc.replace({}, md('$x$'));
		field.applyExternal();
		expect(text()).toBe(spelled('$x$'));
		field.destroy();
	});
});
