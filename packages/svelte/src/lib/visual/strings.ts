// Every word the visual surface says, in one place, so a product shipping in
// another language can replace them. Keyed and partial: a consumer sets the keys
// it has translations for and the rest take the package's English, which is what
// makes wording an override rather than a fork.
//
// Several of these are accessible names rather than decoration — the card
// controls, the add trigger — so an untranslated surface is
// not merely inconsistent, it reads the wrong language to a screen reader. That is
// why this exists as a seam and not as a list of literals to grep for.
//
// A key is a plain string where the text is fixed and a function where it is not:
// a parametric string cannot be assembled from fragments and stay translatable,
// since the word order is the translator's to choose.
//
// The strings reach the tree through context, not props. They are ambient,
// read-only, and wanted eight components deep (a card's controls, a field's
// optional ghost, the formatting popover, the tips card); threading them by hand
// would put a `strings` prop on every component between the root and each leaf,
// which is a prop that means nothing to any of them.
import { getContext, setContext } from 'svelte';
import type { Diagnostic } from '@quillmark/wasm';
import {
	DEFAULT_ATOM_STRINGS,
	DEFAULT_LEAVE_STRINGS,
	DEFAULT_SHORTCUT_STRINGS,
	DEFAULT_SLASH_STRINGS,
	DEFAULT_TABLE_STRINGS,
	DEFAULT_FIGURE_STRINGS,
	DEFAULT_IMAGE_STRINGS,
	DEFAULT_REF_STRINGS,
	type AtomStrings,
	type FigureStrings,
	type ImageStrings,
	type LeaveStrings,
	type RefStrings,
	type ShortcutStrings,
	type SlashStrings,
	type TableChromeStrings
} from '../core/codec/index.js';
import type { SourceFields } from '../core/codec/bibtex.js';
import { dayExists } from '../core/date.js';
import { numberWithin } from '../core/number.js';
import { humanize, type BodyPlaceholder } from './structure.js';

/**
 * The table, equation, footnote, reference, figure and image chrome, the two menus, the shortcut
 * list and the leave hint take their keys from the codec, which owns the models. Extending
 * rather than restating them is what keeps one English list: a consumer overrides an
 * island handle's name beside the card controls' and the codec still has a default
 * for a leaf mounted directly.
 */
