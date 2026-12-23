// @vitest-environment jsdom
// `@`: a menu of what the document's bibliography and the leaf itself hold, whose pick writes a
// reference and names its target where nothing had. Typed through `handleTextInput` as a browser
// types it, and read off what the store holds.
import { describe, it, expect } from 'vitest';
import { NodeSelection, Selection, TextSelection } from 'prosemirror-state';
import { undo } from 'prosemirror-history';
import type { EditorView } from 'prosemirror-view';
import type { Document } from '@quillmark/wasm';
import {
	createField,
	DEFAULT_REF_STRINGS as S,
	type FieldController,
	type LeafViews,
	type RefMenuState,
	type RefScope,
	type SlashState
} from '$lib/core/codec';
import { core, example, md, mount, press, quill, viewOf } from './_util.js';

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const BIB = `@article{vaswani, author = {Vaswani, Ashish and Shazeer, Noam and Parmar, Niki},
	title = {Attention Is All You Need}, year = {2017}}
@book{godel, author = {Kurt G{\\"o}del}, title = {On Undecidable Propositions}, year = {1931}}`;

interface Leaf {
	doc: Document;
	view: EditorView;
	cells(): EditorView[];
	menu(): RefMenuState | undefined;
	slash(): SlashState | undefined;
	/** Run the insert menu's item `name`. */
	run(name: string): void;
	names(): string[];
	markdown(): string;
	focused(): number;
	rescope(scope: RefScope): void;
	destroy(): void;
}

function body(markdown: string, source: string | null = BIB): Leaf {
	const doc = example();
	doc.replace({}, md(markdown));
	let menu: RefMenuState | undefined;
	let slash: SlashState | undefined;
	let focused = 0;
	let scope: RefScope =
		source === null
			? {}
			: { bibliography: { title: 'Bibliography', source, focus: () => void focused++ } };
	const field = createField({
		doc,
		quill: quill(),
		addr: {},
		container: mount(),
		refs: () => scope,
		onRefs: (next) => (menu = next),
		onSlash: (next) => (slash = next)
	});
	const view = viewOf(field);
	view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
	return {
		doc,
		view,
		cells: () => (field as FieldController & LeafViews).nestedViews(),
		menu: () => menu,
		slash: () => slash,
		run: (name) => (field as FieldController & LeafViews).slashPick(name),
		names: () => menu?.items.map((row) => row.name) ?? [],
		markdown: () => (core.exportMarkdown(doc.main.body) as string).trim(),
		focused: () => focused,
		rescope: (next) => {
			scope = next;
			(field as FieldController & LeafViews).refreshRefs();
		},
		destroy: () => field.destroy()
	};
}

function type(view: EditorView, text: string): void {
	for (const ch of text) {
		const { from, to } = view.state.selection;
		const plain = () => view.state.tr.insertText(ch, from, to);
		if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, plain)))
			view.dispatch(plain());
	}
}

const spelled = (markdown: string): string => (core.exportMarkdown(md(markdown)) as string).trim();

const PAPER = `## Prior Work

![d](sun.png)

: The Sun, drawn.

| a |
| --- |
| 1 |

: Totals by year. {#tbl:mine}

$$a+b$$

## Thanks {.unnumbered}

See x`;

