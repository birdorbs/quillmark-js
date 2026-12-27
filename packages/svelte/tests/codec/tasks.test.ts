// @vitest-environment jsdom
// A task item: `checked` rides the list item through decode and
// lowering, a body holding one edits, its checkbox toggles as one undoable step, Enter
// leaves a task item's new half an open task, the task key ticks the one around the caret,
// and a markdown paste lands one editable.
import { describe, it, expect } from 'vitest';
import { splitBlock } from 'prosemirror-commands';
import { undo } from 'prosemirror-history';
import { Selection, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { Content, ContentContainer, Document } from '@quillmark/wasm';
import {
	blockSchema,
	bodyKeymap,
	createField,
	decode,
	listKeymap,
	LIST_KEYS,
	pmToContent
} from '$lib/core/codec';
import { chordInit } from '../helpers/chord.js';
import {
	contentEqual,
	endOf,
	keyDriver,
	md,
	mount,
	normalize,
	pathsOf,
	quill,
	viewOf,
	pasteEvent,
	startOf
} from './_util.js';

const TASKS = '- [x] done\n- [ ] open\n- plain';

/** Each block's own item attrs, outermost first. */
const items = (rt: Content) =>
	pathsOf(rt).map((path) =>
		path
			.filter((c): c is Extract<ContentContainer, { kind: 'item' }> => c.kind === 'item')
			.map((c) => c.attrs ?? {})
	);

/** Each block's `checked`, `'none'` where its innermost item carries no key. */
const checks = (rt: Content) =>
	items(rt).map((path) => {
		const at = path.at(-1);
		return at && 'checked' in at ? at.checked : 'none';
	});

function body(markdown: string | Content, holds: boolean[] = []) {
	const doc = quill().seedDocument();
	doc.replace({}, typeof markdown === 'string' ? md(markdown) : markdown);
	const field = createField({
		doc,
		quill: quill(),
		addr: {},
		container: mount(),
		onHold: (held) => holds.push(held)
	});
	return { doc, field, view: viewOf(field) };
}

const boxes = (view: EditorView) =>
	Array.from(view.dom.querySelectorAll<HTMLInputElement>('input.qm-task-box'));

describe('checked rides the codec', () => {
	it('decodes onto the item and projects back unchanged', () => {
		const rt = normalize(md(TASKS));
		const pm = decode(rt, blockSchema);
		const list = pm.firstChild!;
		expect([0, 1, 2].map((i) => list.child(i).attrs.checked)).toEqual([true, false, null]);
		expect(contentEqual(normalize(pmToContent(pm)), rt)).toBe(true);
	});
});

describe('a body holding task items', () => {
	it('mounts editable, and an edit elsewhere keeps every checked', () => {
		const holds: boolean[] = [];
		const { doc, field, view } = body(`lead\n\n${TASKS}`, holds);
		expect(holds).toEqual([]);
		expect(view.editable).toBe(true);
		const before = checks(doc.documentCard.body);
		view.dispatch(view.state.tr.insertText('Z', Selection.atStart(view.state.doc).from));
		expect(doc.documentCard.body.text.startsWith('Zlead')).toBe(true);
		expect(checks(doc.documentCard.body)).toEqual(before);
		expect(checks(doc.documentCard.body)).toEqual(['none', true, false, 'none']);
		field.destroy();
	});

	it('a checkbox click toggles checked, and one undo takes it back', () => {
		const { doc, field, view } = body(TASKS);
		view.dispatch(view.state.tr.insertText('Z', Selection.atEnd(view.state.doc).from));
		boxes(view)[1].click();
		expect(checks(doc.documentCard.body)).toEqual([true, true, 'none']);
		expect(boxes(view)[1].checked).toBe(true);
		undo(view.state, view.dispatch);
		expect(checks(doc.documentCard.body)).toEqual([true, false, 'none']);
		expect(boxes(view)[1].checked).toBe(false);
		expect(doc.documentCard.body.text).toBe('done\nopen\nplainZ');
		field.destroy();
	});
});

describe('Enter in a task item', () => {
	const { press } = keyDriver(listKeymap(blockSchema));
	const checkedOf = (state: ReturnType<typeof press>) => checks(pmToContent(state.doc));

	it('at the end opens an open task below', () => {
		expect(checkedOf(press(endOf('- [x] done', 0), 'Enter'))).toEqual([true, false]);
	});

	it('at the head opens the open task above, the text keeping its own', () => {
		const next = press(startOf('- [x] first\n- [x] done', 1), 'Enter');
		expect(next.doc.firstChild!.child(2).textContent).toBe('done');
		expect(checkedOf(next)).toEqual([true, false, true]);
	});
});

describe('the task key in a body', () => {
	const { press } = keyDriver(bodyKeymap(blockSchema));
	const checkedOf = (state: ReturnType<typeof press>) => checks(pmToContent(state.doc));

	it('ticks the task item around the caret, and a second press unticks it', () => {
		const once = press(endOf(TASKS, 1), LIST_KEYS.task);
		expect(checkedOf(once)).toEqual([true, true, 'none']);
		expect(checkedOf(press(once, LIST_KEYS.task))).toEqual([true, false, 'none']);
	});

	it('pressed in a mounted body is one step one undo takes back', () => {
		const { doc, field, view } = body(TASKS);
		view.dispatch(
			view.state.tr.setSelection(
				TextSelection.create(view.state.doc, endOf(TASKS, 1).selection.from)
			)
		);
		view.dom.dispatchEvent(
			new KeyboardEvent('keydown', {
				...chordInit(LIST_KEYS.task),
				bubbles: true,
				cancelable: true
			})
		);
		expect(checks(doc.documentCard.body)).toEqual([true, true, 'none']);
		expect(boxes(view)[1].checked).toBe(true);
		undo(view.state, view.dispatch);
		expect(checks(doc.documentCard.body)).toEqual([true, false, 'none']);
		field.destroy();
	});
});

describe('a markdown task list pasted as text', () => {
	function paste(doc: Document, view: EditorView, text: string) {
		view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
		splitBlock(view.state, view.dispatch);
		view.dom.dispatchEvent(pasteEvent({ 'text/plain': text }));
		return doc.documentCard.body;
	}

	it('on a fresh line lands as task items the body edits', () => {
		const holds: boolean[] = [];
		const { doc, field, view } = body('lead', holds);
		const stored = paste(doc, view, '- [x] done\n- [ ] open');
		expect(checks(stored)).toEqual(['none', true, false]);
		expect(holds).toEqual([]);
		expect(view.editable).toBe(true);
		boxes(view)[0].click();
		expect(checks(doc.documentCard.body)).toEqual(['none', false, false]);
		field.destroy();
	});
});
