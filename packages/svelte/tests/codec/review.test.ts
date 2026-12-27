// @vitest-environment jsdom
// The review layer of a prose leaf: a proposal draws over the blocks it names, in the leaf's own
// flow, and writes nothing while it stands; it reads as an edit of its paragraph, and taking it
// writes what was drawn as plain text. The leaf draws no answers of its own: the editor's answer
// card answers through `answerReview`.
import { describe, it, expect, afterEach } from 'vitest';
import { redo, undo } from 'prosemirror-history';
import { TextSelection } from 'prosemirror-state';
import { createField } from '$lib/core/codec';
import type {
	BlockPlace,
	FieldController,
	ReviewAction,
	ReviewReport,
	TextReview
} from '$lib/core/codec';
import type { Document } from '@quillmark/wasm';
import type { Node as PMNode } from 'prosemirror-model';
import { nearestChange, type CaretSpan } from '$lib/core/codec/review-caret.js';
import { core, example, md, mount, quill, viewOf } from './_util.js';

interface Leaf {
	doc: Document;
	field: FieldController;
	el: HTMLElement;
	acts: [string, ReviewAction][];
	points: (string | undefined)[];
	drawn: string[][];
	reports: ReviewReport[];
}

const open: FieldController[] = [];
afterEach(() => {
	for (const field of open.splice(0)) field.destroy();
});

function leafOver(markdown: string): Leaf {
	const doc = example();
	doc.replace({}, md(markdown));
	const el = mount();
	const acts: Leaf['acts'] = [];
	const points: Leaf['points'] = [];
	const drawn: string[][] = [];
	const reports: ReviewReport[] = [];
	const field = createField({
		doc,
		quill: quill(),
		addr: {},
		container: el,
		onReview: (id, action) => acts.push([id, action]),
		onReviewPoint: (id) => points.push(id),
		onReviewDrawn: (report) => {
			drawn.push([...report.ids]);
			reports.push(report);
		}
	});
	open.push(field);
	return { doc, field, el, acts, points, drawn, reports };
}

/** The offset of the first `text` in the body. */
function offsetOf(leaf: Leaf, text: string): number {
	const at = leaf.doc.documentCard.body.text.indexOf(text);
	if (at < 0) throw new Error(`no ${text} in the body`);
	return at;
}

/** The body's blocks from the one holding the first `from` to the one holding the first `to`. */
function over(leaf: Leaf, from: string, to = from): { replace: string[] } {
	const start = offsetOf(leaf, from);
	const end = offsetOf(leaf, to) + to.length;
	const replace = leaf.doc
		.blocks({})
		.filter((b) => b.start < end && b.end > start)
		.map((b) => b.id);
	return { replace };
}

/** Beside the block holding the first `text`: before it where `text` opens the body, else
 *  after it. */
function beside(leaf: Leaf, text: string): { insert: BlockPlace } {
	const at = offsetOf(leaf, text);
	const blocks = leaf.doc.blocks({});
	const block = blocks.find((b) => b.start <= at && at <= b.end)!;
	return { insert: at === 0 ? { before: block.id } : { after: block.id } };
}

/** Put the caret a character into the first `text` of the body, in a focused leaf. */
function caretIn(leaf: Leaf, text: string): void {
	const view = viewOf(leaf.field);
	const at = 2 + leaf.doc.documentCard.body.text.indexOf(text);
	view.focus();
	view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
}

/** Answer the first item the leaf draws, as the editor's answer card does. */
function answerFirst(leaf: Leaf, action: 'accept' | 'dismiss'): void {
	const id = leaf.el.querySelector('[data-qm-review]')?.getAttribute('data-qm-review');
	expect(id).toBeTruthy();
	expect(leaf.field.answerReview(id!, action)).toBe(true);
}

