// The prose leaf: `createField`. One content field, one PM view wired to
// the WASM edit surface.
//
// `dispatchTransaction` applies the transaction optimistically, lowers it to a `Change` (one
// splice against the last write's hash for a text edit inside one block, or `replace` for a field
// not yet at content rest, which has nothing to change), commits via `doc.apply` (a `text` leaf's
// whole text through the typed writer), then fires `onChange` if it committed and `onCaretMove`.
// A throw keeps the optimistic PM state and reports through `onError`.
// An external change re-hydrates through `applyExternal`, gated by `reconcile` except where the
// hold it re-evaluates flips.
import { gapCursor } from 'prosemirror-gapcursor';
import { history, isHistoryTransaction, redo, undo } from 'prosemirror-history';
import type { StepMap } from 'prosemirror-transform';
import { keymap } from 'prosemirror-keymap';
import { Fragment, Slice, type Node as PMNode, type Schema } from 'prosemirror-model';
import {
	EditorState,
	NodeSelection,
	Plugin,
	PluginKey,
	Selection,
	TextSelection,
	type Command,
	type Transaction
} from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { lineClearance, revealProps } from './reveal.js';
import type {
	Document,
	DocumentReader,
	DocumentWriter,
	Change,
	Content,
	Addr,
	Quill,
	Receipt
} from '@quillmark/wasm';
import { core } from '../lifecycle.js';
import { tooltips } from '../tooltip.js';
import type { EditorErrorHandler } from '../errors.js';
import { reportError, errorMessage } from '../errors.js';
import { decode, fitsLeaf } from './decode.js';
import {
	offsetToPM,
	pmToOffset,
	buildLineIndex,
	lineIndexOf,
	mapThroughDelta,
	type Delta,
	type LineIndex
} from './positions.js';
import { landedAsSent, lower, pmToContent, scanContent, scanDoc, spliceOf } from './encode.js';
import { capPlugin, type TextCap } from './cap.js';
import { islandPastePlugin, sliceText } from './islands.js';
import { atomKeymap } from './atoms.js';
import {
	DEFAULT_FIGURE_STRINGS,
	figureChromePlugin,
	figureView,
	type FigureStrings
} from './figure-chrome.js';
import { atomPlugin, type AtomStrings } from './inline-atoms.js';
import { figurePlugin } from './figure.js';
import { isImage } from './figure-shape.js';
import { labelPlugin } from './labels.js';
import { anchorsFromContent, type AnchorPos } from './marks.js';
import { contentEqual, createReconciler, type Reconciler } from './reconcile.js';
import { holdRule, inputRulesPlugin, undoRuleKeymap } from './inputrules.js';
import { linebreakPlugin } from './breaks.js';
import { bodyKeymap, holdsTab } from './keymap.js';
import { DEFAULT_LEAVE_STRINGS, leavePlugin, type LeaveStrings } from './leave.js';
import { nativeFormatPlugin } from './native-format.js';
import { FIELD_KEYS, leafBaseKeymap, markKeymap } from './shortcuts.js';
import { remoteKey } from './remote.js';
import {
	renameBlocks,
	reviewLayer,
	type ReviewAction,
	type ReviewReport,
	type TextReview
} from './review.js';
import { valueDiffPlugin, valueSpans, type ValueProposal, type ValueState } from './value-diff.js';
import { reviewCaretPlugin } from './review-caret.js';
import {
	blockSchema,
	holdsIslands,
	isBlockSchema,
	isInlineSchema,
	isParagraphsSchema,
	leafSchema
} from './schema.js';
import { linkPastePlugin } from './link-paste.js';
import { dragMovePlugin } from './drag-move.js';
import { linePastePlugin } from './line-paste.js';
import { listPastePlugin } from './list-paste.js';
import { markdownPastePlugin } from './markdown-paste.js';
import { wordPastePlugin } from './word-paste.js';
import { nestingPlugin } from './nesting.js';
import {
	cutKind,
	cutSection,
	joinSection,
	withRoom,
	type KindCut,
	type SectionCut
} from './sections.js';
import { hashPlugin, type HashGhost } from './hash.js';
import {
	focusKind,
	kindMenuUp,
	kindPlugin,
	cardLine,
	pickKind,
	type CardKind,
	type KindMenuState
} from './kinds.js';
import { redoOnly, undoStepPlugin } from './undo.js';
import { tablePastePlugin } from './table-paste.js';
import { tableCopyPlugin } from './table-copy.js';
import { taskPlugin } from './tasks.js';
import { DEFAULT_TABLE_STRINGS, tableNodeView, type TableChromeStrings } from './table-view.js';
import {
	imageAltKeys,
	imageLayout,
	imagePaste,
	inlineIslandView,
	type AttachmentStore,
	type ImageStrings
} from './images.js';
import {
	DEFAULT_REF_STRINGS,
	focusRefRow,
	labelsPast,
	refMarksPlugin,
	refMenuPlugins,
	runRefRow,
	type RefHost,
	type RefMenuState,
	type RefScope,
	type RefStrings
} from './refs.js';
import {
	DEFAULT_SLASH_STRINGS,
	focusSlashItem,
	runSlashItem,
	slashPlugin,
	type SlashState,
	type SlashStrings
} from './slash.js';

/** A text changed in place: the write's receipt, and the text either side of it. */
export interface Changed {
	receipt: Receipt;
	before: Content;
	value: Content;
}
/** What a leaf's commit wrote: a change to the text its field stores, or the field whole, over
 *  what it stored (`was`), which read as `before`. */
export type Wrote = Changed | { was: unknown; before: Content };

/** Options for {@link createField}. */
export interface CreateFieldOpts {
	doc: Document;
	/**
	 * The schema the leaf reads through: the declared type decides whether a stored string is
	 * markdown or literal text.
	 */
	quill: Quill;
	addr: Addr;
	container: HTMLElement;
	/** Constrained single-textblock schema (a one-line field). */
	inline?: boolean;
	/** A mark-free schema (a `text` field): literal text, no formatting and no
	 *  anchors, in paragraphs and hard breaks or, with `inline`, one textblock. */
	plaintext?: boolean;
	/** A `richtext` field of `shape: lines`: formatted paragraphs and hard breaks, with no
	 *  list, heading, quote, code block or island. */
	paragraphs?: boolean;
	/** The id of the note the caller draws inside `container` for a held leaf →
	 *  `aria-describedby` while it holds. */
	heldNoteId?: string;
	/** The id of the tag the caller draws for a leaf holding its unwritten default →
	 *  `aria-describedby` while it does. */
	defaultNoteId?: string;
	/**
	 * Fired when the leaf holds or releases, and at mount when it mounts held. A one-line or `text`
	 * leaf is held over a value its schema cannot hold (`fitsLeaf`): the decode would join lines
	 * and drop containers and islands. Any leaf is held over what is read and not edited: a font
	 * family, an island of a type this build does not know. A held leaf draws on the block schema,
	 * read-only, and commits nothing. Judged on each mount and re-hydrate ({@link
	 * FieldController.applyExternal}).
	 */
	onHold?(held: boolean): void;
	/** Suppress the markdown-shorthand input rules. */
	noInputRules?: boolean;
	/** Enter in a `# ` line just typed: true where the caller starts a card there, and the leaf
	 *  then edits nothing. Absent or false leaves the line a heading (`hash.ts`). */
	onSection?(cut: SectionCut): boolean;
	/** The kind {@link onSection} starts, where it starts one. */
	sectionKind?(): string | undefined;
	/** The kinds of card `#` at the head of a paragraph offers, read live. Beside {@link onKinds} it
	 *  mounts the menu (`kinds.ts`). */
	cardKinds?: () => readonly CardKind[];
	/** The `#` menu's live state, or `undefined` when it is closed. */
	onKinds?(state: KindMenuState | undefined): void;
	/** A kind picked off the menu: the caller starts a card of it, and the leaf edits nothing. */
	onKind?(kind: string, cut: KindCut): boolean;
	/**
	 * The island chrome's wording, read live so a locale swap re-renders. Absent leaves the
	 * package's English.
	 */
	tableStrings?: () => TableChromeStrings;
	/**
	 * The slash menu's live state, or `undefined` when it is closed: the channel the chrome draws
	 * from (`visual/TriggerMenu.svelte`). Its presence is what mounts the menu, so the keys never
	 * claim Enter, Escape and the arrows with nothing on screen. A constrained inline leaf never
	 * has one.
	 */
	onSlash?(state: SlashState | undefined): void;
	/** The slash surface's wording, read per decoration pass; read only beside {@link onSlash}. */
	slashStrings?: () => SlashStrings;
	/** Where the document's images live: with one, an image island draws its picture and a
	 *  pasted PNG or JPEG lands as one (`images.ts`). */
	attachments?: AttachmentStore;
	/** The image chrome's wording, read as it is drawn. Absent leaves the package's English. */
	imageStrings?: () => ImageStrings;
	/** The equation and footnote chrome's wording, read as it is drawn. Absent leaves the
	 *  package's English. */
	atomStrings?: () => AtomStrings;
	/** The figure and caption controls' wording, read as they are drawn. Absent leaves the
	 *  package's English. */
	figureStrings?: () => FigureStrings;
	/**
	 * What the leaf's references can name past its own content, and which name nothing, read live
	 * (`refs.ts`): its presence is what draws a reference by its names, and makes a block leaf write
	 * them. {@link FieldController.refreshRefs} redraws after it moves.
	 */
	refs?: () => RefScope;
	/** The reference surface's wording, read as it is drawn; read only beside {@link refs}. */
	refStrings?: () => RefStrings;
	/** The `@` menu's live state, or `undefined` when it is closed: {@link onSlash}'s channel for
	 *  the other menu, from the leaf or from a table cell in it. */
	onRefs?(state: RefMenuState | undefined): void;
	/** The way out's wording, read as it is drawn (`leave.ts`). Absent leaves the package's English. */
	leaveStrings?: () => LeaveStrings;
	/**
	 * Accessible name → `aria-label` on the `contenteditable`, for a leaf nothing else names (an
	 * array element, the card body). A leaf with a field label takes `labelledBy` instead: `for`
	 * cannot reach a `contenteditable`.
	 */
	label?: string;
	/** The field label's own id → `aria-labelledby`, which supersedes `label`. */
	labelledBy?: string;
	/** The parked `description` → `aria-describedby`; announced after the name. */
	describedBy?: string;
	/**
	 * The resolved `default:` where it prints: the content an unset field's leaf holds, marked
	 * `data-default`. Nothing is written until an edit, which commits the whole leaf with the edit
	 * in it. Initial value; {@link FieldController.setFallback} moves it.
	 */
	fallback?: Content;
	/** Ghost text shown on the empty leaf: the `none` an unset optional field prints, or
	 * a body's invitation. The initial value; {@link FieldController.setPlaceholder}
	 * moves it after mount. Empty/absent shows no ghost. */
	placeholder?: string;
	/** The placeholder is an invitation rather than what the field prints, so on a focused empty
	 * line the slash hint stands in its place (`prose.css`). Moves with it
	 * ({@link FieldController.setPlaceholder}). */
	placeholderInvites?: boolean;
	/** The schema's `max:` on the field: a character count no edit takes the leaf past
	 *  (`cap.ts`). */
	cap?: TextCap;
	/** The placeholder goes at the leaf's first edit: the edit answers the leaf, and
	 * emptied it holds an empty answer, which prints empty. Absent, the placeholder
	 * returns whenever the leaf is empty. */
	placeholderUntilEdit?: boolean;
	/** An edit leaving the leaf empty removes the field: an optional cell (`t?`), whose
	 * unanswered `none` is what the empty leaf draws and an empty answer would hide. */
	emptyUnsets?: boolean;
	/** The leaf answered the review item `id`, or an undo took the answer back. A proposal
	 *  taken is written by then. */
	onReview?(id: string, action: ReviewAction): void;
	/** The leaf is writing a taken proposal, and is done: the commit between is the answer's. */
	onReviewWriting?(on: boolean): void;
	/** The review item the caret names, `undefined` once it has left one (`review-caret.ts`). */
	onReviewPoint?(id: string | undefined): void;
	/** What the leaf draws of the review items, on each change: the ids drawn, and the items
	 *  whose anchor the leaf holds that it does not draw, each with why. An item whose anchor
	 *  the leaf does not hold is in neither. */
	onReviewDrawn?(report: ReviewReport): void;
	/** On each draw of a whole proposed value, how it stands against what the leaf holds
	 *  (`value-diff.ts`). */
	onValuePlanned?(id: string, state: ValueState): void;
	onFocus?(addr: Addr): void;
	/** Fired with the new caret offset after an edit or a selection move. */
	onCaretMove?(addr: Addr, pos: number): void;
	/**
	 * Fired after an edit committed to the document: the leaf's change signal. Unlike `onCaretMove`
	 * it does not fire on a bare selection move. Fires for every commit branch and for an anchor
	 * mutation (which changes no text); a commit that failed outright (`commit-lost`) does not fire
	 * it.
	 */
	onChange?(addr: Addr, wrote: Wrote): void;
	/** Off where the surface keeps the history (`visual/history.ts`). */
	history?: boolean;
	/** Recovered failures on the commit path ({@link EditorErrorHandler}). */
	onError?: EditorErrorHandler;
}