export interface VisualStrings
	extends
		TableChromeStrings,
		AtomStrings,
		SlashStrings,
		RefStrings,
		FigureStrings,
		ImageStrings,
		ShortcutStrings,
		LeaveStrings {
	// ── Card controls ──────────────────────────────────────────────────────────
	/** The tip on a card's menu button, and its name ahead of the card's. */
	cardMenu: string;
	/** The menu's row that adds a card before this one. */
	cardAddAbove: string;
	cardMoveUp: string;
	cardMoveDown: string;
	cardDelete: string;
	/** A card's title, to a screen reader, and what a blank one draws. */
	cardTitle: string;
	/** The document's own title, to a screen reader. */
	documentTitle: string;
	/**
	 * A card control's accessible name, the control's own word and the card it is on, by
	 * the title the header shows: `Options, Findings`. An action alone stays the
	 * tooltip. Parametric, so word order stays the translator's.
	 */
	cardAction: (action: string, card: string) => string;

	/** A closed panel's header, spoken after its name (`Layout, has an issue`) when a field
	 *  inside holds a diagnostic: the leading separator is part of the wording. */
	groupFlagged: string;

	/** The same header where a field inside holds an item of review. */
	groupReviewed: string;

	// ── Review ───────────────────────────────────────────────────────────────
	/** The answer card's two buttons. */
	reviewAccept: string;
	reviewDismiss: string;
	/** The answer card's accessible name. */
	reviewProposal: string;
	/** The review bar (`reviewBar`): its accessible name, its two steps, the current change's
	 *  place among the open ones, `at` being 0 where none is current, and its two answers to
	 *  every open change. */
	reviewBar: string;
	reviewPrevious: string;
	reviewNext: string;
	reviewCount: (at: number, of: number) => string;
	reviewEdited: (of: number) => string;
	reviewRejectAll: string;
	reviewAcceptAll: string;
	/** The answer card's note on a change whose Accept writes over the reader's own writing or
	 *  takes it out. */
	reviewReplaces: string;
	/** Where the current change stands in the review and what it is to, for a screen reader:
	 *  `Change 2 of 5, Subtitle`. `name` is the field's label, the body's, or the card's title
	 *  after its tag, and empty where nothing names it. */
	reviewPosition: (at: number, of: number, name: string) => string;
	/** The tag on a card proposed new, and the mark on one proposed taken out. */
	reviewNewCard: string;
	reviewRemoveCard: string;
	/** A value that was, or would be, nothing. */
	reviewEmpty: string;
	/** Where a proposal adds a list member past the last, on the answer card. */
	reviewNewItem: string;
	/** A control under a proposal, described to assistive tech beside its name: the value it
	 *  shows is the proposed one, and `current` the value the field holds now. */
	reviewCurrently: (current: string) => string;
	/** The same on the answer card, of a control that shows the proposed value alone: `Was
	 *  02/16/2026`. `''` is nothing. */
	reviewWas: (was: string) => string;
	/** A switch's two values, as a row words them. */
	reviewOn: string;
	reviewOff: string;

	// ── Structural undo (the toast a removal raises) ─────────────────────────
	/** What a removed row is called where it held words: the first of them, in quotes. */
	undoQuoted: (words: string) => string;
	/** The toast's notice, named for what went: `“Logo suite” deleted`, `Item 2 deleted`,
	 *  `Findings deleted`. */
	undoDeleted: (what: string) => string;
	/** Said to a screen reader once a card has moved, its place among the cards from 1. */
	cardMoved: (card: string, place: number, count: number) => string;
	/** Said to a screen reader once Backspace has taken a card into the text before it. */
	cardJoined: string;
	/** The toast's button, which puts it back. */
	undoAction: string;

	// ── The add affordance ────────────────────────────────────────────────────
	/** The accessible name of each control that adds a card past the last. `kind` is the title of
	 * the kind it adds, which is all the control shows. */
	addCard: (kind: string) => string;
	/** The accessible name and the tip of the control on the rule between two cards. */
	addCardHere: string;
	/** The tip on an add past the last card: how one starts from the keyboard. */
	addCardTyped: string;
	/** The accessible name of the menu `#` opens in a body, of the kinds of card. */
	cardKindsLabel: string;

	// ── Array control ─────────────────────────────────────────────────────────
	/** The add below a list, a table, a checklist or the references: its words after the `+`
	 *  it draws. */
	arrayAdd: string;
	/** That add's accessible name, naming the list it adds to: `Add to Enclosures`. `list` is
	 *  empty for a list mounted with no label. */
	arrayAddTo: (list: string) => string;
	arrayRemove: string;
	/** The tip on a row's drag handle, its keys after it. */
	arrayMove: string;
	/** The handle of a list's or a table's row, before the row's name: it opens the row's menu. */
	arrayRowMenu: string;
	/** The button in the header of a table wider than its box, which scrolls it on, and at the
	 *  far end back to its first column. */
	tableMore: string;
	tableBack: string;
	/** What a line to type a new item into ghosts, an empty list's first and the one an add
	 *  opens: the words say what typing there does. */
	arrayStanding: string;
	/**
	 * A row control's accessible name, the action and the row it acts on: `Remove
	 * Authors 2`. The action alone stays the tooltip. Parametric, so word order stays
	 * the translator's.
	 */
	arrayRowAction: (action: string, row: string) => string;
	/**
	 * The limit beside the add chip on an array nearing its `max:`, the carrier a
	 * disabled chip has no other way to state: `Up to 3`. `count` is how many it holds.
	 */
	arrayCount: (count: number, max: number) => string;
	/**
	 * The count beside the label of a `text` or `richtext` field declaring `max:`, the
	 * carrier of a keystroke the cap refuses: `12 / 40`. Parametric, so a translator
	 * spells the separator.
	 */
	textCount: (count: number, max: number) => string;
	/**
	 * An `object` array element's title, open or collapsed: the 1-based index, the label
	 * standing over the list already. Parametric, so word order stays the translator's.
	 */
	elementItem: (index: number) => string;
	/**
	 * An `object` array element's accessible name: the label and {@link elementItem},
	 * so the words the row draws are inside the name it is spoken by.
	 */
	elementUntitled: (label: string, index: number) => string;

	// ── Diagnostics ───────────────────────────────────────────────────────────
	// A validation error a field draws, worded for whoever fills the form rather than for
	// the quill's author: the label above it names the field, so no path. Each reads the
	// diagnostic's `args`, below a consumer's `formatDiagnostic` and above the message.
	/** `validation::type_mismatch` and `edit::field_coercion_failed`: the value is not the
	 *  declared type (`args.expected`, `args.target`). */
	diagTypeMismatch: (expected: string) => string;
	/** Either of those on a number, `plain`, with a comma to leave out: one stored as text with its
	 *  thousands grouped, or one typed with a comma after it. */
	diagNumberComma: (plain: string) => string;
	/** Either of those on a number typed with something else in it: `plain` is the number, and
	 *  `extra` what to leave out, a space where spaces group its thousands, absent where more than
	 *  one thing is. */
	diagNumberExtra: (plain: string, extra: string | undefined) => string;
	/** `validation::format_violation`, and a date `edit::field_coercion_failed` refuses: the
	 *  value misses a string format (`args.format`, `args.target`). */
	diagFormatViolation: (format: string) => string;
	/** Either of those on a date spelled whole, of a day its month lacks. */
	diagNoSuchDate: string;
	/** Either of those on a date with no time, where the field takes both. */
	diagNoTime: string;
	/** `validation::out_of_range`: the number is past a bound the field declares (`args.min`,
	 *  `args.max`), each absent where the field declares none on that side. */
	diagOutOfRange: (min: number | undefined, max: number | undefined) => string;
	/** `validation::enum_violation`: the value is none of the choices, `value` as the choices
	 *  are drawn (`args.value`). */
	diagNotAChoice: (value: string) => string;
	/** The same code on an open matrix (`args.open`): an item added beside the roster has no
	 *  title. */
	diagNoTitle: string;
	/** `validation::not_single_line` and `edit::field_not_single_line`: more than one line in
	 *  a field of one. */
	diagOneLine: string;
	/** `validation::not_plain`: formatting the field cannot hold. */
	diagFormatting: string;
	/** `bibliography::invalid_entry`: an entry that does not read as BibTeX, by its key where it
	 *  has one and the line it starts on (`args.key`, `args.line`). */
	diagEntryLeftOut: (key: string | undefined, line: number) => string;
	/** Any other `edit::` code, and a value of a shape the field does not store: the engine's
	 *  own account of a refused write goes to `onError`. */
	diagRefused: string;
	/** A message drawn away from the cell it is about, on a closed row: the cell's label and
	 *  the message. */
	diagInside: (cell: string, message: string) => string;
	/** What a screen reader hears once the errors the fields draw have changed and come to
	 *  rest: each error's field label and its text, in the page's order, and none once the
	 *  last has cleared. */
	diagAnnounced: (issues: readonly { field: string; message: string }[]) => string;

	// ── Where a field stands against its default (the label row) ───────
	/** What a screen reader hears of a field whose `default:` is what prints. */
	fieldDefault: string;
	/** The button that unsets a field written over its `default:`; its accessible name
	 *  is this word and then the field's label. */
	fieldReset: string;
	/** The tip on that button: `value` is the default as the field would show it. */
	fieldResetTo: (value: string) => string;

	// ── Enum control ──────────────────────────────────────────────────────────
	/** What a choice nobody has made shows, where its quill names no blank. */
	enumChoose: string;
	/** The tag on the `default:` member's row ({@link EnumField}). */
	enumUnsetTag: string;

	// ── Matrix control ────────────────────────────────────────────────────────
	/** The count in the matrix's label row: how many of its `total` items are ticked. */
	matrixHeld: (held: number, total: number) => string;
	/** The accessible name of an open matrix's add, naming the list it adds to: `Add to
	 *  Staff`. `list` is empty for a matrix mounted with no label. */
	matrixAdd: (list: string) => string;
	/** An added item's title input, and the line a new one is typed in, named for the list it
	 *  stands in and its 1-based place among the added items; also what an untitled item is
	 *  called. */
	matrixItemTitle: (list: string, index: number) => string;
	/** An added item's remove control, named for the item. */
	matrixRemove: (title: string) => string;
	/** A held item's disclosure, named for the item: it opens and closes its details. */
	matrixDetails: (title: string) => string;

	// ── Date control ──────────────────────────────────────────────────────────
	/** The date field's toggle, pressed while the field holds `today`: the render
	 *  date rather than a written one. */
	dateToday: string;
	/** What an unfilled time's segments show. */
	dateTimeHint: { hour: string; minute: string; dayPeriod: string };

	// ── Image control ─────────────────────────────────────────────────────────
	/** The button that takes a picture into an empty image field. */
	imageChoose: string;
	/** The same button once the field holds a picture. */
	imageReplace: string;
	/** The button that empties an image field. */
	imageRemove: string;
	/** Drawn where the host's store holds no picture under the field's key. */
	imageMissing: string;
	/** The read-only key's placeholder where the host passes no attachment store. */
	imageOff: string;

	// ── Bibliography control ──────────────────────────────────────────────────
	/** The ghost of the box a source is pasted into. */
	bibliographyGhost: string;
	/** The button that adds the sources of a `.bib` file. */
	bibliographyFile: string;
	/** The two sides of the switch over a source: the form, and the same source as BibTeX. */
	bibliographyForm: string;
	bibliographyCode: string;
	/** Beside the switch, why the form cannot show the BibTeX: what it holds, or that it is cut short. */
	bibliographyFormless: string;
	bibliographyUnfinished: string;
	/** The form's fields, in its order. `authors` shows how a name is written: one with no comma is an
	 *  organization's. */
	bibliographyFields: Record<keyof SourceFields, string>;
	/** Under the form's title, where it gives none. */
	bibliographyUntitled: string;
	/** Under the form's year, where it is none. */
	bibliographyYear: string;
	/** Under the box, where what was given is not BibTeX. */
	bibliographyRefused: string;
	/** Under the box, where the list holds every source that was given. */
	bibliographyHeld: string;
	/** Under the list, once a source is added: how the text cites one. */
	bibliographyCite: string;
	/** The button that closes the box. */
	bibliographyCancel: string;
	/** What the bibliography is called: its button, and the heading of the dialog it opens. */
	bibliographyLabel: string;
	/** The button that closes the dialog. */
	bibliographyDone: string;

	// ── Field chrome ──────────────────────────────────────────────────────────
	/** What an empty box says where its format lets it stay empty: an unset optional cell
	 *  (`t?`), or a blank field whose `default:` is blank. */
	optionalGhost: string;
	/** Under a prose leaf holding more structure than it can edit (paragraphs, a list or
	 *  an island in a one-line leaf, an island in any subform cell), which it draws
	 *  read-only rather than lose. */
	proseHeld: string;
	/** A field's guidance marker, named for the field it is about: `Subject guidance`.
	 *  Parametric, so word order stays the translator's. */
	fieldGuidance: (label: string) => string;

	// ── Formatting popover ────────────────────────────────────────────────────
	formatGroup: string;
	/** The style menu's accessible name, its first choice, and what it reads over lines of more than
	 *  one style. Heading and Subheading in it are named by `slashName`, and a level below them
	 *  reads here. */
	formatStyle: string;
	formatText: string;
	formatStyleMixed: string;
	formatHeadingLevel: (level: number) => string;
	/** The button that shows the rest of the bar. */
	formatMore: string;
	/** A mark or list button's name: its accessible name and its tooltip. The name alone:
	 *  the button's shortcut is read off its binding, drawn beside the name in the tooltip
	 *  and stated to assistive tech as `aria-keyshortcuts`. */
	formatBold: string;
	formatEmphasis: string;
	formatUnderline: string;
	formatStrikethrough: string;
	formatCode: string;
	formatLink: string;
	formatNumberedList: string;
	formatBulletedList: string;
	/** The font picker's accessible name; drawn only where the host hands the editor a
	 *  font library or the selection sets a family. */
	formatFont: string;
	/** The picker's option that sets no family: the text takes the surrounding face. */
	fontDefault: string;
	/** What the picker reads over a selection setting more than one family. */
	fontMixed: string;
	/** The anchor button's name. The popover withholds the button, so nothing draws this. */
	formatAnchor: string;
	/** The link prompt's address input: its accessible name. */
	linkAddress: string;
	linkPlaceholder: string;
	linkApply: string;
	/** Drawn only where the selection carries a link. */
	linkRemove: string;
	/** The two buttons beside the address of the link the caret is in. */
	linkEdit: string;
	linkUnlink: string;
	linkCancel: string;
	/** Under the prompt, over an address nothing can be reached at. */
	linkRefused: string;

	// ── Tips card ─────────────────────────────────────────────────────────────
	tipsLabel: string;
	tipsPrevious: string;
	tipsNext: string;
	/** Takes the card away for good. */
	tipsDismiss: string;
	/** What the counter's `2 / 3` is heard as. Parametric, so word order stays the
	 *  translator's. */
	tipsPosition: (index: number, count: number) => string;

	// ── The unknown-kind recovery shell ───────────────────────────────────────
	/** The whole sentence, since a translator orders the kind within it. */
	unknownKind: (kind: string) => string;
	retypeLabel: string;
	retypePlaceholder: string;

	// ── The card body ─────────────────────────────────────────────────────────
	/** The body leaf's accessible name: no label names it, the body being the one
	 *  surface in a card that is paper ({@link Card}). */
	bodyLabel: string;
	/**
	 * The flat built-in invitation: the package's own words, kept to the one thing
	 * true of every body so it claims nothing about the card it sits in.
	 */
	bodyGhost: string;
	/**
	 * Per-CARD wording, in place of {@link VisualStrings.bodyGhost}; `undefined`
	 * takes the first sentence of the kind's `body.description`, the quill's own words for what the body
	 * holds, and then the flat ghost. Pure and uncached ({@link BodyPlaceholder}).
	 */
	bodyPlaceholder: BodyPlaceholder;
}

