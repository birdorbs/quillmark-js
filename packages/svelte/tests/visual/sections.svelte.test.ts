// @vitest-environment jsdom
// In a quill whose cards are the sections of one text, `# ` starts one and Backspace at the head of
// its title takes it back into the one before.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync, tick } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import {
	activeView,
	mountInner,
	unmountAll,
	press,
	type InnerRef
} from '../helpers/surface.svelte.js';
import { sectionKind } from '../../src/lib/visual/structure.js';
import { schemaOf } from '../../src/lib/core/schema.js';

afterEach(unmountAll);

const quillOf = (cards: string, body = '', fields = '{}') =>
	quillFromYaml(`quill:
  name: essay
  version: 1.0.0
  backend: typst
  description: Sections.
typst:
  plate_file: plate.typ
schema:
  main:
    title: {}
    fields: ${fields}
${body}${cards}`);
const essay = quillOf('  section:\n    title: {}\n    body: {}\n');
const abstracted = quillOf('  section:\n    title: {}\n    body: {}\n', '    body: {}\n');
const parse = (...lines: string[]): Document =>
	core.Document.parse(['~~~yaml', '$quill: essay@1.0.0', '~~~', '', ...lines].join('\n'));
const sectionsOf = (doc: Document) =>
	doc.cards.map((c) => [
		core
			.exportMarkdown(c.title ?? { text: '', blocks: [{ id: 'b0', kind: 'para' }] })
			.toString()
			.trim(),
		core.exportMarkdown(c.body).toString().trim()
	]);
const viewOf = (editor: InnerRef, el: HTMLElement): EditorView => {
	el.focus();
	flushSync();
	return activeView(editor);
};
const leaves = (target: HTMLElement, sel: string) => [
	...target.querySelectorAll<HTMLElement>(`.qm-card:not(.qm-main) ${sel} .ProseMirror`)
];
const settle = async () => {
	flushSync();
	await tick();
	await tick();
};
const undoKey = () =>
	document.activeElement!.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })
	);

async function hash(editor: InnerRef, body: HTMLElement, paragraph: string) {
	const v = viewOf(editor, body);
	let at = -1;
	v.state.doc.descendants((n, pos) => {
		if (n.isTextblock && n.textContent === paragraph) at = pos + 1;
	});
	v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, at)).insertText('#'));
	const took = v.someProp('handleTextInput', (f) => f(v, at + 1, at + 1, ' ', () => v.state.tr));
	await settle();
	return took;
}

describe('a section', () => {
	it('is a quill’s one kind, of a title and a body alone', () => {
		expect(sectionKind(schemaOf(essay))).toBe('section');
		const fields = quillOf(
			'  finding:\n    title: {}\n    body: {}\n    fields:\n      risk: { type: text, default: "" }\n'
		);
		expect(sectionKind(schemaOf(fields))).toBeUndefined();
		const two = quillOf('  a:\n    title: {}\n    body: {}\n  b:\n    title: {}\n    body: {}\n');
		expect(sectionKind(schemaOf(two))).toBeUndefined();
	});

	it('starts at `# ` with the text under it, and one undo takes it back', async () => {
		const doc = parse('# section :: One', '', 'First.', '', 'Two', '', '- item', '', 'Last $x$.');
		const { target, editor } = mountInner(essay, doc);
		expect(await hash(editor, leaves(target, '.qm-body-leaf')[0]!, 'Two')).toBe(true);
		expect(sectionsOf(doc)).toEqual([
			['One', 'First.'],
			['Two', '- item\n\nLast $x$.']
		]);
		expect(document.activeElement).toBe(leaves(target, '.qm-card-header')[1]);
		undoKey();
		await settle();
		expect(doc.cards).toHaveLength(1);
		expect(sectionsOf(doc)[0]![1]).toContain('# Two');
		expect(viewOf(editor, leaves(target, '.qm-body-leaf')[0]!).state.doc.textContent).toContain(
			'# Two'
		);
	});

	it('joins the one before at Backspace, its title a paragraph and no island lost', async () => {
		const doc = parse('# section :: One', '', 'A $a$.', '', '# section :: Two', '', 'B $b$.');
		const { target, editor } = mountInner(essay, doc);
		const title = leaves(target, '.qm-card-header')[1]!;
		const v = viewOf(editor, title);
		v.dispatch(v.state.tr.setSelection(TextSelection.atStart(v.state.doc)));
		title.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })
		);
		await settle();
		expect(sectionsOf(doc)).toEqual([['One', 'A $a$.\n\nTwo\n\nB $b$.']]);
		undoKey();
		await settle();
		expect(sectionsOf(doc)).toEqual([
			['One', 'A $a$.'],
			['Two', 'B $b$.']
		]);
	});

	it('starts in the document’s own body, and joins back into it', async () => {
		const doc = parse('Summary.', '', 'One', '', 'Text.');
		const { target, editor } = mountInner(abstracted, doc);
		const main = target.querySelector<HTMLElement>('.qm-main .qm-body-leaf .ProseMirror')!;
		expect(await hash(editor, main, 'One')).toBe(true);
		const body = () => core.exportMarkdown(doc.main.body).toString().trim();
		expect(body()).toBe('Summary.');
		expect(sectionsOf(doc)).toEqual([['One', 'Text.']]);
		const title = leaves(target, '.qm-card-header')[0]!;
		const v = viewOf(editor, title);
		v.dispatch(v.state.tr.setSelection(TextSelection.atStart(v.state.doc)));
		press(title, 'Backspace');
		await settle();
		expect(doc.cards).toHaveLength(0);
		expect(body()).toBe('Summary.\n\nOne\n\nText.');
		undoKey();
		await settle();
		expect(body()).toBe('Summary.');
		expect(sectionsOf(doc)).toEqual([['One', 'Text.']]);
	});

	it('stands before the bibliography, which a landing still finds', async () => {
		const cited = quillOf(
			'  section:\n    title: {}\n    body: {}\n',
			'',
			'{ refs: { type: bibliography }, note: { type: text, default: "" } }'
		);
		const { target, editor } = mountInner(cited, parse('# section :: One', '', 'Text.'));
		const order = [...target.querySelectorAll('.qm-card')].map((c) => c.textContent);
		expect(order).toHaveLength(3);
		expect(order[0]).toContain('Note');
		expect(order[0]).not.toContain('Refs');
		expect(order[2]).toContain('Refs');
		await editor.focusField('main.refs');
		expect(target.querySelectorAll('.qm-card')[2]!.contains(document.activeElement)).toBe(true);
	});
});
