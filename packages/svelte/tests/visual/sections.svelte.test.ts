// @vitest-environment jsdom
// `#` starts a card in a body, `# ` one that is a title and a text, and Backspace at the head of its
// title takes it back into the text before.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync, tick } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import {
	activeView,
	mountInner,
	unmountAll,
	press,
	type InnerRef
} from '../helpers/surface.svelte.js';
import { isOffered } from '../../src/lib/core/codec/index.js';
import { sectionKind } from '../../src/lib/visual/structure.js';
import { schemaOf } from '../../src/lib/core/schema.js';

afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

const quillOf = (cards: string, body = '') =>
	quillFromYaml(`quill:
  name: essay
  version: 1.0.0
  backend: typst
  description: Sections.
typst:
  plate_file: plate.typ
schema:
  document:
    title: {}
    fields: {}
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
	...target.querySelectorAll<HTMLElement>(`.qm-card:not(.qm-document) ${sel} .ProseMirror`)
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
	v.dispatch(v.state.tr.insertText(' '));
	await settle();
}
/** Enter in the leaf the caret is in. */
const enter = async () => {
	press(document.activeElement as HTMLElement, 'Enter');
	await settle();
};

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

	it('starts at Enter past `# ` with the text under it, and one undo takes it back', async () => {
		const doc = parse('# section :: One', '', 'First.', '', 'Two', '', '- item', '', 'Last $x$.');
		const { target, editor } = mountInner(essay, doc);
		await hash(editor, leaves(target, '.qm-body-leaf')[0]!, 'Two');
		expect(doc.cards).toHaveLength(1);
		await enter();
		expect(sectionsOf(doc)).toEqual([
			['One', 'First.'],
			['Two', '- item\n\nLast $x$.']
		]);
		expect(document.activeElement).toBe(leaves(target, '.qm-card-header')[1]);
		undoKey();
		await settle();
		expect(doc.cards).toHaveLength(1);
		expect(sectionsOf(doc)[0]![1]).toContain('Two\n\n- item');
	});

	it('takes the line up to the caret, what is past it opening the text', async () => {
		const doc = parse('# section :: One', '', 'Two three', '', 'Last.');
		const { target, editor } = mountInner(essay, doc);
		await hash(editor, leaves(target, '.qm-body-leaf')[0]!, 'Two three');
		const v = activeView(editor);
		const at = v.state.selection.head + 4;
		v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, at)));
		await enter();
		expect(sectionsOf(doc)).toEqual([
			['One', ''],
			['Two', 'three\n\nLast.']
		]);
	});

	it('hands the caret on at an arrow past its title or its text', async () => {
		const doc = parse('# section :: One', '', 'Text.', '', '# section :: Two', '', 'More.');
		const { target, editor } = mountInner(essay, doc);
		const [title] = leaves(target, '.qm-card-header');
		const v = viewOf(editor, title!);
		// jsdom lays nothing out.
		vi.spyOn(EditorView.prototype, 'coordsAtPos').mockReturnValue({
			left: 0,
			right: 0,
			top: 0,
			bottom: 0
		});
		v.dispatch(v.state.tr.setSelection(TextSelection.atEnd(v.state.doc)));
		press(title!, 'ArrowRight');
		await settle();
		expect(document.activeElement).toBe(leaves(target, '.qm-body-leaf')[0]);
		press(document.activeElement as HTMLElement, 'ArrowLeft');
		await settle();
		expect(document.activeElement).toBe(title);
	});

	it('starts at no heading a document holds', async () => {
		const doc = parse('# section :: One', '', '## Kept');
		const { target, editor } = mountInner(essay, doc);
		const v = viewOf(editor, leaves(target, '.qm-body-leaf')[0]!);
		v.dispatch(v.state.tr.setSelection(TextSelection.atEnd(v.state.doc)));
		await enter();
		expect(doc.cards).toHaveLength(1);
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
		const docText = target.querySelector<HTMLElement>('.qm-document .qm-body-leaf .ProseMirror')!;
		await hash(editor, docText, 'One');
		await enter();
		const body = () => core.exportMarkdown(doc.documentCard.body).toString().trim();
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
});