/**
 * The hook that turns a boundary `Diagnostic` into displayed text.
 *
 * A formatter reads the whole `Diagnostic`, including `args`: the facts `message`
 * interpolates, keyed by name. What it can re-word tracks what that type carries per
 * lane:
 *
 * - **`validation::enum_violation`, `type_mismatch`, `out_of_range`, `format_violation`**: the
 *   constraint re-words from the quill's schema at `path`, the offending value from
 *   `args` (`value` / `sourceToken` / `actual`, Quillmark testifying to what it
 *   saw) and never from the document at `path`: validation runs post-coercion, so
 *   the validator read a value the document does not hold and a sentence built from
 *   `path` names a spelling the user never typed.
 * - **`edit::field_coercion_failed`**: the type re-words from `args.target`, the offending
 *   value from the app's own control state, being in neither document (unchanged on throw)
 *   nor schema. A refused scalar's `args.value` is that value; a refused container's cells
 *   arrive as `validation::*` instead, each at its own `path`.
 * - **`parse::yaml_error_with_location`, `invalid_structure`**: does not re-word. No
 *   `path`; `args` names the block (`blockIndex`) and `location` places the failure in
 *   the document's own coordinates, Quillmark prose riding under no key: the parser's own
 *   text, its column and its caret snippet exist only inside `message`.
 * - **`LiveSession.warnings`**: does not re-word. Backend text, an external feed.
 *
 * The last two are the boundary's shape, not a gap in it, so the fallback arm is
 * permanent: returning `undefined` renders `d.message` unchanged. `code` is optional
 * at this pin, so that arm is reachable by type and not only in principle.
 *
 * Displayed text is that message or this replacement and nothing beside it: `hint` is
 * the tail of the message it accompanies, so rendering it too ships a two-language
 * diagnostic.
 */
