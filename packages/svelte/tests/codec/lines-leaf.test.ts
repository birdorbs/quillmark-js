// @vitest-environment jsdom
// A `richtext` field declaring `shape: lines` holds formatted lines and no block:
// upstream reads the syntax of a list or a heading there as its characters, so a leaf on
// the block schema would offer structure the write refuses (`validation::not_lines`).
// The leaf runs paragraphs and hard breaks with the full mark set, held over content
// upstream's `isLines` refuses, and commits content as every `richtext` leaf does. The
// reference quill declares no such field on its document card, so the schema is built here.
import { describe, it, expect } from 'vitest';
import type { Document } from '@quillmark/wasm';
import { Selection } from 'prosemirror-state';
import { createField } from '$lib/core/codec';
import { core, md, mount, quillFromYaml, viewOf } from './_util.js';

const QUILL_YAML = `
quill:
  name: lines_probe
  version: 0.1.0
  backend: typst
  description: A richtext field of lines.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      memo_for:
        type: richtext
        shape: lines
        default: ""
`;

const q = quillFromYaml(QUILL_YAML);
const load = (): Document =>
	core.Document.parse(
		[
			'~~~',
			'$quill: lines_probe@0.1.0',
			'memo_for: |-',
			'  123 OG/CC',
			'  **123** MXG/CC',
			'~~~',
			''
		].join('\n')
	);

function leaf(doc: Document, errors: string[] = []) {
	q.conform(doc);
	const f = createField({
		doc,
		quill: q,
		addr: { field: 'memo_for' },
		container: mount(),
		paragraphs: true,
		onError: (e) => errors.push(e.code)
	});
	return { f, view: viewOf(f) };
}

describe('a richtext field declaring `shape: lines`', () => {
	it('keeps a typed list marker as text, through a save and the load after it', () => {
		const doc = load();
		const errors: string[] = [];
		const { f, view } = leaf(doc, errors);
		const pos = Selection.atStart(view.state.doc).from;
		view.dispatch(view.state.tr.insertText('1.', pos));
		const at = view.state.selection.head;
		const intercepted = view.someProp('handleTextInput', (h) =>
			h(view, at, at, ' ', () => view.state.tr)
		);
		expect(intercepted).toBeFalsy();
		view.dispatch(view.state.tr.insertText(' '));

		expect(errors).toEqual([]);
		expect(view.state.doc.firstChild?.type.name).toBe('paragraph');
		const back = core.Document.parse(doc.toMarkdown());
		q.conform(back);
		const content = q.reader(back).getContent({ field: 'memo_for' })!;
		expect(core.isLines(content)).toBe(true);
		expect(content.text.startsWith('1. 123 OG/CC')).toBe(true);
		back.free();
		f.destroy();
		doc.free();
	});
});

describe('a richtext field of lines over content `isLines` refuses', () => {
	it('holds, committing nothing, and releases on the re-hydrate that leaves it lines', () => {
		const doc = load();
		doc.replace({ field: 'memo_for' }, md('- one\n- two'));
		const before = JSON.stringify(doc.getStored('memo_for'));
		const holds: boolean[] = [];
		const f = createField({
			doc,
			quill: q,
			addr: { field: 'memo_for' },
			container: mount(),
			paragraphs: true,
			onHold: (held) => holds.push(held)
		});
		const view = viewOf(f);
		expect(holds).toEqual([true]);
		expect(view.editable).toBe(false);
		expect(view.state.doc.firstChild?.type.name).toBe('bullet_list');
		view.dispatch(view.state.tr.insertText('Z', Selection.atStart(view.state.doc).from));
		expect(JSON.stringify(doc.getStored('memo_for'))).toBe(before);

		doc.replace({ field: 'memo_for' }, md('one\\\ntwo'));
		f.applyExternal();
		expect(holds).toEqual([true, false]);
		expect(view.editable).toBe(true);
		expect(view.state.doc.toString()).toBe('doc(paragraph("one", hard_break, "two"))');
		f.destroy();
		doc.free();
	});
});