describe('the `#` menu', () => {
	const varied = quillOf(
		'  finding:\n    title: {}\n    body: {}\n    fields:\n      risk: { type: text, default: "" }\n' +
			'  stamp:\n    fields:\n      mark: { type: text, default: "" }\n',
		'    body: {}\n'
	);
	const names = (target: HTMLElement) =>
		[...target.querySelectorAll('.qm-trigger-item')].map((el) => el.textContent.trim());
	const docText = (target: HTMLElement) =>
		target.querySelector<HTMLElement>('.qm-document .qm-body-leaf .ProseMirror')!;
	const caretAtEnd = (v: EditorView, at: number) => {
		const end = v.state.doc.resolve(at).end();
		v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, end)));
	};
	const body = (doc: Document) => core.exportMarkdown(doc.documentCard.body).toString().trim();
	async function typed(editor: InnerRef, el: HTMLElement, paragraph: string, text: string) {
		const v = viewOf(editor, el);
		let at = -1;
		v.state.doc.descendants((n, pos) => {
			if (n.isTextblock && n.textContent === paragraph) at = pos + 1;
		});
		v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, at)));
		for (const char of text) v.dispatch(v.state.tr.insertText(char));
		await settle();
		return v;
	}

	it('lists the kinds, and a `# ` line that names none is a heading at Enter', async () => {
		const { target, editor } = mountInner(varied, parse('One', '', 'Two'));
		await typed(editor, docText(target), 'One', '#');
		expect(names(document.body)).toEqual(['Finding', 'Stamp']);
		await hash(editor, docText(target), 'Two');
		expect(docText(target).querySelector('h1')).toBeNull();
		await enter();
		expect(docText(target).querySelector('h1')?.textContent).toBe('Two');
	});

	it('makes the line a heading at Escape, where Enter would start a section too', async () => {
		for (const quill of [varied, abstracted]) {
			const doc = parse('One', '', 'Two');
			const { target, editor } = mountInner(quill, doc);
			await typed(editor, docText(target), 'Two', '#');
			press(docText(target), 'Escape');
			await settle();
			expect(body(doc)).toBe('One\n\n# Two');
			await enter();
			expect(doc.cards).toHaveLength(0);
			unmountAll();
		}
	});

	it('makes a heading at Escape of a line typed as far as a kind, the caret past it', async () => {
		const doc = parse('One');
		const { target, editor } = mountInner(varied, doc);
		const v = await typed(editor, docText(target), 'One', '# finding');
		press(docText(target), 'Escape');
		for (const char of ' :: ') v.dispatch(v.state.tr.insertText(char));
		await settle();
		expect(body(doc)).toBe('# finding \\:: One');
		await enter();
		expect(doc.cards).toHaveLength(0);
	});

	it('starts a card at Enter past a `# ` line that is its kind’s name', async () => {
		const doc = parse('One');
		const { target, editor } = mountInner(varied, doc);
		const v = await typed(editor, docText(target), 'One', '# finding');
		v.dispatch(v.state.tr.delete(v.state.selection.from, v.state.selection.$from.end()));
		await enter();
		expect(doc.cards.map((c) => c.kind)).toEqual(['finding']);
	});

	it('starts the card a `# ` line writes as the file does', async () => {
		for (const [line, kind, title] of [
			['# finding :: Loose railing', 'finding', 'Loose railing'],
			['# Stamp :: Paid', 'stamp', 'Paid'],
			['# finding ::', 'finding', 'Finding']
		] as const) {
			const doc = parse('One', '', 'Two', '', 'Three');
			const { target, editor } = mountInner(varied, doc);
			const v = await typed(editor, docText(target), 'Two', '# ');
			const at = v.state.selection.head;
			v.dispatch(v.state.tr.insertText(line.slice(2), at, at + 3));
			caretAtEnd(v, at);
			await enter();
			expect(doc.cards.map((c) => c.kind)).toEqual([kind]);
			expect(sectionsOf(doc)[0]![0]).toBe(title);
			undoKey();
			await settle();
			expect(doc.cards).toHaveLength(0);
			expect(docText(target).textContent).toContain(line);
			unmountAll();
		}
	});

	it('parts a written card’s line at the caret, and makes a heading of a kind no quill has', async () => {
		const doc = parse('One');
		const { target, editor } = mountInner(varied, doc);
		const v = await typed(editor, docText(target), 'One', '# ');
		v.dispatch(v.state.tr.insertText('finding :: Two three', 3, 6));
		v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, 17)));
		await enter();
		expect(sectionsOf(doc)).toEqual([['Two', 'three']]);
		unmountAll();
		const other = parse('One');
		const mounted = mountInner(varied, other);
		const w = await typed(mounted.editor, docText(mounted.target), 'One', '# ');
		w.dispatch(w.state.tr.insertText('ghost :: Two', 3, 6));
		caretAtEnd(w, 3);
		await enter();
		expect(other.cards).toHaveLength(0);
		expect(body(other)).toBe('# ghost \\:: Two');
	});

	it('draws the rest of a card’s line on a `# ` line that starts one, and nothing on a heading', async () => {
		const several = mountInner(varied, parse('One'));
		const ghosts = (target: HTMLElement) => [
			target.querySelector('.qm-hash-kind')?.getAttribute('data-kind'),
			target.querySelector('.qm-hash-rest')?.getAttribute('data-rest')
		];
		const v = await typed(several.editor, docText(several.target), 'One', '# ');
		expect(ghosts(several.target)).toEqual(['finding', undefined]);
		press(docText(several.target), 'ArrowDown');
		await settle();
		expect(ghosts(several.target)).toEqual(['stamp', undefined]);
		v.dispatch(v.state.tr.insertText('Finding :', 3, 6));
		caretAtEnd(v, 3);
		await settle();
		expect(ghosts(several.target)).toEqual([undefined, ':']);
		unmountAll();
		const { target, editor } = mountInner(abstracted, parse('One'));
		await hash(editor, docText(target), 'One');
		expect(ghosts(target)).toEqual(['section', undefined]);
	});

	it('stays up over spaces past the `#`, and a pick starts the card with the caret in its title', async () => {
		const doc = parse('One');
		const { target, editor } = mountInner(varied, doc);
		const v = viewOf(editor, docText(target));
		v.dispatch(v.state.tr.delete(1, 4));
		for (const char of '#  fi') v.dispatch(v.state.tr.insertText(char));
		await settle();
		expect(names(document.body)).toEqual(['Finding']);
		expect(target.querySelector('.qm-hash-rest')?.getAttribute('data-rest')).toBe('nding ::');
		await enter();
		expect(doc.cards.map((c) => c.kind)).toEqual(['finding']);
		expect(document.activeElement).toBe(leaves(target, '.qm-card-header')[0]);
	});

	it('leaves a blank line under a card written over text, and undo takes it too', async () => {
		for (const [quill, line] of [
			[varied, '# finding :: Crack'],
			[abstracted, '# Crack']
		] as const) {
			const doc = parse('One', '', '# Below');
			const { target, editor } = mountInner(quill, doc);
			const v = viewOf(editor, docText(target));
			v.dispatch(v.state.tr.delete(1, 4));
			for (const char of line) v.dispatch(v.state.tr.insertText(char));
			await settle();
			await enter();
			const under = activeView(editor);
			expect(document.activeElement).toBe(leaves(target, '.qm-body-leaf')[0]);
			under.dispatch(under.state.tr.insertText('Text.'));
			await settle();
			expect(sectionsOf(doc)).toEqual([['Crack', 'Text.\n\n# Below']]);
			undoKey();
			await settle();
			undoKey();
			await settle();
			expect(doc.cards).toHaveLength(0);
			expect(body(doc)).toContain('Crack\n\n# Below');
			unmountAll();
		}
	});

	it('comes back once what matched nothing is deleted, and not for a caret walked back', async () => {
		const doc = parse('One');
		const { target, editor } = mountInner(varied, doc);
		const v = viewOf(editor, docText(target));
		const type = async (text: string) => {
			for (const char of text) v.dispatch(v.state.tr.insertText(char));
			await settle();
		};
		const erase = async (n: number) => {
			for (; n; n--)
				v.dispatch(v.state.tr.delete(v.state.selection.from - 1, v.state.selection.from));
			await settle();
		};
		const rest = () => target.querySelector('.qm-hash-rest')?.getAttribute('data-rest');
		v.dispatch(v.state.tr.delete(1, 4));
		await type('# finx');
		expect(names(document.body)).toEqual([]);
		await erase(1);
		expect(names(document.body)).toEqual(['Finding']);
		expect(rest()).toBe('ding ::');
		await type('ish :: it');
		expect(names(document.body)).toEqual([]);
		await erase(9);
		expect(names(document.body)).toEqual(['Finding']);
		await type('ish market');
		v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, 6)));
		await settle();
		expect(names(document.body)).toEqual([]);
		await enter();
		expect(doc.cards).toHaveLength(0);
	});

	it('is made again by redo once undone', async () => {
		const doc = parse('One', '', 'Two');
		const { target, editor } = mountInner(varied, doc);
		await typed(editor, docText(target), 'Two', '#');
		press(docText(target), 'Enter');
		await settle();
		const cut = sectionsOf(doc);
		undoKey();
		await settle();
		expect(doc.cards).toHaveLength(0);
		press(document.activeElement as HTMLElement, 'z', { ctrlKey: true, shiftKey: true });
		await settle();
		expect(sectionsOf(doc)).toEqual(cut);
	});

	it('gives the text to a kind with a body', async () => {
		const doc = parse('Above.', '', 'Crack', '', 'Below.');
		const { target, editor } = mountInner(varied, doc);
		await typed(editor, docText(target), 'Crack', '#fin');
		press(docText(target), 'Enter');
		await settle();
		expect(body(doc)).toBe('Above.');
		expect(doc.cards.map((c) => c.kind)).toEqual(['finding']);
		expect(sectionsOf(doc)).toEqual([['Crack', 'Below.']]);
		undoKey();
		await settle();
		expect(doc.cards).toHaveLength(0);
		undoKey();
		await settle();
		expect(body(doc)).toBe('Above.\n\nCrack\n\nBelow.');
	});

	it('takes the card back once what was typed since is undone', async () => {
		const doc = parse('Above.', '', 'Crack');
		const { target, editor } = mountInner(varied, doc);
		await typed(editor, docText(target), 'Crack', '#fin');
		press(docText(target), 'Enter');
		await settle();
		const v = activeView(editor);
		v.dispatch(v.state.tr.insertText('Old '));
		await settle();
		expect(sectionsOf(doc)[0]).toEqual(['Old Crack', '']);
		undoKey();
		await settle();
		expect(sectionsOf(doc)[0]).toEqual(['Crack', '']);
		undoKey();
		await settle();
		expect(doc.cards).toHaveLength(0);
	});

	it('puts a line no title holds in the body', async () => {
		const doc = parse('Above.', '', 'Crack[^1]', '', '[^1]: Seen twice.');
		const { target, editor } = mountInner(varied, doc);
		const line = viewOf(editor, docText(target)).state.doc.child(1).textContent;
		await typed(editor, docText(target), line, '#fin');
		press(docText(target), 'Enter');
		await settle();
		expect(sectionsOf(doc)[0]![0]).toBe('Finding');
		expect(sectionsOf(doc)[0]![1]).toContain('Seen twice.');
	});

	it('leaves in place what the kind has no room for', async () => {
		const doc = parse('Above.', '', 'Crack', '', 'Below.');
		const { target, editor } = mountInner(varied, doc);
		await typed(editor, docText(target), 'Crack', '#sta');
		press(docText(target), 'Enter');
		await settle();
		expect(body(doc)).toBe('Above.\n\nCrack\n\nBelow.');
		expect(doc.cards.map((c) => c.kind)).toEqual(['stamp']);
	});

	it('joins no card holding a field the text could not keep', async () => {
		const doc = parse('One', '', '# finding :: Two', '', '~~~yaml', 'risk: high', '~~~');
		const { target, editor } = mountInner(varied, doc);
		const title = leaves(target, '.qm-card-header')[0]!;
		const v = viewOf(editor, title);
		v.dispatch(v.state.tr.setSelection(TextSelection.atStart(v.state.doc)));
		press(title, 'Backspace');
		await settle();
		expect(doc.cards).toHaveLength(1);
	});
});