export type FormatDiagnostic = (d: Diagnostic) => string | undefined;

/** The platform test `prosemirror-keymap` resolves `Mod` by, so what is printed is what
 *  the keymap binds. */
const APPLE = /Mac|iP(hone|[oa]d)/;
const platformHere = (): string => (typeof navigator === 'undefined' ? '' : navigator.platform);

/** A binding in `prosemirror-keymap` notation, apart: its modifiers and its key, a letter
 *  in capitals as a keycap and `aria-keyshortcuts` both spell it. */
function parseBinding(binding: string): { mods: Set<string>; key: string } {
	const parts = binding.split('-');
	const key = parts.pop() ?? '';
	return { mods: new Set(parts), key: /^[a-z]$/.test(key) ? key.toUpperCase() : key };
}

/** What a named key prints as. */
const KEY_GLYPH: Readonly<Record<string, string>> = {
	ArrowUp: '↑',
	ArrowDown: '↓',
	ArrowLeft: '←',
	ArrowRight: '→',
	Enter: '↵',
	Backspace: '⌫'
};
/** Apple's marks for the modifiers, in the order its menus print them. */
const APPLE_MODS: readonly (readonly [string, string])[] = [
	['Ctrl', '⌃'],
	['Alt', '⌥'],
	['Shift', '⇧'],
	['Mod', '⌘']
];

