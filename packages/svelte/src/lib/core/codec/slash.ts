// The slash menu: the insert vocabulary's keyboard door. A `/` at a word boundary opens a filtered
// list of commands (`trigger.ts`); a pick consumes exactly the trigger run and runs one.
//
// A command is one lowercase kebab-case token, the same in every locale; the menu draws each row by
// its name, which is wording (§`SlashStrings`), and the query matches either. The hint is the door's
// one mark on screen and a door itself: on the empty line a focused caret holds, it names the key and
// opens the menu when pressed (§`slashHint`).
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
import { takesLink } from './link-paste.js';
import { inCaption } from './schema.js';
import { islandOf, newTable } from './table.js';
import {
	ending,
	highlight,
	pressTrigger,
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
	/** Drawn on the empty line a focused caret holds, naming the key that opens the menu, and pressed
	 *  to open it. Blank draws none on any screen. */
	slashHint: string;
	/** The same on a touch screen, where it is pressed and the key is a keyboard page away. */
	slashHintTouch: string;
	/** A command's row name, by its token: `numbered-list` → `Numbered list`. The format bar's style
	 *  menu names its levels by it too, `heading` and a `subheading` the menu has no row for. */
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
	link: 'Link',
	equation: 'Equation',
	'inline-equation': 'Inline equation',
	footnote: 'Footnote'
};

/** The package's English, beside the surface that draws it; the visual `strings` set extends it. */
export const DEFAULT_SLASH_STRINGS: SlashStrings = {
	slashLabel: 'Insert',
	slashHint: 'Type / to insert',
	slashHintTouch: '+ Insert',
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
	'inline-equation': ['math']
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
		return filterItems(slashItems(consumed), run.query, nameOf);
	},
	pick: (view, _run, item) => runSlashItem(view, item)
};

/** The slash menu, and the empty line's hint of it. `onLink` asks for a link's address at the
 *  caret, and without it the menu has no Link. */
export function slashPlugin(
	onState: (state: SlashState | undefined) => void,
	strings: () => SlashStrings = () => DEFAULT_SLASH_STRINGS,
	onLink?: (view: EditorView) => void
): Plugin {
	const plugin = triggerPlugin(slash, onState, (state) => slashHint(state, strings()));
	plugin.spec.nameOf = (command: string) => strings().slashName(command);
	plugin.spec.onLink = onLink;
	return plugin;
}

/**
 * The hint on the empty line the caret holds, wherever a `/` there would open a menu with something
 * in it: a button in a widget after the line, laid over it by `prose.css`. After and not in it, so
 * the caret's own line holds nothing the browser can put the caret against. It shows only while the
 * leaf has focus, and yields to the empty leaf's ghost where both stand (`field.ts` §`ghostPlugin`).
 */
function slashHint(state: EditorState, strings: SlashStrings): DecorationSet | null {
	const { $from, empty } = state.selection;
	const line = $from.parent;
	const { slashHint: typed, slashHintTouch: touched } = strings;
	if (!typed || !empty || !line.isTextblock || line.content.size || line.type.spec.code)
		return null;
	if (inCaption($from)) return null;
	if (!slashItems(state).length) return null;
	const level = line.type.name === 'heading' ? (line.attrs.level as number) : 0;
	const toDOM = (view: EditorView): HTMLElement => {
		const row = document.createElement('div');
		row.className = 'qm-slash-line';
		if (level) row.dataset.level = String(level);
		const button = document.createElement('button');
		button.type = 'button';
		button.tabIndex = -1;
		button.className = 'qm-slash-hint';
		for (const [name, words] of [
			['qm-slash-hint-key', typed],
			['qm-slash-hint-touch', touched]
		]) {
			const span = document.createElement('span');
			span.className = name!;
			span.textContent = words!;
			button.append(span);
		}
		// The caret stays where it is, and with it the line this stands on.
		button.addEventListener('mousedown', (e) => e.preventDefault());
		button.addEventListener('click', () => pressTrigger(slash, view));
		row.append(button);
		return row;
	};
	const at = $from.after();
	return DecorationSet.create(state.doc, [
		Decoration.widget(at, toDOM, {
			side: -1,
			key: `slash-hint:${at}:${level}:${typed}:${touched}`,
			ignoreSelection: true,
			stopEvent: () => true
		})
	]);
}

/** Move the keyboard cursor onto `name`: a pointer entering an item. */
export function focusSlashItem(view: EditorView, name: string): void {
	highlight(slash, view, (item) => item === name);
}

/** What a pick does once its edit has landed: a table's first cell takes the caret, an equation's
 *  or a footnote's panel the focus, the file picker opens, or the chrome asks for an address. */
type Then = { cell: number } | { atom: number } | { picture: true } | { link: true };

const thenKey = new PluginKey('quill-slash-then');
const then = (tr: Transaction, next: Then): Transaction => tr.setMeta(thenKey, next);

/**
 * Run a command: one transaction that deletes the trigger run and applies the command's edit
 * (`blocks.ts` §`consuming`). A command that declines consumes nothing. The menu only offers what
 * would run; `slashPick` is a public seam and can pick any.
 */
export function runSlashItem(view: EditorView, name: string): void {
	const run = slash.key.getState(view.state);
	const command = SLASH_COMMANDS[name];
	if (!run || !command) return;
	const done = consuming(view.state, run.from, view.state.selection.head, command);
	if (!done) return;
	const next = done.produced.getMeta(thenKey) as Then | undefined;
	view.dispatch(ending(slash, done.tr).scrollIntoView());
	view.focus();
	if (!next) return;
	if ('cell' in next) focusFreshTable(view, next.cell);
	else if ('atom' in next) openAtom(view, next.atom);
	else if ('picture' in next) choosePicture(view);
	else linkAsker(view.state)?.(view);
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

const linkAsker = (state: EditorState): ((view: EditorView) => void) | undefined =>
	slash.key.get(state)?.spec.onLink;

/** A link at the caret. The address is asked for first, so this edits nothing. */
const addLink: Command = (state, dispatch) => {
	if (!linkAsker(state) || !takesLink(state)) return false;
	dispatch?.(then(state.tr, { link: true }));
	return true;
};

/**
 * What each command does, keyed by the name the chrome draws and a pick sends back. This table is
 * the vocabulary (§`slashItems`), in menu order, under the words a writer has (`list`,
 * `numbered-list`). `heading` is level 1, as `# ` types it; the levels under it are typed or
 * picked in the format bar.
 */
export const SLASH_COMMANDS: Record<string, Command> = {
	heading: toHeading(1),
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
	link: addLink,
	equation: insertEquation,
	'inline-equation': insertInlineEquation,
	footnote: insertFootnote
};
