// Input rules: the markdown-shorthand plugin the codec owns (`**`/`__`→strong,
// `*`/`_`→em, `~~`→strike, `` ` ``→code, `# `→heading, `- `/`1. `/`1) `→lists,
// `> `→blockquote, `---`→divider, a typed URL→link), and the fence and a pipe table's
// delimiter row, which fire on Enter rather than as typed.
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
	Selection,
	type Command,
	type EditorState,
	type Plugin,
	type Transaction
} from 'prosemirror-state';
import { rendersHref } from './urls.js';
import { mintIslandId } from './islands.js';
import { cellSchema } from './schema.js';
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
 * `(?:^|[^*])` guard consumes one non-delimiter prefix char into the match, so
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

/** A typed URL, closed by the space after it: a scheme `rendersHref` follows, or a bare
 *  `www.`, less the punctuation around it. */
const TYPED_URL = /(?:^|[\s(["'])((?:[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s.]\S*?)([.,;:!?)\]'"]*)\s$/i;

/** The link a typed URL takes, as a paste over a selection does (`link-paste.ts`): the
 *  URL's own text, with a bare `www.` read as `https://`. The space that closed it is
 *  typed after the link. Declined over a span already linked or set as code. */
function autolinkRule(link: MarkType, code: MarkType | undefined): InputRule {
	return new InputRule(
		TYPED_URL,
		(state: EditorState, match: RegExpMatchArray, start: number, end: number) => {
			const [whole, url, trail] = match as unknown as [string, string, string];
			const from = start + whole.length - 1 - trail.length - url.length;
			const to = from + url.length;
			const href = /^www\./i.test(url) ? `https://${url}` : url;
			if (!rendersHref(href) || state.doc.rangeHasMark(from, to, link)) return null;
			if (code && state.doc.rangeHasMark(from, to, code)) return null;
			return state.tr.addMark(from, to, link.create({ href })).insertText(whole.slice(-1), end);
		}
	);
}

/** A block shorthand: the regexp that fires it, and the command it runs in the match's
 *  place. Every one is `^`-anchored, so the command's own head-of-a-textblock guard is
 *  the same position the regexp already stands at. The caret it places is scrolled to
 *  here: `consuming` rebuilds the transaction, so a flag the command set is not on it. */
function blockRule(regexp: RegExp, command: (match: RegExpMatchArray) => Command): InputRule {
	return new InputRule(
		regexp,
		(state: EditorState, match: RegExpMatchArray, start: number, end: number) =>
			consuming(state, start, end, command(match))?.tr.scrollIntoView() ?? null
	);
}

/** The full markdown-shorthand rule set for a block schema. */
function markdownInputRules(schema: Schema): InputRule[] {
	const rules: InputRule[] = [];
	const m = schema.marks;

	// Inline marks. Capture between matching delimiters, none beside whitespace on its inner
	// side, which markdown reads as the character: `2 * 3 * 4` is a sum. Built only where the
	// schema has the mark: the inline schema omits them, and a `text` one declares none
	// at all. An underscore pair opens only past a word, so `snake_case_name` stays text.
	if (m.strong) rules.push(markInputRule(/\*\*(?!\s)([^*]*[^*\s])\*\*$/, m.strong, 2));
	if (m.strong) rules.push(markInputRule(/(?:^|[^\w])__(?!\s)([^_]*[^_\s])__$/, m.strong, 2));
	if (m.em) rules.push(markInputRule(/(?:^|[^*])\*(?!\s)([^*]*[^*\s])\*$/, m.em, 1));
	if (m.em) rules.push(markInputRule(/(?:^|[^\w])_(?!\s)([^_]*[^_\s])_$/, m.em, 1));
	if (m.strike) rules.push(markInputRule(/~~(?!\s)([^~]*[^~\s])~~$/, m.strike, 2));
	if (m.code) rules.push(markInputRule(/`([^`]+)`$/, m.code, 1));
	if (m.link) rules.push(autolinkRule(m.link, m.code));

	// Block shorthands. Each command answers for the schema it is run against, so a
	// schema without the node declines rather than being guarded here.
	rules.push(blockRule(/^(#{1,6})\s$/, (match) => toHeading(match[1].length)));
	rules.push(blockRule(/^---$/, insertDivider));
	// `- ` / `1. ` / `1) ` at the start of a block, here or nested inside an item; at the
	// start of an item's own first block the command retypes the item's list instead.
	rules.push(blockRule(/^\s*([-+*])\s$/, () => wrapInList(false)));
	rules.push(blockRule(/^(\d{1,9})[.)]\s$/, (match) => wrapInList(true, { start: +match[1] })));
	rules.push(blockRule(/^(?:[a-z]\.|\((?:\d+|[a-z])\))\s$/, takeNestedMarker));
	rules.push(blockRule(/^\s*>\s$/, wrapInQuote));
	return rules;
}

/** The input-rules plugin the field mounts by default (opt-out via createField). */
export function inputRulesPlugin(schema: Schema): Plugin {
	return inputRules({ rules: markdownInputRules(schema) });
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
		const rules = state.plugins.find((plugin) => plugin.spec.isInputRules);
		if (rules) tr.setMeta(rules, { transform: tr, from: $from.pos, to: $from.pos, text: '' });
		dispatch(tr);
	}
	return true;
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
 *  the fence and the pipe table. Mounted ahead of every other keymap: each declines on any
 *  other press. */
export function undoRuleKeymap(): Plugin {
	return keymap({ Backspace: undoInputRule, Enter: chainCommands(fenceOnEnter, tableOnEnter) });
}