/**
 * A binding as the writer's platform prints it, for the hint beside a control's name:
 * `Mod-b` is `⌘B` on Apple's and `Ctrl+B` elsewhere, `Mod-Shift-7` is `⇧⌘7` or
 * `Ctrl+Shift+7`, `Alt-ArrowUp` is `⌥↑` or `Alt+↑`.
 */
export function keycap(binding: string, platform = platformHere()): string {
	const { mods, key } = parseBinding(binding);
	const cap = KEY_GLYPH[key] ?? key;
	if (APPLE.test(platform))
		return APPLE_MODS.map(([mod, mark]) => (mods.has(mod) ? mark : '')).join('') + cap;
	const names = [
		mods.has('Mod') || mods.has('Ctrl') ? 'Ctrl' : '',
		mods.has('Alt') ? 'Alt' : '',
		mods.has('Shift') ? 'Shift' : ''
	];
	return [...names.filter(Boolean), cap].join('+');
}

/**
 * The same binding as `aria-keyshortcuts` spells it, which is where a control states its
 * shortcut to assistive tech, its name staying its name: `Mod-b` is `Meta+B` on Apple's
 * and `Control+B` elsewhere.
 */
export function keyshortcut(binding: string, platform = platformHere()): string {
	const { mods, key } = parseBinding(binding);
	const names = [
		mods.has('Mod') ? (APPLE.test(platform) ? 'Meta' : 'Control') : '',
		mods.has('Ctrl') ? 'Control' : '',
		mods.has('Alt') ? 'Alt' : '',
		mods.has('Shift') ? 'Shift' : ''
	];
	return [...names.filter(Boolean), key].join('+');
}

