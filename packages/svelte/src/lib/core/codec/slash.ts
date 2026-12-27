// The slash menu: the insert vocabulary's keyboard door. A `/` at a word boundary opens a filtered
// list of commands (`trigger.ts`); a pick consumes exactly the trigger run and runs one.
//
// A command is one lowercase kebab-case token, the same in every locale; the menu draws each row by
// its name, which is wording (§`SlashStrings`), and the query matches either. The hint is the door's
// one mark on screen: on the empty line a focused caret holds, it names the key (§`slashHint`).
//
// A block command is also a markdown shorthand, sharing one implementation (`blocks.ts`). The rest
// insert a thing with controls of its own, which the pick opens (§`Then`).
import {
	TextSelection,
	PluginKey,
	Selection,
	type Command,
	type EditorState,
	type Plugin,
	type Transaction
} from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import type { Content } from '@quillmark/wasm';
import {
	consuming,
	pickList,
	pickSubList,
	placeBlock,
	toCodeBlock,
	toHeading,
	wrapInQuote
} from './blocks.js';
import { choosesPictures, choosePicture } from './images.js';
import { openAtom } from './inline-atoms.js';
import { ISLAND_SLOT, mintIslandId } from './islands.js';
import { kindsNamed, type KindHost } from './kinds.js';
import { refHost, refsKey, refTargets } from './refs.js';
import { inCaption } from './schema.js';
import { islandOf, newTable } from './table.js';
import {
	ending,
	highlight,
	opening,
	triggerPlugin,
	type MenuState,
	type Trigger,
	type TriggerRun
} from './trigger.js';

/** The menu as the chrome sees it, each offer a command's token. */
export type SlashState = MenuState<string>;

/**
 * The menu's wording: its accessible name, the empty line's hint, and each row's name, which is
 * also what a writer types for it.
 */
export interface SlashStrings {
	slashLabel: string;
	/** Drawn on the empty line a focused caret holds, naming the key that opens the menu. */
	slashHint: string;
	/** A command's row name, by its token: `numbered-list` → `Numbered list`. */
	slashName: (command: string) => string;
	/** What the menu announces as its highlight moves, the caret never leaving the text:
	 *  the row's name and its 1-based place, `Table, 6 of 6`. */
	slashPosition: (name: string, index: number, count: number) => string;
}

const SLASH_NAMES: Record<string, string> = {
	heading: 'Heading',
	subheading: 'Subheading',
	list: 'Bulleted list',
	'numbered-list': 'Numbered list',
	subparagraph: 'Subparagraph',
	quote: 'Quote',
	code: 'Code block',
	table: 'Table',
	image: 'Image',
	equation: 'Equation',
	'inline-equation': 'Inline equation',
	footnote: 'Footnote',
	reference: 'Reference'
};

/** The package's English, beside the surface that draws it; the visual `strings` set extends it. */
export const DEFAULT_SLASH_STRINGS: SlashStrings = {
	slashLabel: 'Insert',
	slashHint: 'Type / to insert',
	slashName: (command) =>
		SLASH_NAMES[command] ?? command.charAt(0).toUpperCase() + command.slice(1).replace(/-/g, ' '),
	slashPosition: (name, index, count) => `${name}, ${index} of ${count}`
};

/**
 * The vocabulary a caret can run, in menu order, each name asked whether it would fire here: a row
 * that declines when picked is worse than an absent one, and asking the command keeps the menu from
 * drifting off what a pick does. So the offers narrow as the caret moves (the lists and the island
 * alone mid-paragraph; at an item's head only the list of the other kind).
 *
 * `state` is the state a pick leaves behind, the run already consumed (`blocks.ts`).
 */
export function slashItems(state: EditorState): string[] {
	return Object.keys(SLASH_COMMANDS).filter((name) => SLASH_COMMANDS[name](state, undefined));
}

/** What else a writer types for a command, beside its token and its name. */
const ALSO: Record<string, readonly string[]> = {
	image: ['figure', 'picture'],
	equation: ['math'],
	'inline-equation': ['math'],
	reference: ['citation', 'cite', 'cross-reference']
};