/** What the reader would read were every proposal taken: the leaf's text less what is struck. */
function proposedText(el: HTMLElement): string {
	const copy = el.querySelector('.ProseMirror')!.cloneNode(true) as HTMLElement;
	for (const gone of copy.querySelectorAll('.qm-review-out, del')) gone.remove();
	for (let emptied; (emptied = copy.querySelector('li:empty, ul:empty, ol:empty'));)
		emptied.remove();
	return [...copy.children].map((block) => block.textContent).join('\n');
}

/** The leaf's blocks as the reader reads them. */
const shownText = (el: HTMLElement): string =>
	[...el.querySelector('.ProseMirror')!.children].map((block) => block.textContent).join('\n');

const texts = (el: HTMLElement, selector: string): string[] =>
	[...el.querySelectorAll(selector)].map((node) => node.textContent ?? '');

describe('a proposal', () => {
	it('reads its paragraph as rewritten: the words that go struck, the words that come added', () => {
		const leaf = leafOver('The quick brown fox jumps over the lazy dog.');
		const after = 'The quick red fox leaps over the lazy dog.';
		const before = leaf.doc.toMarkdown();
		leaf.field.setReview([{ id: 'r1', ...over(leaf, 'brown'), after }]);
		expect(texts(leaf.el, 'del.qm-review-del')).toEqual(['brown', 'jumps']);
		expect(texts(leaf.el, 'ins.qm-review-ins')).toEqual(['red', 'leaps']);
		expect(proposedText(leaf.el)).toBe(after);
		expect(leaf.doc.toMarkdown()).toBe(before);
	});

	it('draws a table it adds as its cells, and redraws one whose cells change', () => {
		const leaf = leafOver('Opening line.');
		const propose = (cell: string) =>
			leaf.field.setReview([
				{ id: 'r1', insert: 'end', after: `| Item | Cost |\n| --- | --- |\n| Ink | ${cell} |` }
			]);
		propose('**4**');
		expect(texts(leaf.el, '.qm-review-add th')).toEqual(['Item', 'Cost']);
		expect(texts(leaf.el, '.qm-review-add td')).toEqual(['Ink', '4']);
		expect(texts(leaf.el, '.qm-review-add td strong')).toEqual(['4']);
		propose('5');
		expect(texts(leaf.el, '.qm-review-add td')).toEqual(['Ink', '5']);
	});

	it('draws nothing for a proposal that would write nothing, and says so', () => {
		const leaf = leafOver('The quick brown fox.');
		leaf.field.setReview([{ id: 'r1', ...over(leaf, 'quick'), after: 'The quick brown fox.' }]);
		expect(leaf.el.querySelector('[data-qm-review], .qm-review-held')).toBeNull();
		expect(leaf.reports.at(-1)?.undrawn).toEqual([{ id: 'r1', reason: 'applied' }]);
	});
});