/** How many fields `diagAnnounced` names before it counts the rest, so a host's batch over
 *  a whole document is still one sentence. */
const FIELDS_NAMED = 3;

/** The package's English. Every key, so the merge below is total. */
export const DEFAULT_VISUAL_STRINGS: VisualStrings = {
	...DEFAULT_TABLE_STRINGS,
	...DEFAULT_ATOM_STRINGS,
	...DEFAULT_SLASH_STRINGS,
	...DEFAULT_REF_STRINGS,
	...DEFAULT_FIGURE_STRINGS,
	...DEFAULT_IMAGE_STRINGS,
	...DEFAULT_SHORTCUT_STRINGS,
	...DEFAULT_LEAVE_STRINGS,
	cardMenu: 'Options',
	cardAddAbove: 'Add above',
	cardMoveUp: 'Move up',
	cardMoveDown: 'Move down',
	cardDelete: 'Delete',
	cardTitle: 'Title',
	documentTitle: 'Document title',
	cardAction: (action, card) => `${action}, ${card}`,
	groupFlagged: ', has an issue',
	groupReviewed: ', has changes to review',
	reviewAccept: 'Accept',
	reviewDismiss: 'Reject',
	reviewProposal: 'Proposed change',
	reviewBar: 'Review',
	reviewPrevious: 'Previous change',
	reviewNext: 'Next change',
	reviewCount: (at, of) => (of === 1 ? '1 change' : at ? `${at} of ${of}` : `${of} changes`),
	reviewEdited: (of) => (of === 1 ? '1 change you edited' : `${of} changes you edited`),
	reviewRejectAll: 'Reject all',
	reviewAcceptAll: 'Accept all',
	reviewReplaces: 'Replaces your edit',
	reviewPosition: (at, of, name) => `Change ${at} of ${of}${name ? `, ${name}` : ''}`,
	reviewNewCard: 'New card',
	reviewRemoveCard: 'Proposed removal',
	reviewEmpty: 'Empty',
	reviewNewItem: 'New item',
	reviewCurrently: (current) => `Proposed change, currently ${current}`,
	reviewWas: (was) => `Was ${was || 'empty'}`,
	reviewOn: 'On',
	reviewOff: 'Off',
	undoQuoted: (words) => `“${words}”`,
	undoDeleted: (what) => `${what} deleted`,
	cardMoved: (card, place, count) => `${card} moved to ${place} of ${count}`,
	cardJoined: 'Joined to the text before',
	undoAction: 'Undo',
	addCard: (kind) => `Add ${kind}`,
	addCardHere: 'Add a section here',
	addCardTyped: 'Or type # in the text',
	cardKindsLabel: 'Add',
	arrayAdd: 'Add',
	arrayAddTo: (list) => (list ? `Add to ${list}` : 'Add'),
	arrayRemove: 'Remove',
	arrayMove: 'Drag to move',
	arrayRowMenu: 'Actions for',
	tableMore: 'More columns',
	tableBack: 'Back to the first column',
	arrayStanding: 'Add an item…',
	arrayRowAction: (action, row) => `${action} ${row}`,
	arrayCount: (_, max) => `Up to ${max}`,
	textCount: (count, max) => `${count} / ${max}`,
	elementItem: (index) => `Item ${index}`,
	elementUntitled: (label, index) => `${label}, item ${index}`,
	diagTypeMismatch: (expected) =>
		expected === 'boolean'
			? 'Choose on or off.'
			: expected === 'integer'
				? 'Enter a whole number.'
				: expected === 'number'
					? 'Enter a number.'
					: "This field can't hold that.",
	diagNumberComma: (plain) => `Leave out the comma: ${plain}.`,
	diagNumberExtra: (plain, extra) =>
		extra === undefined
			? `Enter only the number: ${plain}.`
			: `Leave out the ${extra.trim() || 'space'}: ${plain}.`,
	diagFormatViolation: (format) =>
		format === 'date'
			? 'Enter a real date.'
			: format === 'datetime'
				? 'Enter a real date and time.'
				: `Doesn't match the ${format} format.`,
	diagNoSuchDate: "That date doesn't exist. Check the day and month.",
	diagNoTime: 'Add a time.',
	diagOutOfRange: (min, max) =>
		min === undefined
			? `Enter ${max} or less.`
			: max === undefined
				? `Enter ${min} or more.`
				: `Enter ${min} to ${max}.`,
	diagNotAChoice: (value) => `${value} isn't one of the choices.`,
	diagNoTitle: 'Enter a title.',
	diagOneLine: 'Enter one line.',
	diagFormatting: "This field can't have formatting.",
	diagEntryLeftOut: (key, line) =>
		`${key ? `Reference ${key} (line ${line})` : `The reference on line ${line}`} is left out. Check its braces and quotes.`,
	diagRefused: "This field can't hold that.",
	diagInside: (cell, message) => `${cell}: ${message}`,
	diagAnnounced: (issues) => {
		if (issues.length === 0) return 'No issues.';
		if (issues.length === 1) return `${issues[0].field}: ${issues[0].message}`;
		const fields = [...new Set(issues.map((issue) => issue.field))];
		const named = fields.slice(0, FIELDS_NAMED).join(', ');
		const rest = fields.length - FIELDS_NAMED;
		return `${issues.length} issues: ${named}${rest > 0 ? `, and ${rest} more` : ''}.`;
	},
	fieldDefault: '(default)',
	fieldReset: 'Reset',
	fieldResetTo: (value) => `Back to ${value}`,
	enumChoose: 'Choose…',
	enumUnsetTag: 'Default',
	matrixHeld: (held) => `${held} selected`,
	matrixAdd: (list) => (list ? `Add to ${list}` : 'Add'),
	matrixItemTitle: (list, index) => `${list ? `${list} item` : 'Item'} ${index}`,
	matrixRemove: (title) => `Remove ${title}`,
	matrixDetails: (title) => `${title} details`,
	dateToday: 'Today',
	dateTimeHint: { hour: 'hh', minute: 'mm', dayPeriod: 'am/pm' },
	bibliographyGhost: 'Paste BibTeX from Google Scholar, Zotero or a journal',
	bibliographyFile: 'Choose file',
	bibliographyForm: 'Form',
	bibliographyCode: 'BibTeX',
	bibliographyFormless: "The form can't show maths or commands.",
	bibliographyUnfinished: "This reference isn't finished.",
	bibliographyFields: {
		title: 'Title',
		authors: 'Authors (Roe, Ann; Doe, Ben)',
		journal: 'Journal or conference',
		year: 'Year',
		volume: 'Volume',
		issue: 'Issue',
		pages: 'Pages',
		publisher: 'Publisher',
		link: 'Link or DOI',
		doi: 'DOI'
	},
	bibliographyUntitled: 'Enter a title.',
	bibliographyYear: 'Give the year as four digits, or leave it blank.',
	bibliographyRefused:
		"Couldn't read that. Fill in the form, or in Google Scholar choose Cite, then BibTeX.",
	bibliographyHeld: 'Already in the list.',
	bibliographyCite: 'To cite a reference, type @ in the text.',
	bibliographyCancel: 'Cancel',
	bibliographyLabel: 'References',
	bibliographyDone: 'Done',
	imageChoose: 'Choose image',
	imageReplace: 'Replace image',
	imageRemove: 'Remove image',
	imageMissing: 'Image not found',
	imageOff: 'No image',
	optionalGhost: 'Optional',
	proseHeld: "This formatting can't be edited here.",
	fieldGuidance: (label) => `${label} guidance`,
	formatGroup: 'Formatting',
	formatStyle: 'Text style',
	formatText: 'Text',
	formatStyleMixed: 'Mixed',
	formatHeadingLevel: (level) => `Heading ${level}`,
	formatMore: 'More formatting',
	formatBold: 'Bold',
	formatEmphasis: 'Italic',
	formatUnderline: 'Underline',
	formatStrikethrough: 'Strikethrough',
	formatCode: 'Code',
	formatLink: 'Link',
	formatNumberedList: 'Numbered list',
	formatBulletedList: 'Bulleted list',
	formatFont: 'Font',
	fontDefault: 'Default font',
	fontMixed: 'Mixed fonts',
	formatAnchor: 'Anchor',
	linkAddress: 'Link address',
	linkPlaceholder: 'https://…',
	linkApply: 'Apply',
	linkRemove: 'Remove',
	linkEdit: 'Edit link',
	linkUnlink: 'Remove link',
	linkCancel: 'Cancel',
	linkRefused: 'Check the address.',
	tipsLabel: 'Editor tips',
	tipsPrevious: 'Previous tip',
	tipsNext: 'Next tip',
	tipsDismiss: 'Dismiss tips',
	tipsPosition: (index, count) => `Tip ${index} of ${count}`,
	unknownKind: () =>
		"This template doesn't have this section. It won't print, but nothing is lost.",
	retypeLabel: 'Change to',
	retypePlaceholder: 'Choose a section…',
	bodyLabel: 'Body',
	bodyGhost: 'Write…',
	bodyPlaceholder: () => undefined
};