describe('what `@` lists', () => {
	it('is the bibliography, then what the leaf holds in its order, each of those with its kind', () => {
		const leaf = body(PAPER);
		type(leaf.view, ' @');
		expect(leaf.menu()!.items.map((row) => [row.name, row.kind])).toEqual([
			[S.refCitation(['Vaswani', 'Shazeer', 'Parmar'], '2017'), undefined],
			[S.refCitation(['Gödel'], '1931'), undefined],
			['Prior Work', S.refRowKind('section')],
			['The Sun, drawn.', S.refRowKind('figure')],
			['Totals by year.', S.refRowKind('table')],
			['a+b', S.refRowKind('equation')]
		]);
		leaf.destroy();
	});

	it.each([
		['shaz', ['Vaswani et al., 2017']],
		['GODEL', ['Gödel, 1931']],
		['undec', ['Gödel, 1931']],
		['fig', ['The Sun, drawn.']],
		['drawn', ['The Sun, drawn.']],
		['tbl', ['Totals by year.']],
		['raw', []]
	])('`@%s` narrows it by the start of any word a row holds', (query, names) => {
		const leaf = body(PAPER);
		type(leaf.view, ` @${query}`);
		expect(leaf.names()).toEqual(names);
		leaf.destroy();
	});

	it('puts a name the query opens ahead of one it is only somewhere in', () => {
		const leaf = body('## The Sun and the Moon\n\nWords.\n\n## Moon\n\nWords.');
		type(leaf.view, ' @');
		expect(leaf.names().slice(-2)).toEqual(['The Sun and the Moon', 'Moon']);
		type(leaf.view, 'moon');
		expect(leaf.names()).toEqual(['Moon', 'The Sun and the Moon']);
		leaf.destroy();
	});

	it('opens at a word boundary, never inside a word, an address or code', () => {
		for (const [lead, opens] of [
			['me', false],
			[' ', true],
			[' (', true],
			[' `a', false]
		] as const) {
			const leaf = body('See x');
			type(leaf.view, `${lead}@`);
			expect(leaf.menu() !== undefined, JSON.stringify(lead)).toBe(opens);
			leaf.destroy();
		}
		const code = body('```\nx\n```');
		type(code.view, ' @');
		expect(code.menu()).toBeUndefined();
		code.destroy();
	});

	it('matching nothing leaves Enter and the text to the writer', () => {
		const leaf = body('See x');
		type(leaf.view, ' @nobody');
		expect(leaf.names()).toEqual([]);
		press(leaf.view, 'Enter');
		expect(leaf.doc.main.body.text).toBe('See x @nobody\n');
		expect(leaf.doc.main.body.islands ?? []).toEqual([]);
		leaf.destroy();
	});
});

describe('a pick', () => {
	it('cites an entry in place of the run, the caret after it', () => {
		const leaf = body('See x');
		type(leaf.view, ' @vas');
		press(leaf.view, 'Enter');
		type(leaf.view, '.');
		expect(leaf.markdown()).toBe(spelled('See x [@vaswani].'));
		leaf.destroy();
	});

	it('names a target that had no name, and both go in one undo', () => {
		const leaf = body(PAPER);
		type(leaf.view, ' @sun');
		const before = JSON.stringify(leaf.doc.main.body);
		press(leaf.view, 'Enter');
		expect(leaf.markdown()).toContain(': The Sun, drawn. {#fig:the-sun-drawn}');
		expect(leaf.markdown()).toMatch(/@fig:the-sun-drawn$/);
		undo(leaf.view.state, leaf.view.dispatch);
		expect(JSON.stringify(leaf.doc.main.body)).toBe(before);
		leaf.destroy();
	});

	it('keeps the name a target has', () => {
		const leaf = body(PAPER);
		type(leaf.view, ' @totals');
		press(leaf.view, 'Enter');
		expect(leaf.markdown()).toContain('{#tbl:mine}');
		expect(leaf.markdown()).toMatch(/@tbl:mine$/);
		leaf.destroy();
	});

	it('gives no two targets one name', () => {
		const leaf = body('## Work\n\n## Work\n\n$$a$$ {#eq:1}\n\n$$b$$\n\nSee x');
		const pick = (query: string, down: number) => {
			type(leaf.view, ` @${query}`);
			for (let i = 0; i < down; i++) press(leaf.view, 'ArrowDown');
			press(leaf.view, 'Enter');
		};
		pick('sec', 0);
		pick('sec', 1);
		pick('b', 0);
		expect(leaf.markdown()).toMatch(/@sec:work @sec:work-2 @eq:2$/);
		leaf.destroy();
	});

	it('names a caption with no ASCII in it by number', () => {
		const leaf = body('![d](a.png)\n\n: 太陽\n\nSee x');
		type(leaf.view, ' @太');
		press(leaf.view, 'Enter');
		expect(leaf.markdown()).toMatch(/@fig:1$/);
		leaf.destroy();
	});

	it('in a table cell points into the leaf the table is in, in one undo', () => {
		const leaf = body('## Work\n\n| a |\n| --- |\n| x |');
		const cell = leaf.cells().at(-1)!;
		cell.dispatch(cell.state.tr.setSelection(Selection.atEnd(cell.state.doc)));
		type(cell, ' @wor');
		expect(leaf.names()).toEqual(['Work']);
		const before = JSON.stringify(leaf.doc.main.body);
		press(cell, 'Enter');
		expect(leaf.markdown()).toContain('{#sec:work}');
		expect(leaf.markdown()).toContain('x @sec:work |');
		undo(leaf.view.state, leaf.view.dispatch);
		expect(JSON.stringify(leaf.doc.main.body)).toBe(before);
		leaf.destroy();
	});
});