describe('a proposal over a paragraph the reader goes on writing', () => {
	/** `The quick brown fox.` proposed as `The quick red fox.`, then `text` typed over `[from, to)`
	 *  of the first `at` in the body. */
	function typed(text: string, at: string, from = 0, to = from): Leaf {
		const leaf = leafOver('The quick brown fox.');
		leaf.field.setReview([{ id: 'r1', ...over(leaf, 'quick'), after: 'The quick red fox.' }]);
		const view = viewOf(leaf.field);
		const pos = 1 + leaf.doc.documentCard.body.text.indexOf(at);
		view.dispatch(view.state.tr.insertText(text, pos + from, pos + to));
		return leaf;
	}
	const marks = (leaf: Leaf) => [
		texts(leaf.el, 'del.qm-review-del'),
		texts(leaf.el, 'ins.qm-review-ins')
	];
	const taken = (leaf: Leaf): string => {
		const drawn = proposedText(leaf.el);
		answerFirst(leaf, 'accept');
		expect(shownText(leaf.el)).toBe(drawn);
		return leaf.doc.documentCard.body.text;
	};

	it.each([
		['elsewhere in it', 'Truly, ', 'The', 'Truly, The quick red fox.'],
		['against the head of a word it rewrites', 'very ', 'brown', 'The quick very red fox.'],
		['against the tail of one', ' and grey', ' fox', 'The quick red and grey fox.']
	])('leaves what was typed %s unstruck, and keeps it when taken', (_where, text, at, written) => {
		const leaf = typed(text, at);
		expect(marks(leaf)).toEqual([['brown'], ['red']]);
		expect(taken(leaf)).toBe(written);
	});

	it('gives the whole paragraph to the whole proposal where the reader rewrote past its words', () => {
		const leaf = leafOver('Keep this. Second is proposed.');
		leaf.field.setReview([
			{ id: 'r1', ...over(leaf, 'Keep'), after: 'Keep this. Second, rewritten.' }
		]);
		const view = viewOf(leaf.field);
		const at = 1 + leaf.doc.documentCard.body.text.indexOf('Second');
		view.dispatch(
			view.state.tr.insertText('My own sentence.', at, at + 'Second is proposed.'.length)
		);
		// The anchor's own range parts the struck run where it ends.
		expect(marks(leaf).map((run) => run.join(''))).toEqual([
			'Keep this. My own sentence.',
			'Keep this. Second, rewritten.'
		]);
		expect(leaf.reports.at(-1)?.outdated).toEqual(['r1']);
		expect(taken(leaf)).toBe('Keep this. Second, rewritten.');
	});
});

describe('a proposal by blocks', () => {
	/** The ids of the body's blocks, in order. */
	const ids = (leaf: Leaf): string[] => leaf.doc.blocks({}).map((b) => b.id);
	const marks = (leaf: Leaf) => [
		texts(leaf.el, 'del.qm-review-del'),
		texts(leaf.el, 'ins.qm-review-ins')
	];
	const accept = (leaf: Leaf): string => {
		const drawn = proposedText(leaf.el);
		answerFirst(leaf, 'accept');
		expect(shownText(leaf.el)).toBe(drawn);
		return leaf.doc.documentCard.body.text;
	};
	it('adds blocks that leave every block of the leaf its id', () => {
		const leaf = leafOver('One.\n\nTwo.');
		const [one, two] = ids(leaf);
		leaf.field.setReview([
			{ id: 'add', insert: { after: one }, after: 'Added.\n\nAdded too.' },
			{ id: 'drop', replace: [two], after: '' }
		]);
		expect(leaf.field.answerReview('add', 'accept')).toBe(true);
		expect(ids(leaf)).toContain(two);
		expect(leaf.field.answerReview('drop', 'accept')).toBe(true);
		expect(leaf.doc.documentCard.body.text).toBe('One.\nAdded.\nAdded too.');
	});

	it('rewrites a body whole to one text, whatever order its items are taken in', () => {
		const body = 'Write here.\n\n- Use bullets.\n\n  - Indent deeper.\n\nYou can **bold**.';
		const items = (leaf: Leaf): TextReview[] => {
			const [first, ...rest] = ids(leaf);
			return [
				{ id: 'one', replace: [first], after: 'One.' },
				...rest.map((id) => ({ id, replace: [id], after: '' })),
				{ id: 'add', insert: { after: first }, after: 'Two.\n\nThree.' }
			];
		};
		const orders = <T>(xs: readonly T[]): T[][] =>
			xs.length < 2
				? [[...xs]]
				: xs.flatMap((x, i) => orders(xs.toSpliced(i, 1)).map((rest) => [x, ...rest]));
		const probe = leafOver(body);
		const all = items(probe).map((item) => item.id);
		for (const order of orders(all)) {
			const leaf = leafOver(body);
			leaf.field.setReview(items(leaf));
			for (const id of order) expect(leaf.field.answerReview(id, 'accept'), id).toBe(true);
			expect(leaf.doc.documentCard.body.text, order.join(' ')).toBe('One.\nTwo.\nThree.');
			open.splice(open.indexOf(leaf.field), 1)[0].destroy();
		}
	});

	it('is outdated where a block it names is gone', () => {
		const leaf = leafOver('One here.\n\nTwo here.');
		const [one] = ids(leaf);
		leaf.field.setReview([{ id: 'r1', replace: [one, 'gone'], after: 'One there.\n\nTwo there.' }]);
		expect(leaf.reports.at(-1)?.outdated).toEqual(['r1']);
	});

	describe('with what its writer read', () => {
		/** `before` read by the writer, the body standing as `live` by the time it arrives. */
		function arrive(live: string, before: string, after: string): Leaf {
			const leaf = leafOver(live);
			const [first] = ids(leaf);
			leaf.field.setReview([{ id: 'r1', replace: [first], before, after }]);
			return leaf;
		}

		it('leaves what the reader wrote meanwhile unstruck, and keeps it when taken', () => {
			const leaf = arrive(
				'Truly, the quick brown fox.',
				'The quick brown fox.',
				'The quick red fox.'
			);
			expect(marks(leaf)).toEqual([['brown'], ['red']]);
			expect(leaf.reports.at(-1)?.outdated).toEqual([]);
			expect(accept(leaf)).toBe('Truly, the quick red fox.');
		});

		it('is put back by the leaf’s undo to the words that stood before it was taken', () => {
			const leaf = arrive(
				'The quick brown fox, mine.',
				'The quick brown fox.',
				'The quick red fox.'
			);
			accept(leaf);
			expect(leaf.field.undoReview()).toBe(true);
			expect(leaf.doc.documentCard.body.text).toBe('The quick brown fox, mine.');
		});

		it.each([
			[
				'rewrote words it rewrites',
				'The quick grey fox.',
				'The quick brown fox.',
				'The quick red fox.'
			],
			['wrote in a block it removes', 'The quick brown fox, mine.', 'The quick brown fox.', ''],
			[
				'typed inside words it rewrites',
				'The quick, very brown fox.',
				'The quick brown fox.',
				'The fox.'
			],
			[
				'read other than one block for each it names',
				'The quick brown fox.',
				'The quick\n\nbrown fox.',
				'The quick red fox.'
			]
		])('is outdated where the reader %s', (_why, live, before, after) => {
			expect(arrive(live, before, after).reports.at(-1)?.outdated).toEqual(['r1']);
		});
	});
});