/**
 * The query filter: a case-insensitive prefix of the token, of any word of it or of the row's name,
 * or of another word for it, so `/list` offers both lists. A prefix and not a substring (`note` is
 * inside `footnote` and completes nothing). An empty query offers everything in the vocabulary's
 * order.
 */
export function filterItems(
	items: string[],
	query: string,
	nameOf: SlashStrings['slashName'] = DEFAULT_SLASH_STRINGS.slashName
): string[] {
	const q = query.trim().toLowerCase();
	if (!q) return items;
	return items.filter((item) =>
		[
			item,
			...item.split('-'),
			...nameOf(item).toLowerCase().split(/\s+/),
			...(ALSO[item] ?? [])
		].some((word) => word.startsWith(q))
	);
}

/**
 * Whether a `/` just typed at `pos` opens a menu: only at a word boundary, so `and/or` and a URL
 * stay literal, and never in a code block or a caption.
 */
function opensAt(state: EditorState, pos: number): boolean {
	const $pos = state.doc.resolve(pos);
	if (!$pos.parent.isTextblock || $pos.parent.type.spec.code || inCaption($pos)) return false;
	if ($pos.parentOffset === 0) return true;
	return /\s/.test(state.doc.textBetween(pos - 1, pos, ISLAND_SLOT, ISLAND_SLOT));
}

const slash: Trigger<string> = {
	key: new PluginKey<TriggerRun | null>('quill-slash'),
	char: '/',
	opensAt,
	// Asked of the state a pick leaves, the run consumed.
	offers(state, run) {
		const consumed = state.apply(state.tr.delete(run.from, state.selection.head));
		const { nameOf } = slash.key.get(state)!.spec as { nameOf?: SlashStrings['slashName'] };
		return [...cardItems(state, run), ...filterItems(slashItems(consumed), run.query, nameOf)];
	},
	pick: (view, _run, item) => runSlashItem(view, item)
};

/** Opens the token of a row that starts a card, its kind's id after it. */
export const CARD_ITEM = 'card:';

const cardHost = (state: EditorState): KindHost | undefined =>
	slash.key.get(state)?.spec.cards as KindHost | undefined;

/** `state` with the run out, and at a line's end the space before it. */
function withoutRun(state: EditorState, run: TriggerRun): Transaction {
	const { $head } = state.selection;
	const before = state.doc.textBetween($head.start(), run.from, ISLAND_SLOT, ISLAND_SLOT);
	const ends = $head.parentOffset === $head.parent.content.size;
	const spaces = ends ? before.length - before.trimEnd().length : 0;
	return state.tr.delete(run.from - spaces, $head.pos);
}

/** The step to a card's start, `undefined` where none would: the run out and the caret at the head of
 *  the line the card starts from. A heading, and what follows a `/` at a line's head, is that line and becomes
 *  the card's title; past a paragraph's end it is a new one. A heading a reference names keeps its
 *  label by staying. */
function cardLine(state: EditorState, run: TriggerRun): Transaction | undefined {
	const { $head } = state.selection;
	const line = $head.parent;
	if ($head.depth !== 1) return undefined;
	const { heading: headingType, paragraph } = state.schema.nodes;
	if (line.type !== headingType && line.type !== paragraph) return undefined;
	const heading = line.type === headingType && !line.attrs.label;
	const atHead = run.from === $head.start() && line.type === paragraph;
	const ends = $head.parentOffset === line.content.size;
	if (!heading && !atHead && !ends) return undefined;
	const tr = withoutRun(state, run);
	const start = $head.start();
	if (heading) tr.setNodeMarkup(start - 1, paragraph!);
	if (heading || atHead) return tr.setSelection(TextSelection.create(tr.doc, start));
	const after = tr.doc.resolve(start).after();
	tr.insert(after, paragraph!.create());
	return tr.setSelection(TextSelection.create(tr.doc, after + 1));
}

function cardItems(state: EditorState, run: TriggerRun): string[] {
	const host = cardHost(state);
	if (!host || !cardLine(state, run)) return [];
	return kindsNamed(host.kinds(), run.query).map(({ id }) => CARD_ITEM + id);
}