/** The prose-leaf handle. */
/** A leaf's open proposals written into a copy of its document, and the way between the two. */
export interface LeafProjection {
	/** The proposals written, in the order the leaf was handed them. */
	ids: readonly string[];
	/** A content offset in the leaf as it stands, as an offset in the projection. */
	toProjection(pos: number): number;
	/** A content offset in the projection, as one in the leaf as it stands, or the proposal
	 *  that adds the block holding it. Inside a stretch a proposal rewrites, the offset is the
	 *  nearest the leaf holds. */
	toLive(pos: number): number | { review: string };
}

export interface FieldController {
	/** The mounted `container`: the leaf's element, for a caller that has to reach the
	 *  DOM the view sits in (the arrival wash, `core/bloom.ts`) rather than re-find it. */
	readonly el: HTMLElement;
	/** Place the caret at content offset `pos` (preview onPick → offsetToPM → here). */
	setCaret(pos: number): void;
	/** Place the caret at the text nearest a viewport point, the point first brought inside
	 *  the editable: a press in the margin around it lands where a press on its edge would. */
	setCaretAt(x: number, y: number): void;
	/** Focus the leaf with all its text selected, so what is typed replaces it. `scroll: false` leaves
	 *  the page where it is, for a caller moving it. */
	selectAll(how?: { scroll?: boolean }): void;
	/** The element of the block the UTF-16 offset `pos` is in. */
	blockAt(pos: number): HTMLElement | undefined;
	/** Put the caret where a line written first goes: at the head of the first line, or on one opened
	 *  over a table, a picture or a display equation the leaf begins with. */
	setCaretFirst(): void;
	/** Where an arrow toward `side` runs out of leaf at the caret, the caret's viewport x;
	 *  `undefined` where the leaf has more on that side. `vertical` is an up or a down. */
	atEdge(side: -1 | 1, vertical: boolean): number | undefined;
	/** Take the caret an arrow toward `side` brings from the leaf before or after: at the near end,
	 *  or on its line under the viewport `x`. */
	arrive(side: -1 | 1, x?: number): void;
	/**
	 * External content change → re-hydrate this leaf (gated by reconcile), and re-evaluate its
	 * hold against the value now stored. Where the hold stands, the difference lands as one
	 * step outside the undo history, so the leaf keeps its own undo and its caret; `delta`, the
	 * change's text delta over what the leaf held, places the caret where the change moved it.
	 */
	applyExternal(delta?: Delta): void;
	/**
	 * Move the empty-leaf ghost after mount (a card retyped to another kind takes its new wording;
	 * a remount would cost the caret). Refreshes the decoration without a transaction, which would
	 * fire `onCaretMove` with no caret move.
	 */
	setPlaceholder(text: string | undefined, invites?: boolean): void;
	/** Move the default an unset leaf holds after mount: a retype or a quill swap
	 *  re-seats an unset leaf on the new kind's default, and leaves a written one be. */
	setFallback(content: Content | undefined): void;
	focus(): void;
	/** The current stored content for this addr (for tests / reconcile). */
	getContent(): Content;
	/** This body with a card's title and body after it, and the offset they start at; nothing is
	 *  written (`sections.ts`). */
	joined(title: Content, body: Content): { content: Content; caret: number };
	/**
	 * Insert an identity anchor `id` over content offsets `[pos, end)`, a point where `end` is
	 * absent. It folds into the plugin's set and commits with the next change. The id is
	 * caller-supplied and must be unique and invariant; a duplicate id is a no-op.
	 */
	insertAnchor(id: string, pos: number, end?: number): void;
	/** Remove the identity anchor `id` (the inverse of {@link insertAnchor}); a no-op if absent. */
	removeAnchor(id: string): void;
	/**
	 * Draw `items` over the leaf, the one named `lit` a step stronger (`review.ts`): each by an
	 * anchor the leaf holds, in the leaf's own flow, with nothing written to the document. A
	 * `text` leaf holds no anchors and draws none.
	 */
	setReview(items: readonly TextReview[], lit?: string): void;
	/** Draw proposed values over the leaf as a word diff, a whole value or each run of one
	 *  answer, or none (`value-diff.ts`). */
	setValueProposals(proposals: readonly ValueProposal[]): void;
	/** The elements the review item `id` draws, in document order; `[]` for one not drawn. */
	reviewElements(id: string): HTMLElement[];
	/** Put the caret in the review item `id` and focus the leaf; false for one not drawn. */
	enterReview(id: string): boolean;
	/** Answer the review item `id` as its button would, moving neither the caret nor the
	 *  focus; false for one not drawn, or a proposal that can no longer be written. */
	answerReview(id: string, action: 'accept' | 'dismiss'): boolean;
	/** Open the review item `id` this leaf dismissed again, reported as `reopen`, whether or
	 *  not the host still lists it. */
	reopenReview(id: string): void;
	/** Undo the leaf's newest step, a taken proposal's, reported as `reopen`. */
	undoReview(): boolean;
	/**
	 * Write every proposal the leaf draws into `target`, a copy of the document the leaf edits,
	 * as their accepts would commit them, dispatching nothing: the leaf, its history and its
	 * document are as they were. `undefined` where the leaf draws none.
	 */
	projectReview(target: Document): LeafProjection | undefined;
	/** Ids of the anchors touching content range `[from, to]`: a selection's anchor state. */
	anchorsInRange(from: number, to: number): string[];
	/**
	 * Move the slash menu's cursor onto the command `name` (a pointer entering an item): the
	 * keyboard cursor and the pointer highlight are one state.
	 */
	slashFocus(name: string): void;
	/** Run the command `name` (a click on its item): the same path Enter takes. A no-op
	 *  with no menu open, which is the state a stale click lands in. */
	slashPick(name: string): void;
	/** The same for the `@` menu's row `id`: the cursor onto it, and its pick. */
	refFocus(id: string): void;
	refPick(id: string): void;
	/** The same for the `#` menu's kind `id`. */
	kindFocus(id: string): void;
	kindPick(id: string): void;
	/** Redraw what the leaf's references say of themselves, their scope having moved. */
	refreshRefs(): void;
	/** The current PM selection as a content `{ from, to }` range (the boundary currency). */
	selectionRange(): { from: number; to: number };
	destroy(): void;
}