describe('answering', () => {
	/** `r1` open over the first paragraph, and `r2` taken over the second. */
	function proposal(): Leaf {
		const leaf = leafOver('The quick brown fox.\n\nA second paragraph.');
		leaf.field.setReview([
			{ id: 'r1', ...over(leaf, 'brown'), after: 'The quick red fox.' },
			{ id: 'r2', ...over(leaf, 'second'), after: 'A later paragraph.' }
		]);
		leaf.field.answerReview('r2', 'accept');
		leaf.acts.length = 0;
		return leaf;
	}
	it('a dismissal answers and writes nothing, and the proposal is drawn no more', () => {
		const leaf = proposal();
		const before = leaf.doc.toMarkdown();
		expect(leaf.field.answerReview('r1', 'dismiss')).toBe(true);
		expect(leaf.acts).toEqual([['r1', 'dismiss']]);
		expect(leaf.el.querySelector('[data-qm-review]')).toBeNull();
		expect(leaf.doc.toMarkdown()).toBe(before);
	});

	it('an accept moves neither the caret nor the focus', () => {
		const leaf = proposal();
		const view = viewOf(leaf.field);
		expect(leaf.field.answerReview('r1', 'accept')).toBe(true);
		expect(view.hasFocus()).toBe(false);

		const held = proposal();
		caretIn(held, 'later');
		const at = viewOf(held.field);
		const before = at.state.selection.$head.parentOffset;
		held.field.answerReview('r1', 'accept');
		const { $head } = at.state.selection;
		expect($head.parent.textContent).toBe('A later paragraph.');
		expect($head.parentOffset).toBe(before);
	});

	it('takes the caret into an item by its id', () => {
		const leaf = proposal();
		const view = viewOf(leaf.field);
		expect(leaf.field.enterReview('r1')).toBe(true);
		expect(view.hasFocus()).toBe(true);
		expect(leaf.points.at(-1)).toBe('r1');
		expect(leaf.field.enterReview('r2')).toBe(false);
		expect(leaf.field.enterReview('nowhere')).toBe(false);
	});

	it('reports the item the caret arrives in, and holds off while the reader types in it', () => {
		const leaf = proposal();
		caretIn(leaf, 'quick');
		expect(leaf.points.at(-1)).toBe('r1');
		const view = viewOf(leaf.field);
		view.dispatch(view.state.tr.insertText('x'));
		expect(leaf.points.at(-1)).toBe(undefined);
		const said = leaf.points.length;
		view.dispatch(view.state.tr.insertText('y'));
		expect(leaf.points).toHaveLength(said);
		caretIn(leaf, 'later');
		caretIn(leaf, 'quick');
		expect(leaf.points.at(-1)).toBe('r1');
	});
});