/** The slash menu, and the empty line's hint of it. */
export function slashPlugin(
	onState: (state: SlashState | undefined) => void,
	strings: () => SlashStrings = () => DEFAULT_SLASH_STRINGS,
	cards?: KindHost
): Plugin {
	const plugin = triggerPlugin(slash, onState, (state) => slashHint(state, strings().slashHint));
	plugin.spec.cards = cards;
	plugin.spec.nameOf = (command: string) => strings().slashName(command);
	return plugin;
}

/**
 * The hint on the empty line the caret holds, wherever a `/` there would open a menu with something
 * in it: a node decoration whose attribute `prose.css` draws, so the text stays out of the
 * document. It shows only while the leaf has focus, and yields to the empty leaf's ghost where both
 * stand (`field.ts` §`ghostPlugin`).
 */
function slashHint(state: EditorState, text: string): DecorationSet | null {
	const { $from, empty } = state.selection;
	const line = $from.parent;
	if (!text || !empty || !line.isTextblock || line.content.size || line.type.spec.code) return null;
	if (inCaption($from)) return null;
	if (!slashItems(state).length) return null;
	const at = $from.before();
	return DecorationSet.create(state.doc, [
		Decoration.node(at, at + line.nodeSize, { class: 'qm-slash-hint', 'data-slash-hint': text })
	]);
}

/** Move the keyboard cursor onto `name`: a pointer entering an item. */
export function focusSlashItem(view: EditorView, name: string): void {
	highlight(slash, view, (item) => item === name);
}

/** What a pick does once its edit has landed: a table's first cell takes the caret, an equation's
 *  or a footnote's panel the focus, the `@` menu opens, or the file picker does. */
type Then = { cell: number } | { atom: number } | { refer: true } | { picture: true };

const thenKey = new PluginKey('quill-slash-then');
const then = (tr: Transaction, next: Then): Transaction => tr.setMeta(thenKey, next);

/**
 * Run a command: one transaction that deletes the trigger run and applies the command's edit
 * (`blocks.ts` §`consuming`). A command that declines consumes nothing. The menu only offers what
 * would run; `slashPick` is a public seam and can pick any.
 */
export function runSlashItem(view: EditorView, name: string): void {
	const run = slash.key.getState(view.state);
	if (run && name.startsWith(CARD_ITEM)) return startCard(view, run, name);
	const command = SLASH_COMMANDS[name];
	if (!run || !command) return;
	const done = consuming(view.state, run.from, view.state.selection.head, command);
	if (!done) return;
	const next = done.produced.getMeta(thenKey) as Then | undefined;
	if (next && 'refer' in next) opening(refsKey, done.tr);
	view.dispatch(ending(slash, done.tr).scrollIntoView());
	view.focus();
	if (!next) return;
	if ('cell' in next) focusFreshTable(view, next.cell);
	else if ('atom' in next) openAtom(view, next.atom);
	else if ('picture' in next) choosePicture(view);
}

function startCard(view: EditorView, run: TriggerRun, item: string): void {
	const { state } = view;
	const host = cardHost(state);
	const kind = host?.kinds().find(({ id }) => CARD_ITEM + id === item);
	const line = cardLine(state, run);
	if (!host || !kind || !line) return;
	const was = state.apply(withoutRun(state, run));
	view.dispatch(ending(slash, state.tr));
	host.start(state.apply(line), kind, was);
}

/**
 * Land the caret in the first cell of the table a pick just inserted. The NodeView mounted during
 * the dispatch, and its cells are views of their own, so the handoff is a focus via `nodeDOM`
 * rather than a selection. `pos` is the insert's own report, not the caret's neighbour, which
 * inside a list item is the next item's text.
 */
function focusFreshTable(view: EditorView, pos: number): void {
	const dom = view.nodeDOM(pos) as HTMLElement | null;
	dom?.querySelector<HTMLElement>('.qm-table-cell-host .ProseMirror')?.focus();
}