/** Two presses this close are one double press. */
export const DOUBLE_TAP_MS = 500;

/** When each selection the editor made was made. */
const offered = new WeakMap<Selection, number>();
/** Whether the editor made `selection` to be typed over ({@link FieldController.selectAll}), and the
 *  writer has not touched it. */
export const isOffered = (selection: Selection): boolean => offered.has(selection);
/** Whether a press now is the second of the double press that made `selection`. */
export const justOffered = (selection: Selection): boolean =>
	performance.now() - (offered.get(selection) ?? -Infinity) < DOUBLE_TAP_MS;

/**
 * The ProseMirror handles a chrome surface reaches a mounted leaf through; not part of {@link
 * FieldController}. The format popover needs both: `view` names the leaf's own document,
 * `focusedView` acts wherever the caret is, which inside a table island is a nested cell view
 * (`table-view.ts`). Their differing is what tells the popover to withhold its `anchor` button: a
 * cell is not in the field's coordinate space.
 */
export interface LeafViews {
	view: EditorView;
	focusedView(): EditorView;
	/** Every view nested inside this leaf, in mount order: one per table cell. */
	nestedViews(): EditorView[];
}

const anchorKey = new PluginKey<AnchorState>('quill-anchors');

/**
 * An anchor mutation carried on a transaction's `anchorKey` meta, folded into the plugin's set so
 * the next commit lands it with the change. Positions are PM positions.
 */
type AnchorEdit =
	| { op: 'add'; id: string; start: number; end: number }
	| { op: 'remove'; id: string }
	| { op: 'reset'; anchors: AnchorPos[] };

/**
 * An anchor a deletion swallowed, held until the undo that puts its text back: where the deletion
 * landed, how much of the deleted slice stood before and after the anchor, and the anchor's own
 * length, so only a history step that re-inserts that slice whole restores it. A ghost a later
 * deletion swallows is wrapped the same way (`inner`), and the undo of that deletion unwraps it.
 */
interface Ghost {
	id: string;
	at: number;
	lead: number;
	len: number;
	trail: number;
	inner?: Ghost;
}

/** The plugin's state: the anchors the leaf holds, and the ghosts of ranges deletions swallowed.
 *  History keeps 100 events, so ghosts past that many are the oldest and go. */
interface AnchorState {
	anchors: AnchorPos[];
	ghosts: Ghost[];
}
const GHOSTS = 100;

/**
 * Plugin-held anchors (PM coords), mapped through every edit's `StepMap` and mutated by an {@link
 * AnchorEdit} meta. The store's rule, so the commit has nothing to reconcile: a range keeps its
 * edges, text typed at either landing outside it, and a point stays left of text typed at it. A
 * range whose text is wholly deleted goes, and comes back with its text when history puts the
 * deleted slice back ({@link Ghost}); a point never goes. An anchor in a block a transaction moves,
 * deleting it in one step and inserting it in a later one, goes with the block ({@link landing}). A range draws as a span carrying
 * `data-qm-anchor`, its id, for a host to style and measure; a point draws nothing.
 */
function anchorPlugin(seed: AnchorPos[]): Plugin<AnchorState> {
	return new Plugin<AnchorState>({
		key: anchorKey,
		state: {
			init: () => ({ anchors: seed, ghosts: [] }),
			apply: (tr, held) => {
				let { anchors, ghosts } = held;
				if (tr.docChanged) {
					const undoing = isHistoryTransaction(tr);
					const landed: AnchorPos[][] = tr.steps.map(() => []);
					tr.mapping.maps.forEach((map, i) => {
						const staying = anchors.filter((a) => {
							const to = landing(tr, i, a);
							if (to) landed[to.step]!.push(to.anchor);
							return !to;
						});
						({ anchors, ghosts } = mapAnchors(map, staying, ghosts, undoing));
						anchors.push(...landed[i]!);
					});
				}
				const edit = tr.getMeta(anchorKey) as AnchorEdit | undefined;
				// An id stands once: one placed again is not also brought back by an undo.
				const placed = (ids: string[]) => ghosts.filter((g) => !ids.includes(g.id));
				if (edit?.op === 'add') {
					anchors = [...anchors, { id: edit.id, start: edit.start, end: edit.end }];
					ghosts = placed([edit.id]);
				} else if (edit?.op === 'remove') {
					anchors = anchors.filter((a) => a.id !== edit.id);
					ghosts = ghosts.filter((g) => g.id !== edit.id);
				} else if (edit?.op === 'reset') {
					anchors = edit.anchors;
					ghosts = placed(anchors.map((a) => a.id));
				}
				return { anchors, ghosts: ghosts.slice(-GHOSTS) };
			}
		},
		props: {
			decorations: (state) => {
				const ranged = anchorKey.getState(state)?.anchors.filter((a) => a.end > a.start) ?? [];
				return ranged.length
					? DecorationSet.create(
							state.doc,
							ranged.map((a) =>
								Decoration.inline(a.start, a.end, { 'data-qm-anchor': a.id }, { id: a.id })
							)
						)
					: DecorationSet.empty;
			}
		}
	});
}

/** The replaced range of `map` holding `[from, to]`, where one does. */
function rangeOf(
	map: StepMap,
	from: number,
	to: number
): { oldStart: number; oldEnd: number; newStart: number; newEnd: number } | undefined {
	let hit: { oldStart: number; oldEnd: number; newStart: number; newEnd: number } | undefined;
	map.forEach((oldStart, oldEnd, newStart, newEnd) => {
		if (!hit && oldStart <= from && to <= oldEnd) hit = { oldStart, oldEnd, newStart, newEnd };
	});
	return hit;
}

/** The textblocks wholly inside `[from, to]` of `doc` that read as `block` does, by position. */
function twins(doc: PMNode, from: number, to: number, block: PMNode): number[] {
	const out: number[] = [];
	doc.nodesBetween(from, to, (node, pos) => {
		if (!node.isTextblock) return true;
		const inside = from <= pos && pos + node.nodeSize <= to;
		if (inside && node.type === block.type && node.content.eq(block.content)) out.push(pos);
		return false;
	});
	return out;
}

/**
 * Where the anchor `a`, standing before step `i` of `tr`, lands where that step deletes the blocks
 * its ends stand in and a later one inserts them: the later step, and the anchor after it. A block
 * is known by its type and content, and of several alike by its place among them, since an undo's
 * steps carry the block as it was before the store named it. `undefined` for one that moves nowhere.
 */
function landing(
	tr: Transaction,
	i: number,
	a: AnchorPos
): { step: number; anchor: AnchorPos } | undefined {
	const maps = tr.mapping.maps;
	const cut = i + 1 < maps.length && rangeOf(maps[i]!, a.start, a.end);
	if (!cut) return undefined;
	const { oldStart, oldEnd } = cut;
	const doc = tr.docs[i]!;
	for (let step = i + 1; step < maps.length; step++) {
		const after = tr.docs[step + 1] ?? tr.doc;
		let anchor: AnchorPos | undefined;
		maps[step]!.forEach((_from, _to, newStart, newEnd) => {
			const at = (pos: number): number | undefined => {
				const $pos = doc.resolve(pos);
				if (!$pos.parent.isTextblock) return undefined;
				const nth = twins(doc, oldStart, oldEnd, $pos.parent).indexOf($pos.before());
				const to = nth < 0 ? undefined : twins(after, newStart, newEnd, $pos.parent)[nth];
				return to === undefined ? undefined : to + 1 + $pos.parentOffset;
			};
			const start = at(a.start);
			const end = a.end === a.start ? start : at(a.end);
			if (!anchor && start !== undefined && end !== undefined && start <= end)
				anchor = { id: a.id, start, end };
		});
		if (anchor) return { step, anchor };
	}
	return undefined;
}

/** One step's map over the anchors and ghosts: a range the step deletes whole becomes a ghost,
 *  and under a history step a ghost whose slice comes back whole becomes its anchor again. */
function mapAnchors(
	map: StepMap,
	anchors: AnchorPos[],
	ghosts: Ghost[],
	undoing: boolean
): AnchorState {
	const nextAnchors: AnchorPos[] = [];
	const nextGhosts: Ghost[] = [];
	for (const g of ghosts) {
		const range = rangeOf(map, g.at, g.at);
		if (!range) {
			nextGhosts.push({ ...g, at: map.map(g.at, -1) });
			continue;
		}
		const { oldStart, oldEnd, newStart, newEnd } = range;
		if (undoing && newEnd - newStart === g.lead + g.len + g.trail) {
			if (g.inner) nextGhosts.push({ ...g.inner, at: newStart + g.lead });
			else nextAnchors.push({ id: g.id, start: newStart + g.lead, end: newStart + g.lead + g.len });
			continue;
		}
		if (oldEnd === oldStart) {
			nextGhosts.push({ ...g, at: map.map(g.at, -1) });
			continue;
		}
		nextGhosts.push({
			id: g.id,
			at: newStart,
			lead: g.at - oldStart,
			len: 0,
			trail: oldEnd - g.at,
			inner: g
		});
	}
	for (const a of anchors) {
		if (a.start === a.end) {
			const at = map.map(a.start, -1);
			nextAnchors.push({ id: a.id, start: at, end: at });
			continue;
		}
		const start = map.map(a.start, 1);
		const end = map.map(a.end, -1);
		if (start < end) {
			nextAnchors.push({ id: a.id, start, end });
			continue;
		}
		const range = rangeOf(map, a.start, a.end);
		nextGhosts.push(
			range
				? {
						id: a.id,
						at: range.newStart,
						lead: a.start - range.oldStart,
						len: a.end - a.start,
						trail: range.oldEnd - a.end
					}
				: { id: a.id, at: start, lead: 0, len: a.end - a.start, trail: 0 }
		);
	}
	return { anchors: nextAnchors, ghosts: nextGhosts };
}

