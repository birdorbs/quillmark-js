// Input rules: the markdown-shorthand plugin the codec owns (`**`/`__`→strong,
// `*`/`_`→em, `~~`→strike, `` ` ``→code, `# `→heading, `- `/`1. `/`1) `→lists,
// `> `→blockquote, `---`→divider, a typed URL→link, `$x$`→equation, `[@key]`→reference,
// `: `→caption), and the fence and a pipe table's delimiter row, which fire on Enter rather than
// as typed.
// Mark rules are hand-rolled (prosemirror-inputrules ships only node rules); every
// block rule is one regexp over a command in `blocks.ts`, which is the slash menu's
// implementation too. These produce transactions the codec already lowers: they add no
// new lowering surface.
//
// A rule declines only where what it would mint is unrepresentable, or is a shape
// another gesture owns — never on how a quill renders it. What a quill typesets is not
// knowable here (a quill this build has not seen is the open-sets case),
// and a construct that arrives through `importMarkdown` must stay
// authorable or a document opens carrying a shape the editor refuses to make. So one rule answers
// otherwise: `- ` / `1. ` at the head of an existing item retypes the item's list, where
// a wrap would nest and Tab owns the nesting. A marker the item already shows, and `a. `,
// `(1) `, `(a) ` in a nested item, are taken as typed and change nothing.
import { chainCommands } from 'prosemirror-commands';
import { InputRule, inputRules, undoInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import { Fragment, type MarkType, type Node as PMNode, type Schema } from 'prosemirror-model';
import {
	type Plugin,
	Selection,
	TextSelection,
	type Command,
	type EditorState,
	type Transaction
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { rendersHref } from './urls.js';
import { captionAbove } from './figure-chrome.js';
import { openAtom } from './inline-atoms.js';
import {
	ISLAND_SLOT,
	mathFromSource,
	mintIslandId,
	placeInline,
	refFromSource
} from './islands.js';
import { namesSomething, placeRef, refHost } from './refs.js';
import { cellSchema } from './schema.js';
import { typedHref } from './link-paste.js';
import { insertEquation } from './slash.js';
import {
	cellFromDoc,
	emptyCell,
	islandOf,
	normalizeTable,
	type GridCell,
	type TableAlign
} from './table.js';
import {
	consuming,
	insertDivider,
	takeNestedMarker,
	toCodeBlock,
	toHeading,
	wrapInList,
	wrapInQuote
} from './blocks.js';

/**
 * A mark input rule: when `regexp` (ending in the closing delimiter) matches
 * before the caret, wrap capture group 1 in `markType` and drop the delimiters.
 * `delimLen` is the delimiter length (opening == closing for every rule here).
 * `match[0]` anatomy is `prefix? open captured close`: the em rule's
 * `(?:^|[^\w*])` guard consumes one non-delimiter prefix char into the match, so
 * positions are derived from the known delimiter/capture lengths, never from
 * `indexOf` (which both deletes that prefix char and mis-anchors when it
 * happens to equal the captured text). `[start, end)` spans `match[0]` minus
 * the just-typed text (not yet inserted when the rule fires), so the trailing
 * delete covers only the closing-delimiter chars actually in the doc.
 */
function markInputRule(regexp: RegExp, markType: MarkType, delimLen: number): InputRule {
	return new InputRule(
		regexp,
		(
			state: EditorState,
			match: RegExpMatchArray,
			start: number,
			end: number
		): Transaction | null => {
			const captured = match[1];
			if (captured == null) return null;
			const tr = state.tr;
			const prefixLen = match[0].length - (captured.length + 2 * delimLen);
			const openStart = start + prefixLen;
			const contentStart = openStart + delimLen;
			const contentEnd = contentStart + captured.length;
			// Delete trailing delimiter, then leading, then mark the surviving content.
			if (end > contentEnd) tr.delete(contentEnd, end);
			tr.delete(openStart, contentStart);
			tr.addMark(openStart, openStart + captured.length, markType.create());
			tr.removeStoredMark(markType); // don't let the mark bleed into the next char
			return tr;
		}
	);
}

/** A typed URL, closed by the space or the Enter after it: a scheme `rendersHref` follows, or a bare
 *  `www.`, less the punctuation around it. */
const TYPED_URL = /(?:^|[\s(["'])((?:[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s.]\S*?)([.,;:!?)\]'"]*)\s$/i;

/** The link a typed URL takes, as a paste over a selection does (`link-paste.ts`): the
 *  URL's own text, with a bare `www.` read as `https://`. The space that closed it is
 *  typed after the link. */
function autolinkRule(): InputRule {
	return new InputRule(
		TYPED_URL,
		(state: EditorState, match: RegExpMatchArray, start: number, end: number) =>
			autolink(state, match, start)?.insertText(match[0].slice(-1), end) ?? null
	);
}

/** The link over the URL `match` found from `start` on. Declined over a span already linked or set
 *  as code. */
function autolink(state: EditorState, match: RegExpMatchArray, start: number): Transaction | null {
	const [whole, url, trail] = match as unknown as [string, string, string];
	const { link, code } = state.schema.marks;
	const from = start + whole.length - 1 - trail.length - url.length;
	const to = from + url.length;
	const href = typedHref(url);
	if (!rendersHref(href) || state.doc.rangeHasMark(from, to, link!)) return null;
	if (code && state.doc.rangeHasMark(from, to, code)) return null;
	return state.tr.addMark(from, to, link!.create({ href }));
}

/** The URL the line ends on at the caret, linked as the Enter after it arrives. The Enter goes on
 *  to split the line. */
const autolinkOnEnter: Command = (state, _dispatch, view) => {
	const { $from, empty } = state.selection;
	if (!empty || !view || !state.schema.marks.link || $from.parent.type.spec.code) return false;
	const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '\uFFFC');
	const match = TYPED_URL.exec(`${text}\n`);
	const tr = match && autolink(state, match, $from.start() + match.index);
	if (tr) view.dispatch(tr);
	return false;
};

/** The meta on a transaction a block shorthand made. */
const SHORTHAND = 'qmShorthand';

/** A block shorthand: the regexp that fires it, and the command it runs in the match's
 *  place. Every one is `^`-anchored, so the command's own head-of-a-textblock guard is
 *  the same position the regexp already stands at. The caret it places is scrolled to
 *  here: `consuming` rebuilds the transaction, so a flag the command set is not on it. */
function blockRule(regexp: RegExp, command: (match: RegExpMatchArray) => Command): InputRule {
	return new InputRule(
		regexp,
		(state: EditorState, match: RegExpMatchArray, start: number, end: number) =>
			consuming(state, start, end, command(match))?.tr.scrollIntoView().setMeta(SHORTHAND, true) ??
			null
	);
}

/** What reads as words rather than TeX, its commands taken out. */
const WORDS = /[a-z]{3}|\s[a-z]{2}/i;

/**
 * Whether the text between two dollars is a sentence's, two sums of money or a shell's variables
 * around it: it holds words, and either opens on a digit or stands against a letter outside the
 * dollars. The engine reads every such pair as an equation.
 */
export function isSum(tex: string, before = '', after = ''): boolean {
	const bare = tex.replace(/\\[a-z]+\*?(?:\{[^{}]*\})?/gi, '');
	const word = /[\p{L}\p{N}]/u;
	return WORDS.test(bare) && (/^\d/.test(tex) || word.test(before) || word.test(after));
}

/** `$x$`, the second dollar just typed. TeX opening on a digit waits for what follows, as the
 *  engine reads `$20-$30` as two sums. */
const INLINE_MATH = /(^|[^$\\])(\$(?!\s)((?:\\[^\uFFFC]|[^$\\\uFFFC])+)(?<!\s)\$)$/;
const DIGIT_MATH = /(^|[^$\\])(\$(\d(?:\\[^\uFFFC]|[^$\\\uFFFC])*)(?<!\s)\$)([^\d$])$/;
/** `\$x$`, whose backslash says the dollars are dollars, as markdown reads one. */
const ESCAPED_MATH = /(?:^|[^\\])\\(\$(?!\s)(?:\\[^\uFFFC]|[^$\\\uFFFC])+(?<!\s)\$)$/;
const DISPLAY_MATH = /(?:^|[^$\\])(\$\$([^$\uFFFC]*[^\s$\uFFFC][^$\uFFFC]*)\$\$)$/;

/** The dollar shorthands, over a schema holding an equation. */
function mathRules(schema: Schema): InputRule[] {
	const place = (state: EditorState, from: number, to: number, source: string) => {
		// An open backtick before it is code being typed, whose dollars are its own.
		const $from = state.doc.resolve(from);
		const before = $from.parent.textBetween(0, $from.parentOffset, undefined, ISLAND_SLOT);
		if (before.split('`').length % 2 === 0) return null;
		// The engine reads a bare percent sign as a comment, and the rest of the TeX goes with it.
		const props = mathFromSource(source.replace(/\\.|%/g, (at) => (at === '%' ? '\\%' : at)));
		if (!props) return null;
		const tr = placeInline(state.tr, from, to, 'math', props);
		return tr.setSelection(TextSelection.create(tr.doc, from + 1));
	};
	const rules = [
		new InputRule(
			INLINE_MATH,
			(state, [, lead, source, tex], start, end) =>
				/^\d/.test(tex!) || isSum(tex!, lead)
					? null
					: place(state, start + lead!.length, end, source!),
			{ inCodeMark: false }
		),
		new InputRule(
			DIGIT_MATH,
			(state, [, lead, source, tex, next], start, end) => {
				if (isSum(tex!, lead, next)) return null;
				const from = start + lead!.length;
				return place(state, from, end, source!)?.insertText(next!, from + 1) ?? null;
			},
			{ inCodeMark: false }
		),
		new InputRule(
			ESCAPED_MATH,
			(state, [, source], _start, end) => {
				const from = end + 1 - source!.length;
				return state.tr.insertText('$', end).delete(from - 1, from);
			},
			{ inCodeMark: false }
		)
	];
	// A line's equation is never a display one.
	if (schema.nodes.island_block)
		rules.push(
			new InputRule(
				DISPLAY_MATH,
				(state, match, _start, end) => {
					const [, source] = match;
					if (state.selection.$from.parent.type !== schema.nodes.paragraph) return null;
					return place(state, end + 1 - source!.length, end, source!);
				},
				{ inCodeMark: false }
			)
		);
	return rules;
}

/** A reference spelled out, its last character just typed: `[see @key, p. 7]` or `@{key}`. */
const SPELLED_REF = /(?:\[[^[\]\uFFFC]*@[^[\]\uFFFC]*\]|@\{[^{}\s\uFFFC]+\})$/;

/** `@key` and the punctuation after it, closed by a space, outside a bracket still open: one there is
 *  part of a reference being spelled out. */
const TYPED_KEY =
	/(?:^|(?<!\[[^\]]*)[\s(\-\u2010-\u2015"'\u2018\u201C\uFFFC])(@([^\s@[\]{}\uFFFC]+?))([.,;:!?)\]'"\u2019\u201D]*)\s$/;

/** The reference shorthands, in a leaf that writes references (`refs.ts` §`refHost`). A spelled one
 *  is a reference where the quill has a bibliography, so a memo's `[TODO @bob]` stays text; without
 *  one it is where each key names something, as a bare key is. */
function refRules(): InputRule[] {
	return [
		new InputRule(
			SPELLED_REF,
			(state, [source], start, end) => {
				const host = refHost(state);
				const props = host && refFromSource(source!);
				const reads =
					props &&
					(host.scope().bibliography ||
						props.items.every(({ key }) => namesSomething(host, state, key)));
				return reads ? placeRef(state.tr, start, end, props) : null;
			},
			{ inCodeMark: false }
		),
		new InputRule(
			TYPED_KEY,
			(state, [whole, run, key, trail], _start, end) => {
				const host = refHost(state);
				if (!host || !namesSomething(host, state, key!)) return null;
				const from = end - trail!.length - run!.length;
				const tr = placeRef(state.tr, from, from + run!.length, { items: [{ key }] });
				return tr
					.setSelection(TextSelection.create(tr.doc, from + 1 + trail!.length))
					.insertText(whole!.slice(-1));
			},
			{ inCodeMark: false }
		)
	];
}

/** The full markdown-shorthand rule set for a block schema. */
function markdownInputRules(schema: Schema): InputRule[] {
	const rules: InputRule[] = [];
	const m = schema.marks;

	// Inline marks. Capture between matching delimiters, none beside whitespace on its inner
	// side, which markdown reads as the character: `2 * 3 * 4` is a sum. Built only where the
	// schema has the mark: the inline schema omits them, and a `text` one declares none
	// at all. An underscore pair, or a single asterisk's, opens only past a word, so
	// `snake_case_name` and `10*20*30` stay text.
	if (m.strong) rules.push(markInputRule(/\*\*(?!\s)([^*]*[^*\s])\*\*$/, m.strong, 2));
	if (m.strong) rules.push(markInputRule(/(?:^|[^\w])__(?!\s)([^_]*[^_\s])__$/, m.strong, 2));
	if (m.em) rules.push(markInputRule(/(?:^|[^\w*])\*(?!\s)([^*]*[^*\s])\*$/, m.em, 1));
	if (m.em) rules.push(markInputRule(/(?:^|[^\w])_(?!\s)([^_]*[^_\s])_$/, m.em, 1));
	if (m.strike) rules.push(markInputRule(/~~(?!\s)([^~]*[^~\s])~~$/, m.strike, 2));
	if (m.code) rules.push(markInputRule(/`([^`]+)`$/, m.code, 1));
	if (m.link) rules.push(autolinkRule());

	if (schema.nodes.island_inline) rules.push(...mathRules(schema), ...refRules());

	// Block shorthands. Each command answers for the schema it is run against, so a
	// schema without the node declines rather than being guarded here.
	// `# ` alone waits for Enter (`hash.ts`).
	rules.push(blockRule(/^(#{2,6})\s$/, (match) => toHeading(match[1].length)));
	rules.push(blockRule(/^---$/, insertDivider));
	// `- ` / `1. ` / `1) ` at the start of a block, here or nested inside an item; at the
	// start of an item's own first block the command retypes the item's list instead.
	rules.push(blockRule(/^\s*([-+*])\s$/, () => wrapInList(false)));
	rules.push(blockRule(/^(\d{1,9})[.)]\s$/, (match) => wrapInList(true, { start: +match[1] })));
	rules.push(blockRule(/^(?:[a-z]\.|\((?:\d+|[a-z])\))\s$/, takeNestedMarker));
	rules.push(blockRule(/^\s*>\s$/, wrapInQuote));
	rules.push(blockRule(/^: $/, () => captionAbove));
	return rules;
}

/**
 * The input-rules plugin the field mounts by default (opt-out via createField). The key that closes
 * a block shorthand is written ahead of the rule it fires, as an edit of its own, so an undo takes
 * the list back and leaves `- ` as typed.
 */
export function inputRulesPlugin(schema: Schema): Plugin {
	const plugin = inputRules({ rules: markdownInputRules(schema) });
	const fire = plugin.props.handleTextInput!;
	plugin.props.handleTextInput = function (view, from, to, text, deflt) {
		let tr: Transaction | undefined;
		const asked = {
			composing: view.composing,
			state: view.state,
			dispatch: (t: Transaction) => (tr = t)
		};
		if (!fire.call(this, asked as unknown as EditorView, from, to, text, deflt) || !tr)
			return false;
		if (!tr.getMeta(SHORTHAND)) {
			view.dispatch(tr);
			return true;
		}
		view.dispatch(view.state.tr.insertText(text, from, to));
		const at = view.state.selection.from;
		fire.call(this, view, at, at, '', deflt);
		return true;
	};
	return plugin;
}

const rulesOf = (state: EditorState): Plugin | undefined =>
	state.plugins.find((plugin) => plugin.spec.isInputRules);

/** Hold the rule that just fired past `tr`, an edit of the leaf's own that moves nothing, so the
 *  Backspace after it still takes the rule back. */
export function holdRule(state: EditorState, tr: Transaction): Transaction {
	const rules = rulesOf(state);
	const fired = rules?.getState(state);
	return fired ? tr.setMeta(rules!, fired) : tr;
}

/** A fence's opening line: three backticks, then the language, if one is typed. */
const FENCE = /^```([^\s`]*)$/;

/**
 * Enter at the end of a paragraph that is a fence's opening line → a code block carrying
 * the language typed after the backticks. The one shorthand Enter fires rather than its
 * last character: on the third backtick the language is not typed yet. It records itself
 * as the input-rules plugin's last rule, so the Backspace after takes it back like any
 * other shorthand.
 */
const fenceOnEnter: Command = (state, dispatch) => {
	const { $from, empty } = state.selection;
	const line = $from.parent;
	if (!empty || line.type !== state.schema.nodes.paragraph) return false;
	if ($from.parentOffset !== line.content.size || line.childCount !== 1 || !line.firstChild!.isText)
		return false;
	const match = FENCE.exec(line.textContent);
	if (!match) return false;
	const done = consuming(state, $from.start(), $from.pos, toCodeBlock({ lang: match[1] || null }));
	if (!done) return false;
	if (dispatch) {
		const tr = done.tr.scrollIntoView();
		const rules = rulesOf(state);
		if (rules) tr.setMeta(rules, { transform: tr, from: $from.pos, to: $from.pos, text: '' });
		dispatch(tr);
	}
	return true;
};

/** `$$` alone on its line: a display equation in its place, its panel open. */
const emptyEquation: Command = (state, dispatch, view) => {
	const { $from, empty } = state.selection;
	if (!empty || !view || $from.parent.type !== state.schema.nodes.paragraph) return false;
	if ($from.parent.textContent !== '$$' || $from.parentOffset !== 2) return false;
	const done = consuming(state, $from.start(), $from.pos, insertEquation);
	if (!done) return false;
	if (dispatch) {
		dispatch(done.tr.scrollIntoView());
		openAtom(view, done.tr.selection.from - 1);
	}
	return true;
};

/** An equation opening on a digit, still waiting for what follows it (`DIGIT_MATH`), as the Enter
 *  that ends its line arrives. The Enter goes on to split the line. */
const waitingEquation: Command = (state, _dispatch, view) => {
	const { $from, empty } = state.selection;
	if (!empty || !view || !state.schema.nodes.island_inline || !$from.parent.isTextblock)
		return false;
	if ($from.parent.type.spec.code) return false;
	const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '\uFFFC');
	const match = DIGIT_MATH.exec(`${text}\n`);
	const props = match && !isSum(match[3]!, match[1]) && mathFromSource(match[2]!);
	if (props)
		view.dispatch(placeInline(state.tr, $from.pos - match[2]!.length, $from.pos, 'math', props));
	return false;
};

/** A pipe table's delimiter row: a run of dashes per column, a colon either side of one
 *  its alignment, the pipes between them, and one at either end or neither. */
const DELIMITER = /^ {0,3}\|?(?:[ \t]*:?-+:?[ \t]*\|)*[ \t]*:?-+:?[ \t]*\|?[ \t]*$/;

/**
 * A pipe row's cells, as `[start, end)` offsets into `text` with the whitespace around each
 * dropped, or `null` where the row holds no pipe. A pipe after a backslash is the cell's text,
 * and a pipe with nothing but whitespace beyond it on its side is the row's edge.
 */
function pipeCells(text: string): [number, number][] | null {
	const cuts: number[] = [];
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '\\') i++;
		else if (text[i] === '|') cuts.push(i);
	}
	if (!cuts.length) return null;
	const bounds = [-1, ...cuts, text.length];
	const cells = bounds.slice(1).map((end, k): [number, number] => [bounds[k]! + 1, end]);
	if (!text.slice(0, cuts[0]).trim()) cells.shift();
	if (!text.slice(cuts.at(-1)! + 1).trim()) cells.pop();
	if (!cells.length) return null;
	return cells.map(([start, end]) => {
		while (start < end && /[ \t]/.test(text[start]!)) start++;
		while (end > start && /[ \t]/.test(text[end - 1]!)) end--;
		return [start, end];
	});
}

/** A delimiter cell's alignment: a colon at its left, its right, or both. */
function alignOf(cell: string): TableAlign {
	const left = cell.startsWith(':');
	const right = cell.endsWith(':');
	return left && right ? 'center' : left ? 'left' : right ? 'right' : 'none';
}

/** The header cell `[start, end)` of `line` spells: its text and marks, a `\|` its pipe. */
function headerCell(line: PMNode, [start, end]: [number, number]): GridCell {
	const text = line.textContent;
	let content = Fragment.empty;
	let from = start;
	for (let i = start; i < end; i++) {
		if (text[i] !== '\\') continue;
		if (text[i + 1] === '|') {
			content = content.append(line.content.cut(from, i));
			from = i + 1;
		}
		i++;
	}
	content = content.append(line.content.cut(from, end));
	const doc = cellSchema.nodeFromJSON({
		type: 'doc',
		content: [{ type: 'paragraph', content: content.toJSON() ?? [] }]
	});
	return cellFromDoc(doc, emptyCell());
}

/**
 * Enter at the end of a pipe table's delimiter row, under a pipe row of as many cells → a table
 * island in place of the two lines: the row above its header, the delimiter its alignments, and
 * one empty body row taking the caret, which is where the Enter was going. What a paste of the
 * same lines reads (`markdown-paste.ts`), which a writer typing one expects too. Declines in a
 * leaf holding no block island, and over a header line holding anything but text.
 */
const tableOnEnter: Command = (state, dispatch, view) => {
	const { $from, empty } = state.selection;
	const line = $from.parent;
	const { paragraph, island_block } = state.schema.nodes;
	if (!empty || !island_block || line.type !== paragraph) return false;
	if ($from.parentOffset !== line.content.size || !DELIMITER.test(line.textContent)) return false;
	const delimiter = pipeCells(line.textContent);
	const depth = $from.depth;
	const index = $from.index(depth - 1);
	const parent = $from.node(depth - 1);
	const above = index > 0 ? parent.child(index - 1) : undefined;
	if (!delimiter || !above || above.type !== paragraph) return false;
	const textOnly = Array.from({ length: above.childCount }, (_, i) => above.child(i)).every(
		(node) => node.isText
	);
	const head = textOnly ? pipeCells(above.textContent) : null;
	if (!head || head.length !== delimiter.length) return false;
	if (!parent.canReplaceWith(index - 1, index + 1, island_block)) return false;
	let header: GridCell[];
	try {
		header = head.map((cell) => headerCell(above, cell));
	} catch {
		// A mark the cell schema does not hold.
		return false;
	}
	if (!dispatch) return true;
	const aligns = delimiter.map(([start, end]) => alignOf(line.textContent.slice(start, end)));
	const table = normalizeTable({ header, rows: [header.map(() => emptyCell())], aligns });
	const island = island_block.create({
		id: mintIslandId(state.doc),
		islandType: 'table',
		...islandOf(table)
	});
	const from = $from.before(depth) - above.nodeSize;
	const tr = state.tr.replaceWith(from, $from.after(depth), island);
	// The paragraph after it is the table's exit, as after one the slash menu inserts.
	const end = from + island.nodeSize;
	if (!Selection.findFrom(tr.doc.resolve(end), 1, true))
		tr.insert(end, state.schema.nodes.paragraph.create());
	tr.setSelection(Selection.near(tr.doc.resolve(end), 1));
	dispatch(tr.scrollIntoView());
	// The cells are views of their own, mounted during the dispatch: the body row's first is the
	// one after the header's.
	const cells = (view?.nodeDOM(from) as HTMLElement | null)?.querySelectorAll<HTMLElement>(
		'.qm-table-cell-host .ProseMirror'
	);
	cells?.[head.length]?.focus();
	return true;
};

/** Backspace on the press right after a rule fired takes the rule back and leaves the
 *  text it consumed, the way a writer who meant the literal `# ` says so; and Enter fires
 *  the fence, the pipe table and the empty equation, which a space fires too. Mounted ahead of
 *  every other keymap: each declines on any other press. */
export function undoRuleKeymap(): Plugin {
	return keymap({
		Backspace: undoInputRule,
		Enter: chainCommands(
			fenceOnEnter,
			tableOnEnter,
			emptyEquation,
			waitingEquation,
			autolinkOnEnter
		),
		Space: emptyEquation
	});
}