/** A consumer's wording: any subset, the rest the package's. */
export type VisualStringsInput = Partial<VisualStrings>;

/** Fill a partial override to the whole key set. */
export function mergeStrings(custom: VisualStringsInput | undefined): VisualStrings {
	return custom ? { ...DEFAULT_VISUAL_STRINGS, ...custom } : DEFAULT_VISUAL_STRINGS;
}

const KEY = Symbol('qm.wording');

/**
 * Everything the surface says, as the tree reads it. Getters rather than values,
 * so a consumer swapping locale mid-session re-renders rather than freezing the
 * wording at mount. The two seams travel together because a product needs both or
 * neither: wording it cannot apply to the diagnostics beside it is half a
 * translation.
 */
export interface Wording {
	readonly strings: VisualStrings;
	readonly formatDiagnostic: FormatDiagnostic | undefined;
}

export function setWording(channel: Wording): void {
	setContext(KEY, channel);
}

/**
 * The wording for a component under a mounted editor. Falls to the package's
 * English off-tree, so a component rendered outside the editor (a test, a consumer
 * composing one directly) still has every key.
 */
export function wording(): Wording {
	return (
		getContext<Wording>(KEY) ?? { strings: DEFAULT_VISUAL_STRINGS, formatDiagnostic: undefined }
	);
}

