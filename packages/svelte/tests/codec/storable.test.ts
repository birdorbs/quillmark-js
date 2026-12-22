// @vitest-environment jsdom
// What a leaf holds is what its next commit stores. A value the store refuses is refused with
// every edit after it, so each case lands one from outside, types a character, and reads the
// document back.
import { describe, it, expect, beforeAll } from 'vitest';
import { TextSelection } from 'prosemirror-state';
import type { Content, ContentIsland, Document } from '@quillmark/wasm';
import { createField, pmToContent } from '$lib/core/codec';
import type { CreateFieldOpts, FieldController } from '$lib/core/codec';
import { FOREIGN, isLineEnd } from '$lib/core/codec/storable.js';
import {
	clearCells,
	islandOf,
	mergeCells,
	normalizeTable,
	type GridCell,
	type TableGrid
} from '$lib/core/codec/table.js';
import {
	contentEqual,
	core,
	example,
	md,
	mount,
	normalize,
	pasteEvent,
	press,
	quill,
	stubRects,
	viewOf
} from './_util.js';

beforeAll(stubRects);

/** A leaf over a body of `content`, and the document and failures behind it. */
function leaf(content: Content, opts: Partial<CreateFieldOpts> = {}) {
	const doc = example();
	const addr = opts.addr ?? {};
	doc.replace(addr, content);
	const lost: string[] = [];
	const field = createField({
		doc,
		quill: quill(),
		addr,
		container: mount(),
		onError: (e) => lost.push(e.message),
		...opts
	});
	return { doc, addr, lost, field, view: viewOf(field) };
}

/** Type a character at the leaf's start, and assert the document holds what the leaf does. */
function typed({ doc, addr, lost, field }: ReturnType<typeof leaf>): Content {
	const view = viewOf(field);
	view.dispatch(view.state.tr.insertText('!', TextSelection.atStart(view.state.doc).from));
	const stored = doc.getStored(addr) as Content;
	expect(lost).toEqual([]);
	expect(stored.text.startsWith('!')).toBe(true);
	field.destroy();
	return stored;
}

describe('the characters a document holds none of', () => {
	const holds = (text: string): boolean => {
		try {
			core.normalize({ text, blocks: [{ id: 'b0', kind: 'heading', attrs: { level: 1 } }] });
			return true;
		} catch {
			return false;
		}
	};

	it('are the ones the store refuses in a line of text', () => {
		const wrong: string[] = [];
		for (let code = 0; code < 0x10000; code++) {
			if (code >= 0xd800 && code < 0xe000) continue;
			const char = String.fromCharCode(code);
			if (holds(char) === !!char.match(FOREIGN)) wrong.push(code.toString(16));
		}
		expect(wrong).toEqual([]);
	});

	it.each([
		['a paragraph', 'para', 'a\u2028b'],
		['a heading', '# head', 'a b'],
		['a code block', '```\ncode\n```', 'a\u2028b']
	])('%s takes a line end as its own break, and drops the rest', (_name, markdown, expected) => {
		for (const char of [
			'\u000b',
			'\f',
			'\r',
			'\r\n',
			'\u0085',
			'\u2028',
			'\u2029',
			'\u202e',
			'￼'
		]) {
			const at = leaf(md(markdown));
			const { state } = at.view;
			at.view.dispatch(state.tr.insertText(`a${char}b`, 1, state.doc.content.size - 1));
			expect(typed(at).text, JSON.stringify(char)).toBe(`!${isLineEnd(char) ? expected : 'ab'}`);
		}
	});

	it('a one-line field takes a line end as a space', () => {
		const at = leaf(md('x'), { addr: { field: 'title' }, inline: true });
		at.view.dispatch(at.view.state.tr.insertText('a\u000bb\u200ec', 1, 2));
		expect(typed(at).text).toBe('!a bc');
	});

	it('several in one run land in their places', () => {
		const at = leaf(md('x'));
		at.view.dispatch(at.view.state.tr.insertText('a\u200e\u000bb\u202ec\u0085d', 1, 2));
		expect(typed(at).text).toBe('!a\u2028bc\u2028d');
	});

	it.each([
		['text', 'text/plain', 'h\ti\n"a\u000bb"\tc\u200ed'],
		[
			'markup',
			'text/html',
			'<table><tr><td>h</td><td>i</td></tr><tr><td>a\u000bb</td><td>c\u200ed</td></tr></table>'
		]
	])("a pasted table's cells hold none, off its %s", (_kind, type, data) => {
		const at = leaf(md('x'));
		at.view.dom.dispatchEvent(pasteEvent({ [type]: data }));
		const island = typed(at).islands?.find((i) => i.type === 'table');
		const cells = Object.values(island?.slots ?? {}).map((slot) => slot.text);
		expect(cells.sort()).toEqual(['a\u2028b', 'cd', 'h', 'i']);
	});
});