describe('the insert menu’s reference', () => {
	const offered = (leaf: Leaf): string[] => {
		type(leaf.view, ' /');
		return leaf.slash()!.items;
	};

	it('is offered where a reference could name something', () => {
		for (const [markdown, source, reference] of [
			['See x', null, false],
			['See x', '', true],
			['## Work\n\nSee x', null, true]
		] as const) {
			const leaf = body(markdown, source);
			expect(offered(leaf).includes('reference'), `${markdown}, ${source}`).toBe(reference);
			leaf.destroy();
		}
	});

	it('opens what `@` opens, and takes its own `@` back on Escape', () => {
		const leaf = body('## Work\n\nSee x');
		type(leaf.view, ' @');
		const typed = leaf.names();
		press(leaf.view, 'Escape');
		offered(leaf);
		leaf.run('reference');
		expect(leaf.names()).toEqual(typed);
		press(leaf.view, 'Escape');
		expect(leaf.doc.main.body.text).toBe('Work\nSee x @ ');
		leaf.destroy();
	});

	it('over an empty bibliography, the one row goes to its field', () => {
		const leaf = body('See x', '');
		offered(leaf);
		leaf.run('reference');
		expect(leaf.names()).toEqual([S.refNoEntries('Bibliography')]);
		press(leaf.view, 'Enter');
		expect(leaf.focused()).toBe(1);
		expect(leaf.doc.main.body.text).not.toMatch(/[@/]/);
		leaf.destroy();
	});
});

describe('a reference says', () => {
	const mark = (leaf: Leaf) => leaf.view.dom.querySelector<HTMLElement>('.qm-atom')!;

	it('what it names, and that it names nothing once the engine has said so', () => {
		const leaf = body('See [@vaswani]');
		expect(mark(leaf).title).toContain('Attention Is All You Need');
		expect(mark(leaf).classList.contains('qm-ref-unresolved')).toBe(false);
		leaf.rescope({ unresolved: new Set(['vaswani']) });
		expect(mark(leaf).title).toBe(S.refUnresolved('vaswani'));
		expect(mark(leaf).classList.contains('qm-ref-unresolved')).toBe(true);
		leaf.destroy();
	});

	it('nothing of a key the engine has not spoken of', () => {
		const leaf = body('See [@nobody]');
		expect(mark(leaf).title).toBe('');
		expect(mark(leaf).classList.contains('qm-ref-unresolved')).toBe(false);
		leaf.destroy();
	});
});