/** An anchor in content offsets at its PM positions over `index`. */
function toPM(index: LineIndex, a: AnchorPos): AnchorPos {
	return { id: a.id, start: offsetToPM(index, a.start), end: offsetToPM(index, a.end) };
}

/**
 * Read the leaf's `Content` for `addr` through `reader.getContent` (INVARIANTS §"A content field is read through the schema"): the body when
 * `addr.field` is absent. Bound by the declared type rather than a verbatim read, since a string a
 * markdown parse left means markdown for `richtext` and literal text for `text`; reading one as the
 * other eats every `*` the author typed. An absent field (a default-only richtext field before its
 * first edit) reads `undefined` and decodes empty; the first edit overwrites it. Only an
 * out-of-range `addr.card` throws, unreachable since a removed card unmounts its keyed leaf.
 */
function readLeaf(reader: DocumentReader, addr: Addr): Content {
	return reader.getContent(addr) ?? emptyContent();
}

/** `addr` as a content write takes it: a card named by its `$id`, which a write requires. */
function writeAddr(doc: Document, addr: Addr): Addr {
	if (typeof addr.card !== 'number') return addr;
	return { ...addr, card: doc.cardId(addr.card) };
}

/** The canonical empty `Content`: one empty `para` block. */
export function emptyContent(): Content {
	return { text: '', blocks: [{ id: 'b0', kind: 'para' }] };
}

/** Whether `rt` is the empty leaf: {@link emptyContent}, nothing typed and no shape left. */
export function isEmptyContent(rt: Content): boolean {
	return contentEqual(rt, emptyContent());
}

/**
 * Whether a change may commit here: the stored value is a `Content` object, so `apply` changes
 * exactly what PM shows. The other rest forms take `replace`: an unset field has nothing to change,
 * and an authored string carries no anchors to pay. A body always rests as `Content`; a `text` leaf
 * commits through the writer ({@link createField}).
 */
function changeCommittable(doc: Document, addr: Addr): boolean {
	const stored = doc.getStored(addr);
	return stored !== null && typeof stored === 'object';
}

/**
 * The `contenteditable`'s role and naming attributes, shared with `ProseValue`. A `div` takes no
 * name without a role, so every leaf states itself a textbox, one-line or not by `multiline`.
 * `aria-labelledby` supersedes `aria-label`. A leaf on a schema of paragraphs and hard breaks
 * alone carries `data-qm-lines`, which sets its paragraphs single spaced (`prose.css`). A
 * one-line leaf and a leaf of lines take their direction from their text (`dir="auto"`). A
 * block leaf keeps the page's: its first letter would turn every list, quote and table in it,
 * and a quote's rule and a table's resize are drawn left to right.
 */
export function proseAttributes(
	opts: { label?: string; labelledBy?: string; describedBy?: string },
	multiline: boolean,
	lines = false
): Record<string, string> {
	const attrs: Record<string, string> = { role: 'textbox', 'aria-multiline': String(multiline) };
	if (lines) attrs['data-qm-lines'] = '';
	if (!multiline || lines) attrs.dir = 'auto';
	if (opts.labelledBy) attrs['aria-labelledby'] = opts.labelledBy;
	else if (opts.label) attrs['aria-label'] = opts.label;
	if (opts.describedBy) attrs['aria-describedby'] = opts.describedBy;
	return attrs;
}

/** A held leaf's attributes, described by its note as well. A held leaf draws its structure
 *  in the block schema, and a non-editable view is no tab stop, so it states both itself. */
export function heldAttributes(
	opts: { label?: string; labelledBy?: string; describedBy?: string },
	noteId: string | undefined
): Record<string, string> {
	const describedBy = [opts.describedBy, noteId].filter(Boolean).join(' ') || undefined;
	return {
		...proseAttributes({ ...opts, describedBy }, true),
		'aria-readonly': 'true',
		tabindex: '0'
	};
}

const offsets = (anchors: readonly AnchorPos[], index: LineIndex): AnchorPos[] =>
	anchors.map((a) => ({
		id: a.id,
		start: pmToOffset(index, a.start),
		end: pmToOffset(index, a.end)
	}));

/** A plain leaf's value as the literal text its `text` field takes: a paragraph break a blank
 *  line and a hard break a lone `\n`, as the engine spells a `codec: "plain"` value. */
function literalOf(rt: Content): string {
	return core().exportMarkdown({ ...rt, codec: 'plain' }) as string;
}