/** A diagnostic's displayed text: the consumer's formatter, else the package's wording for
 *  a refused write or a validation code whose `args` carry what it needs, else its message. The last arm is
 *  permanent, not a courtesy ({@link FormatDiagnostic}). */
export function diagnosticText(
	d: Diagnostic,
	format: FormatDiagnostic | undefined,
	strings?: VisualStrings
): string {
	return (format ? format(d) : undefined) ?? (strings && builtIn(d, strings)) ?? d.message;
}

/** A value that is not `expected`, by the number it holds where it holds one, and what beside it
 *  is to be left out. */
function misTyped(expected: string, value: string | undefined, strings: VisualStrings): string {
	const numeric = expected === 'number' || expected === 'integer';
	const held = numeric ? numberWithin(value ?? '', expected === 'integer') : undefined;
	if (!held) return strings.diagTypeMismatch(expected);
	return held.extra === ','
		? strings.diagNumberComma(held.plain)
		: strings.diagNumberExtra(held.plain, held.extra);
}

/** A value that is not a date, by what is wrong with it where it spells one. */
function misDated(format: string, value: string | undefined, strings: VisualStrings): string {
	const [, date, time] = /^(\d{4}-\d\d-\d\d)(T.*)?$/.exec(value ?? '') ?? [];
	if (date && format.startsWith('date')) {
		if (format === 'datetime' && !time) return strings.diagNoTime;
		if (!dayExists(date)) return strings.diagNoSuchDate;
	}
	return strings.diagFormatViolation(format);
}

function builtIn(d: Diagnostic, strings: VisualStrings): string | undefined {
	const args = (d.args ?? {}) as Record<string, unknown>;
	const str = (k: string): string | undefined =>
		typeof args[k] === 'string' ? (args[k] as string) : undefined;
	const num = (k: string): number | undefined =>
		typeof args[k] === 'number' ? (args[k] as number) : undefined;
	switch (d.code) {
		case 'validation::type_mismatch': {
			const expected = str('expected');
			if (!expected) return undefined;
			return misTyped(expected, str('sourceToken')?.replace(/^"|"$/g, ''), strings);
		}
		case 'validation::enum_violation': {
			if (args.open) return strings.diagNoTitle;
			const value = str('value');
			return value ? strings.diagNotAChoice(humanize(value)) : strings.diagRefused;
		}
		case 'validation::not_single_line':
		case 'edit::field_not_single_line':
			return strings.diagOneLine;
		case 'validation::not_plain':
			return strings.diagFormatting;
		case 'validation::not_lines':
		case 'validation::held_stored':
			return strings.diagRefused;
		case 'bibliography::invalid_entry': {
			const line = num('line');
			return line === undefined ? undefined : strings.diagEntryLeftOut(str('key'), line);
		}
		case 'validation::format_violation': {
			const format = str('format');
			return format ? misDated(format, str('value'), strings) : undefined;
		}
		case 'validation::out_of_range': {
			const [min, max] = [num('min'), num('max')];
			return min === undefined && max === undefined ? undefined : strings.diagOutOfRange(min, max);
		}
		case 'edit::field_coercion_failed':
			switch (args.target) {
				case 'date':
				case 'datetime':
					return misDated(args.target, str('value'), strings);
				case 'boolean':
				case 'integer':
				case 'number':
					return misTyped(args.target, str('value'), strings);
			}
			return strings.diagRefused;
		default:
			return d.code?.startsWith('edit::') ? strings.diagRefused : undefined;
	}
}