describe('a reference draws', () => {
	const drawn = (view: EditorView): string[] =>
		[...view.dom.querySelectorAll('[data-qm-island="ref"]')].map((el) => {
			const words = el.cloneNode(true) as Element;
			// What an equation's drawing holds depends on whether KaTeX is in; its label does not.
			for (const math of words.querySelectorAll('[role="math"]'))
				math.replaceWith(math.getAttribute('aria-label')!);
			return words.textContent!;
		});

	it.each([
		['[@vaswani]', '[Vaswani et al., 2017]'],
		['[@vaswani, p. 7]', '[Vaswani et al., 2017, p. 7]'],
		['[@vaswani; @godel, ch. 2]', '[Vaswani et al., 2017; Gödel, 1931, ch. 2]'],
		['@{vaswani}', 'Vaswani et al. (2017)'],
		['@{vaswani} [p. 7]', 'Vaswani et al. (2017, p. 7)'],
		['[@bare]', '[bare]'],
		['@tbl:mine', 'Table: Totals by year'],
		['[@eq:one, left]', 'Equation: a+b, left'],
		['@sec:thanks', 'Section: Thanks'],
		['[@vaswani; @nobody]', '[Vaswani et al., 2017; @nobody]'],
		['[@nobody, p. 7]', '[@nobody, p. 7]']
	])('`%s` as `%s`', (markdown, words) => {
		const paper = PAPER.replace('$$a+b$$', () => '$$a+b$$ {#eq:one}').replace(
			'{.unnumbered}',
			'{#sec:thanks .unnumbered}'
		);
		const leaf = body(paper.replace('See x', markdown), `${BIB}\n@misc{bare}`);
		expect(drawn(leaf.view)).toEqual([words]);
		expect(leaf.markdown()).toMatch(new RegExp(`${RegExp.escape(spelled(markdown))}$`));
		leaf.destroy();
	});

	it('a long name cut, its title holding the whole', () => {
		const title = 'An Anonymous Work of a Rather Long Name';
		const leaf = body('See [@anon]', `@misc{anon, title = {${title}}}`);
		const [cut] = /^\[(.*)…\]$/.exec(drawn(leaf.view)[0]!)!.slice(1);
		expect(title.startsWith(cut!)).toBe(true);
		expect(leaf.view.dom.querySelector('.qm-atom')!.getAttribute('title')).toBe(title);
		leaf.destroy();
	});

	it('the first words of a long caption, its title holding the whole', () => {
		const caption = 'Average distance of each planet from the Sun';
		const leaf = body(`![d](a.png)\n\n: ${caption} {#fig:x}\n\nSee @fig:x`);
		const [cut] = /^Figure: (.*)…$/.exec(drawn(leaf.view).at(-1)!)!.slice(1);
		expect(caption.startsWith(cut!)).toBe(true);
		expect(leaf.view.dom.querySelector('p > .qm-atom')!.getAttribute('title')).toBe(caption);
		leaf.destroy();
	});

	it('a caption’s words without the reference in it', () => {
		const leaf = body('![d](a.png)\n\n: After [@vaswani], redrawn {#fig:x}\n\nSee @fig:x');
		expect(drawn(leaf.view).at(-1)).toBe('Figure: After, redrawn');
		leaf.destroy();
	});

	it('its markdown again once the engine says its key names nothing', () => {
		const leaf = body('See [@vaswani]');
		leaf.rescope({
			bibliography: { title: '', source: BIB, focus: () => {} },
			unresolved: new Set(['vaswani'])
		});
		expect(drawn(leaf.view)).toEqual(['[@vaswani]']);
		leaf.destroy();
	});

	it('what its target says now, in the body, a cell and a caption', () => {
		const leaf = body(
			'## Work {#sec:w}\n\n| a |\n| --- |\n| @sec:w [@vaswani] |\n\n: By @sec:w.\n\nSee @sec:w'
		);
		expect(drawn(leaf.view)).toEqual([
			'Section: Work',
			'[Vaswani et al., 2017]',
			'Section: Work',
			'Section: Work'
		]);
		leaf.view.dispatch(leaf.view.state.tr.insertText('ing', 5));
		leaf.rescope({
			bibliography: { title: '', source: BIB.replace('2017', '2018'), focus: () => {} }
		});
		const now = [
			'Section: Working',
			'[Vaswani et al., 2018]',
			'Section: Working',
			'Section: Working'
		];
		expect(drawn(leaf.view)).toEqual(now);
		undo(leaf.view.state, leaf.view.dispatch);
		expect(drawn(leaf.view).at(-1)).toBe('Section: Work');
		leaf.destroy();
	});

	it('and copies as its markdown', () => {
		const leaf = body('See [@vaswani, p. 7]');
		const { state } = leaf.view;
		const all = state.selection.constructor as typeof TextSelection;
		const { dom, text } = leaf.view.serializeForClipboard(
			all.create(state.doc, 1, state.doc.content.size - 1).content()
		);
		expect(text).toBe('See [@vaswani, p. 7]');
		expect(dom.textContent).toBe('See [@vaswani, p. 7]');
		leaf.destroy();
	});
});