export function createField(opts: CreateFieldOpts): FieldController {
	const { doc, addr, container } = opts;
	const inline = !!opts.inline;
	const plaintext = !!opts.plaintext;
	// The declared type picks the schema; `plaintext` suppresses every mark (`schema.ts`).
	const paragraphs = !!opts.paragraphs;
	const schema: Schema = leafSchema({ plaintext, inline, paragraphs });
	const block = isBlockSchema(schema);
	// Bound once: the reader reads live, so every read sees the commit before it.
	const reader: DocumentReader = opts.quill.reader(doc);
	const writer: DocumentWriter = opts.quill.writer(doc);

	let fallback = opts.fallback;
	/** What the leaf holds: the stored content, else the default an unset field shows. */
	const shown = (): Content => reader.getContent(addr) ?? fallback ?? emptyContent();
	/** Whether the leaf holds a default nobody has written: the `data-default` mark. */
	const unwritten = (): boolean => !!fallback && doc.getStored(addr) == null;
	let defaulted = unwritten();
	/** The document the leaf last held as its unwritten default, which an undo can return to. */
	let unwrittenDoc: PMNode | undefined;

	// `known` is the codec's view of what the leaf holds: kept in sync after every
	// own-edit so `reconcile` can tell an external change from the field's own.
	const reconciler: Reconciler = createReconciler(shown());
	/** The hash of the field's content as `reconciler.last` was read or written: the base a splice
	 *  commits against. */
	let base = readBase();
	function readBase(): string | undefined {
		return changeCommittable(doc, addr) ? doc.hash(addr) : undefined;
	}

	let index: LineIndex; // rebuilt on every structural change
	let view: EditorView;
	// The ghost's live cell: the ghost plugin reads it per pass, so moving it is an
	// assignment plus a re-render rather than a rebuilt plugin stack.
	let placeholderText = opts.placeholder;
	let placeholderInvites = opts.placeholderInvites ?? false;

	// The views nested inside this leaf, one per table cell (`table-view.ts`): chrome asks the leaf
	// which view holds the caret.
	const nested = new Set<EditorView>();

	// The review layer's live cells: the items and the lit one move by assignment and a re-render.
	let reviewItems: readonly TextReview[] = [];
	let reviewLit: string | undefined;
	const parsed = new Map<string, PMNode | undefined>();
	const review = plaintext
		? undefined
		: reviewLayer({
				items: () => reviewItems,
				lit: () => reviewLit,
				parse: (markdown) => {
					if (!parsed.has(markdown)) {
						let node: PMNode | undefined;
						try {
							const shape = paragraphs && !inline ? 'lines' : undefined;
							node = decode(core().importMarkdown(markdown, shape).content, schema);
						} catch {
							node = undefined;
						}
						parsed.set(markdown, node);
					}
					return parsed.get(markdown);
				},
				act: (id, action) => opts.onReview?.(id, action),
				writing: (on) => opts.onReviewWriting?.(on),
				drew: (report) => opts.onReviewDrawn?.(report)
			});

	let valueProposals: readonly ValueProposal[] = [];
	const valueDiff = valueDiffPlugin(
		() => valueProposals,
		(id, state) => opts.onValuePlanned?.(id, state)
	);
	const reviewCaret = reviewCaretPlugin({
		spans: (state) => [...(review?.spans(state) ?? []), ...valueSpans(state, valueProposals)],
		entered: (state) => review?.entered(state),
		litHere: () =>
			valueProposals.some((p) => p.lit) ||
			(reviewLit !== undefined && reviewItems.some((item) => item.id === reviewLit)),
		point: (id) => opts.onReviewPoint?.(id)
	});

	// The menu's report channel; the vocabulary is the codec's own constant (`slash.ts`).
	const slash = block ? opts.onSlash : undefined;
	const kinds = block && opts.onKinds ? opts.cardKinds : undefined;

	const refs: Omit<RefHost, 'leaf'> | undefined =
		holdsIslands(schema) && opts.refs
			? {
					scope: opts.refs,
					strings: opts.refStrings ?? (() => DEFAULT_REF_STRINGS),
					cells: () => nested
				}
			: undefined;
	/** The view the open `@` menu is over: the leaf's, or a table cell's. */
	let referring: EditorView | undefined;
	const onRefs =
		block && refs
			? (next: RefMenuState | undefined, from: EditorView) => {
					// A cell going away closes its own menu and no other's.
					if (!next && referring !== from) return;
					referring = next && from;
					opts.onRefs?.(next);
				}
			: undefined;

	// Judged of the value being mounted rather than read off a diagnostic: a routed set
	// can predate the value it arrives with, and `validation::not_plain` stands in for
	// `not_single_line` on a one-line `text` field.
	const holds = (rt: Content): boolean =>
		!fitsLeaf(rt, { inline, plaintext, paragraphs, islands: true });
	let held = holds(reconciler.last);
	const lines = isParagraphsSchema(schema);
	const named = proseAttributes(opts, !inline, lines);
	const defaultNamed = {
		...proseAttributes(
			{
				...opts,
				describedBy: [opts.describedBy, opts.defaultNoteId].filter(Boolean).join(' ') || undefined
			},
			!inline,
			lines
		),
		'data-default': ''
	};
	const heldNamed = heldAttributes(opts, opts.heldNoteId);

	const seeded = buildState(reconciler.last);
	const state = seeded.state;
	index = seeded.index;
	if (defaulted) unwrittenDoc = state.doc;

	const clearance = lineClearance(container);

	// An island's chrome names itself by tip, and a leaf mounted outside the editor has no shell
	// that serves them.
	const root = block ? container.closest<HTMLElement>('[data-qm-root]') : null;
	const releaseTips = root ? tooltips(root) : undefined;

	// Prepended, so what the caller draws inside `container` (a held leaf's note)
	// follows the text it is about.
	view = new EditorView((dom) => container.prepend(dom), {
		state,
		editable: () => !held,
		attributes: () => (held ? heldNamed : defaulted ? defaultNamed : named),
		...revealProps(clearance),
		nodeViews: {
			...(holdsIslands(schema) && {
				island_inline: inlineIslandView(opts.attachments, opts.imageStrings, opts.atomStrings)
			}),
			...(block && {
				figure: figureView,
				island_block: tableNodeView({
					strings: opts.tableStrings ?? (() => DEFAULT_TABLE_STRINGS),
					atomStrings: opts.atomStrings,
					refs,
					onRefs,
					register: (cellView) => {
						nested.add(cellView);
						return () => nested.delete(cellView);
					},
					// A focus event does not bubble, so the leaf's `focus` handler never fires
					// for a cell.
					onCellFocus: () => opts.onFocus?.(addr),
					clearance
				})
			})
		},
		dispatchTransaction: (tr) => {
			const oldRt = reconciler.last;
			const next = view.state.apply(tr);
			// A filtered transaction (`nesting.ts`) leaves the state as it was.
			if (next === view.state) return;
			// A plugin edits after a caret that only moved, so `tr` does not say it all.
			const edited = next.doc !== view.state.doc;
			// An edit takes a held default: the commit below writes the whole leaf, so the
			// mark goes in the same update that draws the edit.
			if (!held && (edited || tr.getMeta(anchorKey))) defaulted = false;
			view.updateState(next); // (a) optimistic
			// One walk per structural change; a selection-only transaction leaves the document, so
			// the index still holds.
			const scan = edited ? scanDoc(next.doc) : undefined;
			if (scan) index = lineIndexOf(scan);

			// Commit a content edit or an anchor mutation; an anchor edit is zero-width
			// (`docChanged` false), so the `anchorKey` meta routes it.
			if (!held && (edited || tr.getMeta(anchorKey))) {
				// (d) the change signal, only for what actually landed.
				const anchors = plaintext ? [] : readAnchors();
				const newRt = scan ? scanContent(scan, anchors) : pmToContent(next.doc, anchors);
				// An undo back to the default the leaf held unwritten takes the write back too.
				const unwrite = !!unwrittenDoc && isHistoryTransaction(tr) && next.doc.eq(unwrittenDoc);
				const wrote = unwrite ? commitUnset() : commitEdit(oldRt, newRt);
				if (wrote) opts.onChange?.(addr, wrote);
				if (unwrite) {
					defaulted = unwritten();
					view.setProps({});
				}
			}
			// The caret, for structural and selection-only changes, reported after the commit.
			if (edited || tr.selectionSet)
				opts.onCaretMove?.(addr, pmToOffset(index, next.selection.head));
		},
		handleDOMEvents: {
			focus: () => {
				opts.onFocus?.(addr);
				return false;
			}
		}
	});

	/**
	 * The state, and the index over the document it was built from (`buildLineIndex` is a whole
	 * walk).
	 */
	function buildState(rt: Content): { state: EditorState; index: LineIndex } {
		if (held) {
			const pmDoc = decode(rt, blockSchema);
			return {
				state: EditorState.create({ doc: pmDoc }),
				index: buildLineIndex(pmDoc)
			};
		}
		const pmDoc: PMNode = decode(rt, schema);
		const anchors = plaintext ? [] : anchorsFromContent(rt);
		// Seed anchor plugin positions in PM coords via a fresh index over pmDoc.
		const seedIndex = buildLineIndex(pmDoc);
		const seededAnchors = anchors.map((a) => toPM(seedIndex, a));
		const kindHost = kinds && {
			kinds,
			start: (now: EditorState, kind: CardKind) => {
				const { $from } = now.selection;
				const bare = now.apply(now.tr.delete($from.start(), $from.pos));
				return (
					opts.onKind?.(kind.id, {
						...cutKind(now, anchorsIn(now), kind),
						literal: pmToContent(bare.doc, anchorsIn(bare)),
						caret: pmToOffset(buildLineIndex(bare.doc), $from.start()),
						picked: true
					}) ?? false
				);
			}
		};
		const onHash = (now: EditorState): boolean => {
			if (now.selection.$from.depth !== 1) return false;
			const literal = pmToContent(now.doc, anchorsIn(now));
			const line = kinds && cardLine(now, kinds());
			if (line) {
				const { $from } = now.selection;
				const roomy = line.kind.body ? withRoom(now) : now;
				const { tr } = roomy;
				const past = $from.parent.textBetween($from.parentOffset, $from.parent.content.size);
				if ($from.parentOffset > line.title && past.trim()) {
					tr.delete($from.pos, $from.pos + past.length - past.trimStart().length);
					tr.split($from.pos);
				}
				tr.setSelection(TextSelection.create(tr.doc, $from.start() + line.title));
				const parted = roomy.apply(tr);
				const cut = cutKind(parted, anchorsIn(parted), { ...line.kind, title: true });
				const caret = pmToOffset(buildLineIndex(now.doc), $from.pos);
				return opts.onKind?.(line.kind.id, { ...cut, literal, caret }) ?? false;
			}
			const roomy = withRoom(now);
			return opts.onSection?.({ ...cutSection(roomy, anchorsIn(roomy)), literal }) ?? false;
		};
		const hashMakes = (now: EditorState): HashGhost | undefined => {
			if (now.selection.$from.depth !== 1 || (kinds && kindMenuUp(now))) return undefined;
			const line = kinds && cardLine(now, kinds());
			if (line) return { rest: line.rest };
			const kind = opts.sectionKind?.();
			return kind ? { kind } : undefined;
		};
		const built = EditorState.create({
			doc: pmDoc,
			plugins: proseLeafPlugins(schema, {
				inline,
				slash,
				slashStrings: opts.slashStrings,
				refs,
				onRefs,
				figureStrings: block ? (opts.figureStrings ?? (() => DEFAULT_FIGURE_STRINGS)) : undefined,
				leaveStrings: opts.leaveStrings,
				noInputRules: opts.noInputRules,
				history: opts.history,
				onHash,
				hashMakes,
				// Always installed, so a leaf that mounts without a ghost can still be
				// given one later; the plugin draws nothing while the text is empty.
				placeholder: () => placeholderText,
				placeholderInvites: () => placeholderInvites,
				placeholderUntilEdit: opts.placeholderUntilEdit,
				cap: opts.cap,
				afterHistory: [
					...(kinds ? [kindPlugin(kindHost!, opts.onKinds!)] : []),
					...(block && opts.attachments
						? [imagePaste(opts.attachments, opts.onError), imageAltKeys(), imageLayout()]
						: []),
					anchorPlugin(seededAnchors),
					...(review ? [review.plugin] : []),
					valueDiff,
					reviewCaret
				]
			})
		});
		return { state: built, index: seedIndex };
	}

	/** Re-read the leaf from the document: the reconciler's own edit, a landed remote replace, or
	 *  a rebuild. */
	function reread(delta: Delta | undefined): void {
		const current = shown();
		const flipped = holds(current) !== held;
		const wasDefaulted = defaulted;
		defaulted = unwritten();
		if (!flipped && !reconciler.shouldRehydrate(current)) {
			// Own edit / no change; a default written as itself changes the mark alone.
			if (defaulted !== wasDefaulted) view.setProps({});
			return;
		}
		if (!flipped && !held && landRemote(current, delta)) {
			reconciler.commit(current);
			if (defaulted !== wasDefaulted) view.setProps({});
			return;
		}
		if (flipped) held = !held;
		const caret = pmToOffset(index, view.state.selection.head);
		const fresh = buildState(current);
		index = fresh.index;
		// Best-effort caret continuity across an external change: keep the offset. Set
		// rather than dispatched, so a leaf the caret is not in reports no caret move.
		const sel = Selection.near(fresh.state.doc.resolve(offsetToPM(index, caret)));
		view.updateState(fresh.state.apply(fresh.state.tr.setSelection(sel)));
		reconciler.commit(current);
		if (flipped) opts.onHold?.(held);
	}

	// (b)+(c): lower the edit to a change and commit, or `replace` a field not yet at content rest.
	// Keeps the optimistic PM on throw. Returns what landed, independent of which branch ran.
	function commitEdit(oldRt: Content, newRt: Content): Wrote | undefined {
		const at = writeAddr(doc, addr);
		if (opts.emptyUnsets && heldAnchors().length === 0 && isEmptyContent(newRt))
			return commitUnset();
		if (plaintext) return commitPlain(literalOf(newRt));
		const spliced = commitSplice(at, oldRt, newRt);
		if (spliced) return { receipt: spliced, before: oldRt, value: reconciler.last };
		base = undefined;
		let was: { was: unknown } | undefined;
		const wrote = (receipt: Receipt): Wrote => {
			reconciler.commit(readLeaf(reader, addr));
			return was ? { ...was, before: oldRt } : { receipt, before: oldRt, value: reconciler.last };
		};
		try {
			if (!changeCommittable(doc, addr)) was = { was: doc.getStored(addr) };
			// Only a field not yet at content rest replaces by choice: neither an absent declared
			// field nor an authored string has anchors to lose (`changeCommittable`).
			const change = was ? undefined : lower(oldRt, newRt);
			if (!was && !change) {
				reconciler.commit(readLeaf(reader, addr));
				return undefined;
			}
			const asked = change && askCore(oldRt, change);
			const receipt = change ? doc.apply(at, change) : doc.replace(at, newRt);
			base = receipt.hash;
			if (asked?.size || change?.steps.some((step) => 'setBlock' in step)) adopt();
			return wrote(receipt);
		} catch (e) {
			// Bound the damage: after a change the store refused, the reconciler re-diffs from stale
			// content and every later edit would re-throw. Replace with the full projection, which
			// carries each anchor where its text survives.
			reportError(opts.onError, {
				code: 'commit-fallback',
				severity: 'error',
				message: `apply refused; replaced the whole field: ${errorMessage(e)}`,
				cause: e
			});
			try {
				return wrote(doc.replace(at, newRt));
			} catch (e2) {
				// Optimistic PM stays; the store is stale for this field from here.
				reportError(opts.onError, {
					code: 'commit-lost',
					severity: 'error',
					message: `replace fallback failed; the stored value is stale while the editor keeps the edit: ${errorMessage(e2)}`,
					cause: e2
				});
				return undefined;
			}
		}
	}

	/**
	 * A text edit inside one block, committed as the one splice it is and against the hash of the
	 * value the reconciler holds, so neither side is read or sent whole. A store written since that
	 * hash refuses the base, and the commit takes the diff path. The receipt where it landed.
	 */
	function commitSplice(at: Addr, oldRt: Content, newRt: Content): Receipt | undefined {
		if (base === undefined) return undefined;
		const change = spliceOf(oldRt, newRt);
		if (!change) return undefined;
		let receipt: Receipt;
		try {
			receipt = doc.apply(at, change, { base });
		} catch {
			return undefined;
		}
		base = receipt.hash;
		reconciler.commit(landedAsSent(receipt.applied, change) ? newRt : readLeaf(reader, addr));
		return receipt;
	}

	/**
	 * Each block id the projection minted for a block the store does not hold, swapped in
	 * `change` for a placeholder the write fills, so the store is the one minter of block ids:
	 * placeholder → projected id.
	 */
	function askCore(oldRt: Content, change: Change): Map<string, string> {
		const held = new Set(oldRt.blocks.map((b) => b.id));
		const asked = new Map<string, string>();
		const named = new Map<string, string>();
		for (const step of change.steps) {
			if (!('splice' in step)) continue;
			for (const b of step.splice.blocks ?? []) {
				if (held.has(b.id)) continue;
				const p = `?${asked.size}`;
				asked.set(p, b.id);
				named.set(b.id, p);
				b.id = p;
			}
		}
		for (const step of change.steps)
			if ('setBlock' in step && named.has(step.setBlock.id))
				step.setBlock.id = named.get(step.setBlock.id)!;
		return asked;
	}

	/** Each block node takes the id the store holds for the block it projects to. */
	function adopt(): void {
		const stored = (readLeaf(reader, addr) as Content).blocks.map((b) => b.id);
		const nodes: { pos: number; key: string; id: unknown }[] = [];
		view.state.doc.descendants((node, pos) => {
			if (node.type.name === 'island_block') {
				nodes.push({ pos, key: 'block', id: node.attrs.block });
				return false;
			}
			if (node.isTextblock || node.type.name === 'horizontal_rule') {
				nodes.push({ pos, key: 'id', id: node.attrs.id });
				return false;
			}
			return true;
		});
		if (nodes.length !== stored.length) return;
		const tr = view.state.tr;
		const renamed: [string, string][] = [];
		nodes.forEach((n, i) => {
			if (n.id === stored[i]) return;
			tr.setNodeAttribute(n.pos, n.key, stored[i]);
			if (typeof n.id !== 'string') return;
			// A split's copy of an id the first half keeps is no rename. A block written above the
			// first takes the first's id, which leaves the block that held it.
			const kept = stored.indexOf(n.id);
			if (kept < 0 || nodes[kept].id !== n.id) renamed.push([n.id, stored[i]]);
		});
		renameBlocks(tr, renamed);
		if (tr.docChanged)
			view.updateState(view.state.apply(holdRule(view.state, tr.setMeta('addToHistory', false))));
	}

	/**
	 * A `text` leaf's commit: its whole text through the typed writer, resting the field as that
	 * literal string. The content-object rest form would emit markdown
	 * (escaped `*`, backslash breaks) and read back changed. A refusal lands nothing and has no
	 * fallback; the next edit writes the whole text again.
	 */
	function commitPlain(text: string): Wrote | undefined {
		try {
			const wrote = { was: doc.getStored(addr), before: reconciler.last };
			const name = addr.field;
			if (name === undefined) throw new Error('a text leaf names a field');
			if (typeof addr.card === 'string') throw new Error('a text leaf names its card by index');
			(addr.card === undefined ? writer : writer.card(addr.card)).set(name, text);
			reconciler.commit(readLeaf(reader, addr));
			return wrote;
		} catch (e) {
			reportError(opts.onError, {
				code: 'commit-lost',
				severity: 'error',
				message: `the typed writer refused the text; the stored value is stale while the editor keeps the edit: ${errorMessage(e)}`,
				cause: e
			});
			return undefined;
		}
	}

	/** An emptied optional leaf's commit: the field removed, back to unanswered. */
	function commitUnset(): Wrote | undefined {
		try {
			const wrote = { was: doc.getStored(addr), before: reconciler.last };
			doc.removeField(addr);
			reconciler.commit(readLeaf(reader, addr));
			return wrote;
		} catch (e) {
			reportError(opts.onError, {
				code: 'commit-lost',
				severity: 'error',
				message: `the field could not be removed; the stored value is stale while the editor keeps the edit: ${errorMessage(e)}`,
				cause: e
			});
			return undefined;
		}
	}

	/**
	 * Land `rt` as one replace over the span where it differs from the leaf, outside history and
	 * past the filters (`remote.ts`), with the anchors reset to the ones `rt` holds. False where
	 * the replace does not fit, which a rebuild answers instead.
	 */
	function landRemote(rt: Content, delta: Delta | undefined): boolean {
		const before = view.state;
		const next = decode(rt, schema);
		const tr = before.tr.setMeta('addToHistory', false).setMeta(remoteKey, true);
		const start = before.doc.content.findDiffStart(next.content);
		let span: [number, number] | undefined;
		try {
			if (start != null) {
				let { a: endA, b: endB } = before.doc.content.findDiffEnd(next.content)!;
				const overlap = start - Math.min(endA, endB);
				if (overlap > 0) {
					endA += overlap;
					endB += overlap;
				}
				tr.replace(start, endA, next.slice(start, endB));
				span = [start, endA];
			}
			if (!tr.doc.eq(next)) return false;
			const after = buildLineIndex(tr.doc);
			const { selection } = before;
			// With no delta to map through, a caret inside the replaced span keeps its offset, as a
			// rebuild keeps it: mapped, it would leave the span, and a span can be wider than what
			// changed where a block's container ids differ from the store's.
			const replaced = !!span && span[0] <= selection.from && selection.to <= span[1];
			if (selection instanceof TextSelection && (delta || replaced)) {
				const at = (pm: number) => {
					const offset = pmToOffset(index, pm);
					return offsetToPM(after, delta ? mapThroughDelta(delta, offset) : offset);
				};
				tr.setSelection(
					TextSelection.between(
						tr.doc.resolve(at(selection.anchor)),
						tr.doc.resolve(at(selection.head))
					)
				);
			}
			if (!plaintext)
				tr.setMeta(anchorKey, {
					op: 'reset',
					anchors: anchorsFromContent(rt).map((a) => toPM(after, a))
				} as AnchorEdit);
			view.updateState(before.apply(tr));
			index = view.state.doc.eq(tr.doc) ? after : buildLineIndex(view.state.doc);
			return true;
		} catch {
			return false;
		}
	}

	/** The anchors the plugin currently holds (PM coords); `[]` before the first apply. */
	const heldAnchors = (): AnchorPos[] => anchorKey.getState(view.state)?.anchors ?? [];

	/** The plugin's anchors as content offsets, against `index` — which `dispatchTransaction`
	 *  rebuilt over the new document before the commit this reads for. */
	function readAnchors(): AnchorPos[] {
		return offsets(heldAnchors(), index);
	}
	/** The anchors of a state the view does not hold. */
	const anchorsIn = (state: EditorState): AnchorPos[] =>
		offsets(anchorKey.getState(state)?.anchors ?? [], buildLineIndex(state.doc));

	const controller: FieldController = {
		el: container,
		setCaret(pos: number): void {
			const pm = offsetToPM(index, pos);
			// `Selection.near`: the mapped position can be non-inline, where a raw TextSelection is
			// invalid.
			const sel = Selection.near(view.state.doc.resolve(pm));
			// Focus first, then the caret, the order a click arrives in: the other way round the
			// arrival ends the follow this call just started. Flagged, since PM focuses with
			// `preventScroll` and an unflagged landing leaves the caret off screen.
			view.focus();
			view.dispatch(view.state.tr.setSelection(sel).scrollIntoView());
		},
		blockAt(pos: number): HTMLElement | undefined {
			let at: Node | null = view.domAtPos(offsetToPM(index, pos)).node;
			while (at && at.parentNode !== view.dom && at !== view.dom) at = at.parentNode;
			return at instanceof HTMLElement && at !== view.dom ? at : undefined;
		},
		selectAll({ scroll = true } = {}): void {
			const { doc } = view.state;
			view.focus();
			const all = TextSelection.between(Selection.atStart(doc).$from, Selection.atEnd(doc).$to);
			offered.set(all, performance.now());
			const tr = view.state.tr.setSelection(all);
			view.dispatch(scroll ? tr.scrollIntoView() : tr);
		},
		setCaretFirst(): void {
			const { doc, schema: s } = view.state;
			const start = Selection.atStart(doc);
			const atom = start.$from.nodeAfter;
			const block =
				!(start instanceof TextSelection) ||
				(start.$from.depth > 1 && start.$from.node(1).type === s.nodes.figure) ||
				atom?.attrs.islandType === 'image' ||
				(atom?.attrs.islandType === 'math' && atom.attrs.props?.display);
			if (inline || held || !block) return controller.setCaret(0);
			view.focus();
			const tr = view.state.tr.insert(0, s.nodes.paragraph!.create());
			view.dispatch(tr.setSelection(TextSelection.create(tr.doc, 1)).scrollIntoView());
		},
		atEdge(side: -1 | 1, vertical: boolean): number | undefined {
			const { selection: sel, doc } = view.state;
			let edge = side > 0 ? sel.$to : sel.$from;
			if (sel instanceof TextSelection) {
				const way = vertical ? (side > 0 ? 'down' : 'up') : side > 0 ? 'right' : 'left';
				if (!sel.empty || !view.endOfTextblock(way)) return undefined;
				edge = doc.resolve(side > 0 ? edge.after() : edge.before());
			}
			if (Selection.findFrom(edge, side)) return undefined;
			return view.coordsAtPos(sel.head).left;
		},
		arrive(side: -1 | 1, x?: number): void {
			const { doc } = view.state;
			let to = side > 0 ? Selection.atStart(doc) : Selection.atEnd(doc);
			if (x !== undefined && to instanceof TextSelection) {
				const { top, bottom } = view.coordsAtPos(to.head);
				const hit = view.posAtCoords({ left: x, top: (top + bottom) / 2 });
				const $hit = hit && doc.resolve(hit.pos);
				if ($hit?.sameParent(to.$head)) to = TextSelection.create(doc, $hit.pos);
			}
			view.focus();
			view.dispatch(view.state.tr.setSelection(to).scrollIntoView());
		},
		setCaretAt(x: number, y: number): void {
			const box = view.dom.getBoundingClientRect();
			const left = Math.min(Math.max(x, box.left + 1), box.right - 1);
			const top = Math.min(Math.max(y, box.top + 1), box.bottom - 1);
			const hit = view.posAtCoords({ left, top });
			const sel = hit
				? Selection.near(view.state.doc.resolve(hit.pos))
				: Selection.atEnd(view.state.doc);
			view.focus();
			view.dispatch(view.state.tr.setSelection(sel).scrollIntoView());
		},
		applyExternal(delta?: Delta): void {
			reread(delta);
			base = readBase();
			unwrittenDoc = defaulted ? view.state.doc : undefined;
		},
		setPlaceholder(text: string | undefined, invites = false): void {
			if (text === placeholderText && invites === placeholderInvites) return;
			placeholderText = text;
			placeholderInvites = invites;
			// `setProps` re-runs the decoration pass against the unchanged state: no
			// transaction, so nothing commits and no caret is reported.
			view.setProps({});
		},
		setFallback(content: Content | undefined): void {
			if (content === fallback || (content && fallback && contentEqual(content, fallback))) return;
			fallback = content;
			controller.applyExternal();
		},
		focus(): void {
			view.focus();
			// The placement rung's reveal: no caret to flag a transaction with, so the trip is the
			// element's, `nearest`, no clearance.
			view.dom.scrollIntoView({ block: 'nearest' });
		},
		getContent(): Content {
			return readLeaf(reader, addr);
		},
		joined(title: Content, body: Content) {
			return joinSection(
				view.state.doc,
				readAnchors(),
				decode(title, schema),
				decode(body, schema),
				anchorsFromContent(body)
			);
		},
		insertAnchor(id: string, pos: number, end: number = pos): void {
			// A text field carries no anchors (§Inline mode), and a held one commits nothing.
			if (plaintext || held) return;
			if (heldAnchors().some((a) => a.id === id)) return; // ids are unique and invariant
			const at = toPM(index, { id, start: Math.min(pos, end), end: Math.max(pos, end) });
			view.dispatch(view.state.tr.setMeta(anchorKey, { op: 'add', ...at } as AnchorEdit));
		},
		removeAnchor(id: string): void {
			if (plaintext) return;
			if (!heldAnchors().some((a) => a.id === id)) return; // absent: nothing to commit
			view.dispatch(view.state.tr.setMeta(anchorKey, { op: 'remove', id } as AnchorEdit));
		},
		setReview(items: readonly TextReview[], lit?: string): void {
			if (!review || (items === reviewItems && lit === reviewLit)) return;
			reviewItems = items;
			reviewLit = lit;
			for (const markdown of parsed.keys())
				if (!items.some((item) => item.after === markdown)) parsed.delete(markdown);
			review.refresh(view);
		},
		setValueProposals(proposals: readonly ValueProposal[]): void {
			const key = (list: readonly ValueProposal[]): string =>
				JSON.stringify(list.map((p) => [p.id, p.lit, p.after, p.before]));
			if (key(proposals) === key(valueProposals)) return;
			valueProposals = proposals;
			view.setProps({});
		},
		reviewElements(id: string): HTMLElement[] {
			return review?.elements(view, id) ?? [];
		},
		answerReview(id: string, action: 'accept' | 'dismiss'): boolean {
			return review?.answer(id, action) ?? false;
		},
		reopenReview(id: string): void {
			review?.reopen(view, id);
		},
		undoReview(): boolean {
			return review?.undo(view) ?? false;
		},
		projectReview(target: Document): LeafProjection | undefined {
			if (!review || held || plaintext) return undefined;
			const projected = review.project(view.state);
			if (!projected) return undefined;
			const { state: next, mapping, added, ids } = projected;
			const scan = scanDoc(next.doc);
			const after = lineIndexOf(scan);
			const anchors = (anchorKey.getState(next)?.anchors ?? []).map((a) => ({
				id: a.id,
				start: pmToOffset(after, a.start),
				end: pmToOffset(after, a.end)
			}));
			const newRt = scanContent(scan, anchors);
			const at = writeAddr(target, addr);
			try {
				if (opts.emptyUnsets && !anchors.length && isEmptyContent(newRt)) target.removeField(addr);
				else if (!changeCommittable(target, addr)) target.replace(at, newRt);
				else {
					const change = lower(reconciler.last, newRt);
					if (change) {
						askCore(reconciler.last, change);
						target.apply(at, change);
					}
				}
			} catch {
				target.replace(at, newRt);
			}
			const back = mapping.invert();
			const live = index;
			return {
				ids,
				toProjection: (pos) => pmToOffset(after, mapping.map(offsetToPM(live, pos))),
				toLive(pos) {
					const pm = offsetToPM(after, pos);
					const adds = added.find((a) => a.from <= pm && pm < a.to);
					return adds ? { review: adds.id } : pmToOffset(live, back.map(pm));
				}
			};
		},
		enterReview(id: string): boolean {
			return review?.enter(view, id) ?? false;
		},
		anchorsInRange(from: number, to: number): string[] {
			return heldAnchors()
				.filter((a) => pmToOffset(index, a.end) >= from && pmToOffset(index, a.start) <= to)
				.map((a) => a.id);
		},
		slashFocus(name: string): void {
			if (slash) focusSlashItem(view, name);
		},
		slashPick(name: string): void {
			if (slash) runSlashItem(view, name);
		},
		refFocus(id: string): void {
			if (referring) focusRefRow(referring, id);
		},
		refPick(id: string): void {
			if (referring) runRefRow(referring, id);
		},
		kindFocus(id: string): void {
			if (kinds) focusKind(view, id);
		},
		kindPick(id: string): void {
			if (kinds) pickKind(view, id);
		},
		refreshRefs(): void {
			if (!refs) return;
			for (const each of [view, ...nested]) each.setProps({});
		},
		selectionRange(): { from: number; to: number } {
			const { from, to } = view.state.selection;
			return {
				from: pmToOffset(index, from),
				to: pmToOffset(index, to)
			};
		},
		destroy(): void {
			releaseTips?.();
			view.destroy();
		}
	};
	// The underlying views, exposed for VisualEditor and tests.
	const handles = controller as FieldController & LeafViews;
	handles.view = view;
	handles.nestedViews = () => [...nested];
	handles.focusedView = () => {
		for (const cellView of nested) if (cellView.hasFocus()) return cellView;
		return view;
	};
	if (held) opts.onHold?.(true);
	return controller;
}