describe('the nearest change', () => {
	const doc = (markdown: string): PMNode => viewOf(leafOver(markdown).field).state.doc;
	/** The span of the first `text` in `node`. */
	const spanOf = (node: PMNode, id: string, text: string, adds?: boolean): CaretSpan => {
		let from = -1;
		node.descendants((n, pos) => {
			if (from < 0 && n.isText && n.text!.includes(text)) from = pos + n.text!.indexOf(text);
		});
		return { id, from, to: from + text.length, adds };
	};
	const posOf = (node: PMNode, text: string): number => spanOf(node, '', text).from;

	it('is the fewest lines away, a hard break ending a line, and above on a tie', () => {
		const node = doc('One\\\nTwo\\\nThree\\\nFour\\\nFive');
		const spans = [spanOf(node, 'a', 'One'), spanOf(node, 'b', 'Four')];
		expect(nearestChange(node, spans, posOf(node, 'Three'))?.id).toBe('b');
		expect(nearestChange(node, spans, posOf(node, 'Two'))?.id).toBe('a');
		const tied = [spanOf(node, 'a', 'Two'), spanOf(node, 'b', 'Four')];
		expect(nearestChange(node, tied, posOf(node, 'Three'))?.id).toBe('a');
	});
});

describe('taking a proposal', () => {
	/** Propose `after` over the paragraphs from `from` to `to`, or beside the one holding `from`,
	 *  and take it. */
	function take(markdown: string, after: string, from: string, to?: string | true): Leaf {
		const leaf = leafOver(markdown);
		const at = to === true ? beside(leaf, from) : over(leaf, from, to ?? from);
		leaf.field.setReview([{ id: 'r1', ...at, after }]);
		const drawn = proposedText(leaf.el);
		answerFirst(leaf, 'accept');
		expect(leaf.acts).toEqual([['r1', 'accept']]);
		expect(shownText(leaf.el)).toBe(drawn);
		return leaf;
	}

	it.each([
		[
			'a rewrite',
			'The quick brown fox.',
			'The quick red fox leaps.',
			'quick',
			undefined,
			'The quick red fox leaps.'
		],
		[
			'formatting',
			'Submit the report.',
			'Submit the **signed** report.',
			'report',
			undefined,
			'Submit the **signed** report.'
		],
		[
			'two paragraphs',
			'First here.\n\nSecond here.\n\nThird stays.',
			'First rewritten.\n\nSecond rewritten.',
			'First',
			'Second',
			'First rewritten.\n\nSecond rewritten.\n\nThird stays.'
		],
		[
			'an added paragraph',
			'Opening line.\n\nClosing line.',
			'Opening line.\n\nA new middle.',
			'Opening',
			undefined,
			'Opening line.\n\nA new middle.\n\nClosing line.'
		],
		['a removal', 'Keep this.\n\nDrop this.', '', 'Drop', undefined, 'Keep this.'],
		[
			'an added item',
			'- first item\n- second item',
			'- second item\n- third item',
			'second',
			undefined,
			'- first item\n- second item\n- third item'
		],
		[
			'a removed item',
			'- first item\n- second item\n\nAfter.',
			'',
			'second',
			undefined,
			'- first item\n\nAfter.'
		],
		['a removed list', '- only item\n\nAfter.', '', 'only', undefined, 'After.'],
		['another kind of block', 'A plain line.', '# A heading', 'plain', undefined, '# A heading'],
		[
			'a paragraph made a list',
			'Before.\n\nOne, two.\n\nAfter.',
			'- One\n- Two',
			'One',
			undefined,
			'Before.\n\n- One\n- Two\n\nAfter.'
		]
	])('writes %s as it was drawn', (_name, markdown, after, from, to, written) => {
		const leaf = take(markdown, after, from, to);
		expect(core.exportMarkdown(leaf.doc.documentCard.body)).toBe(core.exportMarkdown(md(written)));
	});

	it('is drawn again by the undo that takes it back, and no more by the redo', () => {
		const leaf = take('The quick brown fox.', 'The quick red fox.', 'quick');
		const view = viewOf(leaf.field);
		undo(view.state, view.dispatch);
		expect(texts(leaf.el, 'del.qm-review-del')).toEqual(['brown']);
		expect(leaf.drawn.at(-1)).toEqual(['r1']);
		redo(view.state, view.dispatch);
		expect(leaf.doc.documentCard.body.text).toBe('The quick red fox.');
		expect(leaf.el.querySelector('[data-qm-review]')).toBeNull();
		expect(leaf.acts).toEqual([
			['r1', 'accept'],
			['r1', 'reopen'],
			['r1', 'accept']
		]);
	});

	it('comes back with the words typed into its step, under one undo', () => {
		const leaf = take('The quick brown fox.', 'The quick red fox.', 'quick');
		const view = viewOf(leaf.field);
		view.dispatch(view.state.tr.insertText('dish', 1 + 'The quick red'.length));
		expect(leaf.doc.documentCard.body.text).toBe('The quick reddish fox.');
		undo(view.state, view.dispatch);
		expect(leaf.doc.documentCard.body.text).toBe('The quick brown fox.');
		expect(texts(leaf.el, 'ins.qm-review-ins')).toEqual(['red']);
	});

	it('keeps the marks the reader’s paragraph holds outside the words it rewrites', () => {
		const leaf = leafOver('The quick brown fox.');
		const change: TextReview = {
			id: 'r2',

			...over(leaf, 'fox'),
			after: 'The quick brown cat.'
		};
		leaf.field.setReview([change]);
		leaf.field.answerReview('r2', 'accept');
		leaf.field.setReview([
			{ id: 'r1', ...over(leaf, 'quick'), after: 'The quick red cat.' },
			change
		]);
		answerFirst(leaf, 'accept');
		expect(leaf.doc.documentCard.body.text).toBe('The quick red cat.');
		expect(leaf.el.querySelector('[data-qm-review]')).toBeNull();
	});

	it('is opened again after a dismissal the host took off its list', () => {
		const leaf = leafOver('The quick brown fox.');
		const item = {
			id: 'r1',

			...over(leaf, 'quick'),
			after: 'The quick red fox.'
		} as const;
		leaf.field.setReview([item]);
		answerFirst(leaf, 'dismiss');
		leaf.field.setReview([]);
		leaf.field.reopenReview('r1');
		expect(leaf.acts).toEqual([
			['r1', 'dismiss'],
			['r1', 'reopen']
		]);
		leaf.field.setReview([item]);
		expect(leaf.el.querySelector('[data-qm-review]')).not.toBeNull();
	});
});