describe('the panel of a reference to one thing', () => {
	/** A body's first reference, selected, and the controls its panel shows. */
	function opened(markdown: string) {
		const leaf = body(markdown);
		let at = -1;
		leaf.view.state.doc.descendants((node, pos) => {
			if (node.attrs.islandType === 'ref') at = pos;
		});
		const { doc, tr } = leaf.view.state;
		leaf.view.dispatch(tr.setSelection(NodeSelection.create(doc, at)));
		press(leaf.view, 'Enter');
		const shown = () =>
			[
				...leaf.view.dom.querySelectorAll<HTMLInputElement>('.qm-atom-panel :is(input, textarea)')
			].filter((el) => !el.closest('[hidden]'));
		const [detail, check] = [shown()[0]!, shown().at(-1)!];
		const key = (el: HTMLElement, name: string) =>
			el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
		return { leaf, shown, detail, check, key };
	}

	it.each([
		['p. 7', '[@vaswani, p. 7]'],
		['pp. 7; 9 [n. 2]', '[@vaswani, pp. 7\\; 9 \\[n. 2\\]]'],
		['; @godel', '[@vaswani, \\; \\@godel]']
	])('takes the detail `%s` whole, the caret after the reference', (typed, markdown) => {
		const { leaf, detail, key } = opened('See [@vaswani]');
		expect(document.activeElement).toBe(detail);
		detail.value = typed;
		key(detail, 'Enter');
		type(leaf.view, '.');
		expect(leaf.markdown()).toBe(`See ${markdown}.`);
		leaf.destroy();
	});

	it('Escape puts the detail back', () => {
		const { leaf, detail, key } = opened('See [@vaswani, p. 7]');
		expect(detail.value).toBe('p. 7');
		detail.value = 'p. 8';
		key(detail, 'Escape');
		expect(leaf.markdown()).toBe('See [@vaswani, p. 7]');
		expect(detail.value).toBe('p. 7');
		leaf.destroy();
	});

	it('the checkbox writes at once and keeps the focus', () => {
		const before = 'See [@vaswani, p. 7]';
		const { leaf, check } = opened(before);
		check.click();
		expect(leaf.markdown()).toBe('See @{vaswani} [p. 7]');
		expect(document.activeElement).toBe(check);
		undo(leaf.view.state, leaf.view.dispatch);
		expect(leaf.markdown()).toBe(before);
		leaf.destroy();
	});

	it.each(['[@vaswani; @godel]', '[@nobody]', '[@sec:w, left]', '@{sec:w}'])(
		'is the markdown for `%s`, which the controls would lose some of',
		(markdown) => {
			const { leaf, shown } = opened(`## Work {#sec:w}\n\nSee ${markdown}`);
			expect(shown().map((el) => el.value)).toEqual([markdown]);
			leaf.destroy();
		}
	);

	it('does not open on something in the document, which has nothing to set', () => {
		const { leaf, shown } = opened('## Work {#sec:w}\n\nSee @sec:w');
		expect(shown()).toEqual([]);
		expect(leaf.view.state.selection).toBeInstanceOf(NodeSelection);
		leaf.destroy();
	});
});

describe('a reference typed out', () => {
	it.each([
		['@vaswani shows', 'See x [@vaswani] shows'],
		['@vaswani, and', 'See x [@vaswani], and'],
		['[@vaswani, p. 7] shows', 'See x [@vaswani, p. 7] shows']
	])('`%s` is one', (typed, markdown) => {
		const leaf = body('See x');
		type(leaf.view, ` ${typed}`);
		expect(leaf.doc.main.body.islands).toHaveLength(1);
		expect(leaf.markdown()).toBe(spelled(markdown));
		leaf.destroy();
	});

	it.each([
		['@nobody shows', BIB],
		['me@vaswani.org shows', BIB],
		['@vaswanis shows', BIB],
		['[@handle] says', null]
	])('`%s` stays text', (typed, source) => {
		const leaf = body('See x', source);
		type(leaf.view, ` ${typed}`);
		expect(leaf.doc.main.body.text).toBe(`See x ${typed}`);
		leaf.destroy();
	});
});

it('selecting past a picked reference reaches it as one thing', () => {
	const leaf = body('See x');
	type(leaf.view, ' @vas');
	press(leaf.view, 'Enter');
	const { state } = leaf.view;
	expect(state.selection).toBeInstanceOf(TextSelection);
	expect(NodeSelection.create(state.doc, state.selection.from - 1).node.attrs.islandType).toBe(
		'ref'
	);
	leaf.destroy();
});