/**
 * The prose-leaf plugin stack, shared by {@link createField} and
 * `ProseValue` so the two never fork the plugin ordering. History first with the step-splitting
 * plugin (`undo.ts`), then `afterHistory` plugins (the addressed leaf's anchor plugin), {@link
 * linebreakPlugin}, the markdown-shorthand input rules and their Backspace, the field keymap over
 * the base keymap, the URL paste that links a selection (`link-paste.ts`), the drag that moves
 * between leaves (`drag-move.ts`), the island pair where the schema holds islands ({@link
 * pastAtomPlugin}, the island paste of `islands.ts`), and last the block leaf's own shapes: the gap
 * cursor, the one-holder labels (`labels.ts`), table paste (`table-paste.ts`), markdown paste (`markdown-paste.ts`) and the task checkbox
 * (`tasks.ts`). A one-line leaf's paste joins its lines (`line-paste.ts`).
 *
 * Mark-shaped plugins read the schema rather than a flag: over a mark-free schema the shorthand
 * rules build nothing, the toggles bind no key and a pasted URL stays text.
 */
export function proseLeafPlugins(
	schema: Schema,
	opts: {
		inline: boolean;
		/** The slash menu's report channel; absent mounts no menu (`keymap.ts`). */
		slash?: (state: SlashState | undefined) => void;
		/** The empty line's hint, read live; drawn only beside `slash`. */
		slashStrings?: () => SlashStrings;
		/** What the leaf's references are drawn and written through, and the `@` menu's report channel,
		 *  absent where the leaf writes none. */
		refs?: RefHost;
		onRefs?: (state: RefMenuState | undefined, view: EditorView) => void;
		/** The figure controls' wording, read live; absent draws none. */
		figureStrings?: () => FigureStrings;
		/** The way out's wording, read live (`leave.ts`); the package's English without it. */
		leaveStrings?: () => LeaveStrings;
		noInputRules?: boolean;
		/** Off where the surface keeps the history (`visual/history.ts`). */
		history?: boolean;
		/** `hashPlugin`'s `start`. */
		onHash?: (state: EditorState) => boolean;
		/** What Enter makes of a `# ` line, by name (`hashPlugin`). */
		hashMakes?: (state: EditorState) => HashGhost | undefined;
		/** Read live: the ghost can move after mount and a re-hydration rebuilds this stack. */
		placeholder?: () => string | undefined;
		/** {@link CreateFieldOpts.placeholderInvites}, read live as the placeholder is. */
		placeholderInvites?: () => boolean;
		/** {@link CreateFieldOpts.placeholderUntilEdit}. */
		placeholderUntilEdit?: boolean;
		/** {@link CreateFieldOpts.cap}. Ahead of every other paste handler, which a paste
		 *  it cuts never reaches. */
		cap?: TextCap;
		afterHistory?: Plugin[];
	}
): Plugin[] {
	const list: Plugin[] = [
		...(opts.history === false ? [] : [history(), undoStepPlugin()]),
		...(opts.cap ? [capPlugin(opts.cap)] : []),
		...(opts.afterHistory ?? []),
		linebreakPlugin()
	];
	// Ahead of the menus and the rules: text it moves is offered to them where it lands.
	if (isBlockSchema(schema)) list.push(figurePlugin());
	if (opts.slash) list.push(slashPlugin(opts.slash, opts.slashStrings));
	if (opts.refs && opts.onRefs) list.push(...refMenuPlugins(opts.refs, opts.onRefs));
	if (opts.refs && holdsIslands(schema)) list.push(refMarksPlugin(opts.refs));
	if (opts.figureStrings) list.push(figureChromePlugin(opts.figureStrings));
	if (!opts.inline && holdsTab(schema))
		list.push(leavePlugin(opts.leaveStrings ?? (() => DEFAULT_LEAVE_STRINGS)));
	if (!opts.noInputRules) {
		if (isBlockSchema(schema)) list.push(hashPlugin(opts.onHash, opts.hashMakes));
		list.push(inputRulesPlugin(schema), undoRuleKeymap());
	}
	if (holdsIslands(schema)) list.push(atomPlugin());
	list.push(keymap(editorKeymap(schema, opts.inline)), nativeFormatPlugin());
	list.push(keymap(leafBaseKeymap));
	if (schema.marks.link) list.push(linkPastePlugin(schema.marks.link));
	list.push(dragMovePlugin());
	if (holdsIslands(schema)) list.push(pastAtomPlugin(), islandPastePlugin());
	// Each answers to something only the block schema holds.
	if (isBlockSchema(schema))
		list.push(
			gapCursor(),
			labelPlugin(() => labelsPast(opts.refs)),
			tablePastePlugin(),
			tableCopyPlugin(),
			markdownPastePlugin(),
			wordPastePlugin(),
			listPastePlugin(),
			taskPlugin(),
			nestingPlugin()
		);
	if (isParagraphsSchema(schema)) list.push(plainClipboardPlugin(schema));
	if (isInlineSchema(schema)) list.push(linePastePlugin());
	if (opts.placeholder) list.push(ghostPlugin(opts));
	return list;
}