describe('pasted markup the store takes no part of', () => {
	it('a list opened past the ordinals markdown spells stays text', () => {
		const at = leaf(md('x'));
		at.view.dispatch(at.view.state.tr.insertText('99999999999999999999.', 1, 2));
		const { from } = TextSelection.atEnd(at.view.state.doc);
		at.view.someProp('handleTextInput', (f) => f(at.view, from, from, ' ', () => at.view.state.tr));
		expect(typed(at).blocks.map((b) => b.kind)).toEqual(['para']);
	});

	it.each([
		['a font family', '<p>a<span data-qm-family="x&#10;y">b</span></p>'],
		['a font family of spaces', '<p>a<span data-qm-family=" x ">b</span></p>'],
		['a code language', '<pre data-lang="x y"><code>ab</code></pre>'],
		['a code language in a class', '<pre class="language-x`"><code>ab</code></pre>']
	])('%s it refuses goes, and its text stands', (_name, html) => {
		const at = leaf(md(''));
		at.view.pasteHTML(html, pasteEvent({ 'text/html': html }));
		const stored = typed(at);
		expect(stored.text).toBe('!ab');
		expect(stored.marks).toBeUndefined();
	});

	it.each([
		['an image with no source', 'image', '{}', 'null'],
		['a footnote holding a line end', 'footnote', '{}', note('a\u000bb')],
		['a footnote in two lines of one record', 'footnote', '{}', note('a\nb')]
	])('%s mints no island', (_name, type, props, slots) => {
		const html = `<p>x<span data-qm-island="${type}" data-qm-island-id="isl-0" data-qm-island-props='${props}' data-qm-island-slots='${slots}'></span>y</p>`;
		const at = leaf(md(''));
		at.view.pasteHTML(html, pasteEvent({ 'text/html': html }));
		const stored = typed(at);
		expect(stored.text).toBe('!xy');
		expect(stored.islands).toBeUndefined();
	});

	it('an island under an id it refuses takes a fresh one', () => {
		const html = `<p>x<span data-qm-island="image" data-qm-island-id="a, b" data-qm-island-props='{"src":"k","alt":""}'></span></p>`;
		const at = leaf(md(''));
		at.view.pasteHTML(html, pasteEvent({ 'text/html': html }));
		expect(typed(at).islands).toHaveLength(1);
	});
});

function note(text: string): string {
	return JSON.stringify({ note: { text, blocks: [{ id: 'b0', kind: 'para' }] } });
}

const IMAGE: ContentIsland = { id: 'isl-0', type: 'image', props: { src: 'k', alt: '' } };

describe('a mark over an inline island', () => {
	const over = (start: number, end: number): Content =>
		normalize({
			text: 'see \uFFFC here',
			blocks: [{ id: 'b0', kind: 'para' }],
			marks: [
				{ start, end, type: 'strong' },
				{ start, end, type: 'link', attrs: { url: 'https://a.test/' } }
			],
			islands: [IMAGE]
		});

	it.each([
		['alone', 4, 5],
		['inside a run', 0, 9]
	])('%s survives an edit elsewhere in the field', (_name, start, end) => {
		const at = leaf(over(start, end));
		at.view.dispatch(at.view.state.tr.insertText('.', at.view.state.doc.content.size - 1));
		const { marks } = at.doc.main.body;
		expect(marks).toEqual(over(start, end).marks);
		at.field.destroy();
	});

	it('round-trips through the leaf as one run', () => {
		const at = leaf(over(0, 10));
		expect(contentEqual(normalize(pmToContent(at.view.state.doc)), over(0, 10))).toBe(true);
		at.field.destroy();
	});
});

/** The body's anchors as the text each stands on, `''` for a point. */
const comments = (doc: Document): Record<string, string> => {
	const { text, anchors = [] } = doc.main.body;
	return Object.fromEntries(anchors.map((a) => [a.id, text.slice(a.start, a.end)]));
};

/** Comment on `text` in the leaf's body. */
function comment(at: { doc: Document; field: FieldController }, id: string, text: string): void {
	const start = at.doc.main.body.text.indexOf(text);
	at.field.insertAnchor(id, start, start + text.length);
}

/** The caret before (`0`) or after (`1`) `text`. */
function caret(at: ReturnType<typeof leaf>, text: string, edge: 0 | 1): void {
	const { state } = at.view;
	let pos = -1;
	state.doc.descendants((node, p) => {
		const i = pos < 0 && node.isText ? node.text!.indexOf(text) : -1;
		if (i >= 0) pos = p + i + edge * text.length;
	});
	at.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos)));
}

