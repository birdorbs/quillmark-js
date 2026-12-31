// @vitest-environment jsdom
// The format bar's style menu: what a selection's lines are, and setting them.
import { describe, it, expect, beforeAll } from 'vitest';
import { TextSelection } from 'prosemirror-state';
import { createField, lineStyle, setLineStyle } from '$lib/core/codec';
import type { FieldController, LeafViews } from '$lib/core/codec';
import { mount, quill, md, stubRects } from './_util.js';

beforeAll(stubRects);

/** A body over `markdown`, the text from `from` to the end of `to` selected. */
function selected(markdown: string, from: string, to: string) {
	const doc = quill().seedDocument();
	doc.replace({}, md(markdown));
	const field = createField({ doc, quill: quill(), addr: {}, container: mount(), onChange() {} });
	const { view } = field as FieldController & LeafViews;
	let [start, end] = [0, 0];
	view.state.doc.descendants((node, pos) => {
		if (node.isText && node.text!.includes(from)) start = pos + node.text!.indexOf(from);
		if (node.isText && node.text!.includes(to)) end = pos + node.text!.indexOf(to) + to.length;
	});
	view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start, end)));
	return {
		style: () => lineStyle(view.state),
		set: (level: number) => setLineStyle(level)(view.state, view.dispatch),
		shape: () => view.state.doc.toString(),
		attrs: () => view.state.doc.firstChild!.attrs
	};
}

describe('a selection of lines', () => {
	it('sets every line it touches, and tells several styles from one', () => {
		const body = selected('# one\n\ntwo\n\nthree', 'one', 'two');
		expect(body.style()).toBeNull();
		expect(body.set(2)).toBe(true);
		expect(body.style()).toBe(2);
		expect(body.shape()).toBe('doc(heading("one"), heading("two"), paragraph("three"))');
		expect(body.set(0)).toBe(true);
		expect(body.style()).toBe(0);
		expect(body.set(0)).toBe(false);
	});

	it('keeps a heading’s label from one level to another', () => {
		const body = selected('# one {#sec:one}', 'one', 'one');
		const { label } = body.attrs();
		expect(label).toBeTruthy();
		body.set(2);
		expect(body.attrs()).toMatchObject({ level: 2, label });
	});

	it('parts the words a line break stood between', () => {
		const body = selected('one\\\ntwo', 'one', 'two');
		body.set(1);
		expect(body.shape()).toBe('doc(heading("one two"))');
	});

	it('leaves a fence as it is, and has no style over one alone', () => {
		const mixed = selected('one\n\n```\ncode\n```\n\ntwo', 'one', 'two');
		expect(mixed.style()).toBe(0);
		mixed.set(1);
		expect(mixed.shape()).toBe('doc(heading("one"), code_block("code"), heading("two"))');
		expect(selected('```\ncode\n```', 'code', 'code').style()).toBeUndefined();
	});
});