describe('a new card’s title', () => {
	const seeded = quillOf(
		'  finding:\n    title: {}\n    body: {}\n    fields: {}\n    seed: { $title: Open item }\n' +
			'  stamp:\n    fields:\n      mark: { type: text, default: "" }\n',
		'    body: {}\n'
	);
	const sole = quillOf(
		'  section:\n    title: {}\n    body: {}\n    seed: { $title: Open item }\n',
		'    body: {}\n'
	);
	const line = async (editor: InnerRef, target: HTMLElement, text: string) => {
		const v = viewOf(
			editor,
			target.querySelector<HTMLElement>('.qm-document .qm-body-leaf .ProseMirror')!
		);
		v.dispatch(v.state.tr.setSelection(TextSelection.atEnd(v.state.doc)));
		for (const char of text) v.dispatch(v.state.tr.insertText(char));
		await settle();
	};
	const add = (target: HTMLElement) =>
		[...target.querySelectorAll<HTMLButtonElement>('button')].find(
			(b) => b.textContent.trim() === '# Finding'
		)!;

	const ways: Record<
		string,
		[typeof seeded, (editor: InnerRef, target: HTMLElement) => Promise<void>]
	> = {
		'the `#` menu': [
			seeded,
			async (editor, target) => {
				await line(editor, target, '#');
				await enter();
			}
		],
		'a `# finding ::` line': [
			seeded,
			async (editor, target) => {
				await line(editor, target, '# finding ::');
				await enter();
			}
		],
		'a `# section ::` line in a quill of sections': [
			sole,
			async (editor, target) => {
				await line(editor, target, '# section ::');
				await enter();
			}
		],
		'the button at the end': [
			seeded,
			async (_, target) => {
				add(target).focus();
				add(target).click();
				await settle();
			}
		]
	};
	for (const [way, [quill, start]] of Object.entries(ways))
		it(`is selected by ${way}, so typing replaces it and a delete leaves it blank`, async () => {
			const doc = parse();
			const { target, editor } = mountInner(quill, doc);
			await start(editor, target);
			expect(sectionsOf(doc)[0]![0]).toBe('Open item');
			await vi.waitFor(() =>
				expect(leaves(target, '.qm-card-header')).toContain(document.activeElement)
			);
			const v = activeView(editor);
			const { from, to } = v.state.selection;
			expect(isOffered(v.state.selection)).toBe(true);
			expect(v.state.doc.textBetween(from, to)).toBe('Open item');
			v.dispatch(v.state.tr.insertText('Rust'));
			expect(sectionsOf(doc)[0]![0]).toBe('Rust');
			v.dispatch(v.state.tr.delete(0, v.state.doc.content.size));
			expect(doc.card(0).title).toBeUndefined();
		});

	it('is the writer’s words where the line has them, and is not selected', async () => {
		const doc = parse('Loose railing');
		const { target, editor } = mountInner(seeded, doc);
		const v = viewOf(
			editor,
			target.querySelector<HTMLElement>('.qm-document .qm-body-leaf .ProseMirror')!
		);
		v.dispatch(v.state.tr.setSelection(TextSelection.atStart(v.state.doc)).insertText('#'));
		await settle();
		await enter();
		expect(sectionsOf(doc)[0]![0]).toBe('Loose railing');
		expect(activeView(editor).state.selection.empty).toBe(true);
	});

	it('is landed on again by redo as the start landed', async () => {
		const doc = parse();
		const { target, editor } = mountInner(seeded, doc);
		await line(editor, target, '#');
		await enter();
		undoKey();
		await settle();
		expect(doc.cards).toHaveLength(0);
		press(document.activeElement as HTMLElement, 'z', { ctrlKey: true, shiftKey: true });
		await settle();
		expect(sectionsOf(doc)[0]![0]).toBe('Open item');
		await vi.waitFor(() => expect(isOffered(activeView(editor).state.selection)).toBe(true));
	});

	it('keeps its selection through the second press of a double click on the button', async () => {
		const doc = parse();
		const { target, editor } = mountInner(seeded, doc);
		add(target).click();
		await settle();
		await vi.waitFor(() => expect(isOffered(activeView(editor).state.selection)).toBe(true));
		const second = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
		activeView(editor).dom.dispatchEvent(second);
		expect(second.defaultPrevented).toBe(true);
		expect(isOffered(activeView(editor).state.selection)).toBe(true);
	});
});