describe('a comment goes with the block a key moves', () => {
	it.each([
		['Backspace at an item’s head', '- one\n- two\n- three', 'two', 0, 'Backspace', {}],
		['Backspace at a sub-item’s head', '- one\n    - two\n    - three', 'two', 0, 'Backspace', {}],
		['Delete at the end above an item', '- one\n- two\n- three', 'one', 1, 'Delete', {}],
		['Alt+ArrowUp', '- one\n- two\n- three', 'three', 0, 'ArrowUp', { altKey: true }],
		['Alt+ArrowDown', '- one\n- two\n- three', 'one', 0, 'ArrowDown', { altKey: true }],
		['Tab on a heading after a list', '- one\n\n# two', 'two', 0, 'Tab', {}],
		['Backspace at a fence after a list', '- one\n\n```\ntwo\n```', 'two', 0, 'Backspace', {}]
	] as const)('%s, and back with an undo', (_name, markdown, at, edge, key, init) => {
		const l = leaf(md(markdown));
		comment(l, 'c1', 'one');
		comment(l, 'c2', 'two');
		if (markdown.includes('three')) comment(l, 'c3', 'three');
		const before = comments(l.doc);
		const was = l.doc.main.body.text;
		const shape = l.view.state.doc.toString();
		caret(l, at, edge);
		press(l.view, key, init);
		expect(l.view.state.doc.toString()).not.toBe(shape);
		expect(comments(l.doc)).toEqual(before);
		press(l.view, 'z', { ctrlKey: true });
		expect(l.doc.main.body.text).toBe(was);
		expect(comments(l.doc)).toEqual(before);
		press(l.view, 'y', { ctrlKey: true });
		expect(comments(l.doc)).toEqual(before);
		expect(l.lost).toEqual([]);
		l.field.destroy();
	});

	it('of items that read alike, stays with its own', () => {
		const l = leaf(md('- top\n- same\n    - same\n- last'));
		const start = l.doc.main.body.text.lastIndexOf('same');
		l.field.insertAnchor('c1', start, start + 4);
		caret(l, 'last', 0);
		press(l.view, 'ArrowUp', { altKey: true });
		const { text, anchors } = l.doc.main.body;
		expect(anchors).toEqual([
			{ id: 'c1', start: text.lastIndexOf('same'), end: text.lastIndexOf('same') + 4 }
		]);
		l.field.destroy();
	});
});

describe('a comment id stands once', () => {
	it('placed again after its text went, an undo leaves it where it was placed', () => {
		const at = leaf(md('alpha beta'));
		comment(at, 'c1', 'alpha');
		at.view.dispatch(at.view.state.tr.delete(1, 7));
		comment(at, 'c1', 'beta');
		press(at.view, 'z', { ctrlKey: true });
		expect(at.doc.main.body.text).toBe('alpha beta');
		expect(comments(at.doc)).toEqual({ c1: 'beta' });
		typed(at);
	});

	it('a table pasted beside its original leaves the comments in its cells on the original', () => {
		const cell = (text: string): Content => ({ text, blocks: [{ id: 'b0', kind: 'para' }] });
		const at = leaf(
			normalize({
				text: '\uFFFC\nx',
				blocks: [
					{ id: 'b0', kind: 'para' },
					{ id: 'b1', kind: 'para' }
				],
				islands: [
					{
						id: 'isl-0',
						type: 'table',
						props: { columns: ['c0'], rows: [{ id: 'r0', cells: { c0: 's0' } }] },
						slots: { s0: { ...cell('head'), anchors: [{ id: 'c1', start: 0, end: 4 }] } }
					} as ContentIsland
				]
			})
		);
		const { state } = at.view;
		const slice = state.doc.slice(0, 1);
		let landed = slice;
		at.view.someProp('transformPasted', (f) => void (landed = f(landed, at.view, false)));
		at.view.dispatch(state.tr.insert(state.doc.content.size, landed.content));
		expect(at.lost).toEqual([]);
		expect(at.doc.main.body.islands).toMatchObject([
			{ id: 'isl-0', slots: { s0: { anchors: [{ id: 'c1' }] } } },
			{ slots: { s0: { text: 'head' } } }
		]);
		expect(at.doc.main.body.islands![1]!.slots!.s0).not.toHaveProperty('anchors');
		at.field.destroy();
	});
});

describe('a comment in a table cell', () => {
	const cell = (text: string, ...ids: string[]): GridCell => ({
		text,
		marks: [],
		...(ids.length && { anchors: ids.map((id) => ({ id, start: 0, end: text.length })) })
	});
	const grid = (): TableGrid =>
		normalizeTable({
			header: [cell('h'), cell('i')],
			rows: [
				[cell('ab', 'c1'), cell('')],
				[cell('cde', 'c2'), cell('f')]
			],
			aligns: []
		});
	const stored = (table: TableGrid): Content =>
		normalize({
			text: '\uFFFC',
			blocks: [{ id: 'b0', kind: 'para' }],
			islands: [{ id: 'isl-0', type: 'table', ...islandOf(table) } as ContentIsland]
		});

	it('goes with a cell that is cleared', () => {
		const cleared = clearCells(grid(), 1, 0, 1, 0);
		expect(() => stored(cleared)).not.toThrow();
		expect(cleared.rows.map((row) => row[0]!.anchors?.map((a) => a.id))).toEqual([
			undefined,
			['c2']
		]);
	});

	it('stands on its own text in a merged cell', () => {
		const merged = mergeCells(grid(), { r0: 1, c0: 0, r1: 2, c1: 1 });
		expect(() => stored(merged)).not.toThrow();
		const { text, anchors = [] } = merged.rows[0]![0]!;
		expect(anchors.map((a) => [a.id, text.slice(a.start, a.end)])).toEqual([
			['c1', 'ab'],
			['c2', 'cde']
		]);
	});
});