/**
 * The clipboard text of a leaf of paragraphs is literal both ways, spelled as the engine spells a `text` value:
 * a lone `\n` a hard break, a blank line a paragraph boundary, and a run of `\n` its pairs as
 * paragraph boundaries, an odd one over a hard break before them. Upstream's defaults split pasted
 * text on any run of newlines and write a copy's breaks as nothing.
 */
function plainClipboardPlugin(schema: Schema): Plugin {
	const { paragraph, hard_break } = schema.nodes;
	const line = (text: string) =>
		paragraph.create(
			null,
			text
				.split('\n')
				.flatMap((part, i) => [
					...(i ? [hard_break.create()] : []),
					...(part ? [schema.text(part)] : [])
				])
		);
	return new Plugin({
		props: {
			clipboardTextParser: (text) => {
				const paragraphs: string[] = [''];
				for (const piece of text.replace(/\r\n?/g, '\n').split(/(\n+)/)) {
					if (!piece.startsWith('\n')) {
						paragraphs[paragraphs.length - 1] += piece;
						continue;
					}
					if (piece.length % 2) paragraphs[paragraphs.length - 1] += '\n';
					for (let k = 0; k < piece.length >> 1; k++) paragraphs.push('');
				}
				return new Slice(Fragment.from(paragraphs.map(line)), 1, 1);
			},
			clipboardTextSerializer: sliceText
		}
	});
}