/** An empty table, its paragraph after it (`blocks.ts` §`placeBlock`). */
const insertTable: Command = (state, dispatch) => {
	const { $from } = state.selection;
	if (!$from.parent.isTextblock) return false;
	const tr = state.tr;
	const table = state.schema.nodes.island_block!.create({
		id: mintIslandId(state.doc),
		islandType: 'table',
		...islandOf(newTable())
	});
	const at = placeBlock(tr, $from, table);
	// After the node, not on it: a node selection on a fresh block reads as about to be replaced.
	tr.setSelection(Selection.near(tr.doc.resolve(at + table.nodeSize), 1));
	dispatch?.(then(tr, { cell: at }));
	return true;
};

/** A display equation with no TeX yet, in a paragraph of its own. */
export const insertEquation: Command = (state, dispatch) => {
	const { $from } = state.selection;
	const { island_inline, paragraph, island_block } = state.schema.nodes;
	if (!island_block || !$from.parent.isTextblock || inCaption($from)) return false;
	const tr = state.tr;
	const equation = island_inline!.create({
		id: mintIslandId(state.doc),
		islandType: 'math',
		props: { tex: '', display: true }
	});
	const at = placeBlock(tr, $from, paragraph!.create(null, equation), false) + 1;
	tr.setSelection(TextSelection.create(tr.doc, at + 1));
	dispatch?.(then(tr, { atom: at }));
	return true;
};

/** An equation with no TeX yet, in the line at the caret. */
const insertInlineEquation: Command = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return false;
	const equation = state.schema.nodes.island_inline!.create({
		id: mintIslandId(state.doc),
		islandType: 'math',
		props: { tex: '' }
	});
	const at = $from.pos;
	const tr = state.tr.insert(at, equation);
	tr.setSelection(TextSelection.create(tr.doc, at + 1));
	dispatch?.(then(tr, { atom: at }));
	return true;
};

/** A footnote with no note yet, at the caret. The space a trigger needs before it goes: a mark
 *  stands against the word it notes. */
const insertFootnote: Command = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return false;
	const note: Content = { text: '', blocks: [{ id: 'b0', kind: 'para' }] };
	const footnote = state.schema.nodes.island_inline!.create({
		id: mintIslandId(state.doc),
		islandType: 'footnote',
		props: {},
		slots: { note }
	});
	const before = $from.nodeBefore;
	const spaced = before?.isText && / $/.test(before.text!) && $from.parentOffset > 1;
	const at = spaced ? $from.pos - 1 : $from.pos;
	const tr = state.tr.replaceWith(at, $from.pos, footnote);
	tr.setSelection(TextSelection.create(tr.doc, at + 1));
	dispatch?.(then(tr, { atom: at }));
	return true;
};

/** A picture off the writer's disk, where the host keeps any. The pick lands the picture once one
 *  is chosen, so this edits nothing. */
const insertImage: Command = (state, dispatch) => {
	if (!choosesPictures(state)) return false;
	dispatch?.(then(state.tr, { picture: true }));
	return true;
};

/** The `@` menu, where it would have anything to offer. */
const refer: Command = (state, dispatch) => {
	const host = refHost(state);
	if (!host || !(host.scope().bibliography || refTargets(state.doc).length)) return false;
	dispatch?.(then(state.tr.insertText('@'), { refer: true }));
	return true;
};

/**
 * What each command does, keyed by the name the chrome draws and a pick sends back. This table is
 * the vocabulary (§`slashItems`), in menu order, under the words a writer has (`list`,
 * `numbered-list`). `heading` is level 2, the first a body has: level 1 is the document's title and its cards'.
 */
export const SLASH_COMMANDS: Record<string, Command> = {
	heading: toHeading(2),
	subheading: toHeading(3),
	list: pickList(false),
	'numbered-list': pickList(true),
	// A memo letters a bullet under an item as a subparagraph, the word its writer has.
	subparagraph: pickSubList(),
	quote: wrapInQuote(),
	code: toCodeBlock(),
	// A pipe table typed as markdown reaches one too, on the Enter closing its delimiter row
	// (`inputrules.ts`); this is the one that starts empty.
	table: insertTable,
	image: insertImage,
	equation: insertEquation,
	'inline-equation': insertInlineEquation,
	footnote: insertFootnote,
	reference: refer
};