/**
 * A printable key over a selected atom writes past it: a selection is the subject of the next
 * command, not armed for replacement. A block island takes the empty paragraph after it, or a new
 * one, and so does an image alone in its paragraph, a block to the writer; any other inline one the
 * caret after it. Only a paragraph is reused. PM routes text input over a non-`TextSelection`
 * through `handleTextInput`, so this one prop is the whole of it. Paste keeps replacing, as the
 * gesture that swaps one island for another.
 */
function pastAtomPlugin(): Plugin {
	return new Plugin({
		props: {
			handleTextInput(view, _from, _to, text) {
				const { selection, schema } = view.state;
				if (!text || !(selection instanceof NodeSelection) || !selection.node.isAtom) return false;
				const tr = view.state.tr;
				const { $to } = selection;
				const picture = isImage(selection.node) && $to.parent.childCount === 1;
				const block =
					selection.node.isBlock || (picture && $to.parent.type === schema.nodes.paragraph);
				const at = selection.node.isInline && block ? $to.after() : selection.to;
				const after = tr.doc.resolve(at).nodeAfter;
				if (!block) {
					tr.setSelection(TextSelection.create(tr.doc, at)).insertText(text);
				} else if (after?.type === schema.nodes.paragraph && after.content.size === 0) {
					tr.setSelection(TextSelection.create(tr.doc, at + 1)).insertText(text);
				} else {
					const para = schema.nodes.paragraph.create(null, schema.text(text));
					tr.insert(at, para);
					tr.setSelection(TextSelection.create(tr.doc, at + para.nodeSize - 1));
				}
				view.dispatch(tr.scrollIntoView());
				return true;
			}
		}
	});
}

/**
 * The empty leaf's ghost: a node decoration stamps the sole empty textblock with a class and the
 * ghost text, which `prose.css` draws from the attribute, so the text never enters the document or
 * a `pmToContent` export. Under `placeholderUntilEdit` it is stamped only until the state's first
 * edit. An inline leaf's ghost keeps to one line (`qm-prose-placeholder-line`), and an invitation is
 * marked as one (`qm-prose-placeholder-invite`), which the slash hint takes the place of. The text
 * is read per decoration pass, so moving the ghost is a re-render.
 */
function ghostPlugin(opts: {
	inline: boolean;
	placeholder?: () => string | undefined;
	placeholderInvites?: () => boolean;
	placeholderUntilEdit?: boolean;
}): Plugin<boolean> {
	const key = new PluginKey<boolean>('qm-ghost');
	return new Plugin<boolean>({
		key,
		state: {
			init: () => false,
			apply: (tr, edited) => edited || tr.docChanged
		},
		props: {
			decorations(state) {
				const edited = key.getState(state);
				const text = edited && opts.placeholderUntilEdit ? undefined : opts.placeholder?.();
				if (!text) return null;
				const { doc } = state;
				const first = doc.firstChild;
				const empty =
					doc.childCount === 1 && !!first && first.isTextblock && first.content.size === 0;
				if (!empty) return null;
				const attrs: Record<string, string> = {
					class: [
						'qm-prose-placeholder',
						opts.inline && 'qm-prose-placeholder-line',
						opts.placeholderInvites?.() && 'qm-prose-placeholder-invite'
					]
						.filter(Boolean)
						.join(' ')
				};
				attrs['data-placeholder'] = text;
				return DecorationSet.create(doc, [Decoration.node(0, first.nodeSize, attrs)]);
			}
		}
	});
}

/**
 * The field's keymap: history, mark toggles (bound per mark type the schema declares), and the
 * body's structural keys; Enter suppressed inline.
 *
 * Tab forks on the leaf's role: a one-line or `text` leaf is a form field, Tab unbound so field
 * navigation is open for a shell keymap; a block-schema body
 * takes Tab structurally, a chain each nested surface prepends to (`keymap.ts`).
 */
function editorKeymap(schema: Schema, inline: boolean): Record<string, Command> {
	const map: Record<string, Command> = {
		[FIELD_KEYS.undo]: undo,
		[FIELD_KEYS.redo]: redoOnly(redo),
		[FIELD_KEYS.redoAlt]: redoOnly(redo),
		...markKeymap(schema)
	};
	if (inline) {
		// One textblock only: swallow Enter, and Shift-Enter with it (the schema declares no break
		// node; a declined key is the browser's native `<br>`).
		map['Enter'] = () => true;
		map['Shift-Enter'] = () => true;
		Object.assign(map, atomKeymap(schema));
	} else {
		// Each binding falls through to `baseKeymap` when no link claims the key.
		Object.assign(map, bodyKeymap(schema));
	}
	return map;
}
