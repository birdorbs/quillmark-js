// The VisualEditor's public props and the verbs a mounted one carries, declared once and read by both halves of the
// surface: `VisualEditor` (the door, which re-keys on `doc`) and
// `VisualEditorInner` (the editor, which mounts once per key). A component cannot
// export a type without a module script, and a type imported across the two would
// make the pair circular, so the shape lives beside them instead.
import type { Document, Quill, Addr, Diagnostic, FontFace, PathStep } from '@quillmark/wasm';
import type { DocPath, Landing, Place } from '../core/address.js';
import type { AttachmentStore } from '../core/codec/index.js';
import type { Delta } from '../core/codec/positions.js';
import type { EditorErrorHandler } from '../core/errors.js';
import type { ActiveLeaf, CardId, CardOp, EditorChange } from './signals.js';
import type { FormatDiagnostic, VisualStringsInput } from './strings.js';
import type { ReviewDrawn, ReviewEvent, ReviewItem, ReviewProjection } from './review.js';

export interface VisualEditorProps {
	/**
	 * The document under edit, borrowed: the editor writes to it and never frees it. A new `doc`
	 * remounts every field against it. A new `quill` without a new `doc` re-reads the schema but
	 * leaves the mounted fields committing against the old one, and reports `rebind-ignored`.
	 */
	doc: Document;
	/**
	 * The schema this document is edited against. Borrowed for the surface's lifetime,
	 * whoever handed it over: a quill from `@quillmark/quiver`'s `getQuill` is the
	 * quiver's, shared with every other caller for that ref, and freeing it hands the
	 * next caller a freed handle. A host wanting one of its own mints it from
	 * `.toTree()`. The editor frees nothing it is passed.
	 */
	quill: Quill;
	/**
	 * The active leaf: its canonical `DocPath` and the session key of the card holding
	 * it, which is what a host tracking the active card keeps across a reorder
	 * (`CardId`).
	 *
	 * It fires for a form control as for a prose leaf, which makes it the other half of
	 * the preview bridge: a control has no caret coordinate to report, so
	 * `onActiveLeafChange={preview.endFollow}` is what stops the pane following the leaf
	 * the focus left. Its `field` is what `preview.markField` marks on the page,
	 * and nothing is where it is `unmarked`.
	 */
	onActiveLeafChange?: (active: ActiveLeaf) => void;
	/**
	 * The focus left the editor for somewhere outside it: no leaf is active until the next
	 * `onActiveLeafChange`. `onFocusLeave={() => preview.markField(undefined)}` is what takes
	 * the active field's mark off the page.
	 */
	onFocusLeave?: () => void;
	/**
	 * A caret move in the active leaf, carrying the canonical `DocPath` the
	 * preview also speaks: `onCaretMove={preview.focusPosition}` is the whole
	 * editor→preview bridge, no translation and no `doc.cards` read on the
	 * keystroke path (the editor mints the path off its derived card tree, which
	 * already holds every kind).
	 *
	 * A selection signal, not a change signal: an arrow key fires it and commits
	 * nothing. One keystroke fires `onChange` first and this second, so the edit
	 * has landed by the time the caret names where it is.
	 *
	 * A place, so consecutive duplicates do not arrive: landing the caret where it
	 * already sits reports nothing, and a place left and returned to reports twice.
	 */
	onCaretMove?: (at: Place) => void;
	/** Whether there is an edit to undo and one to redo, on mount and after each change: what a host's own
	 *  buttons draw by, over the verbs `undo` and `redo`. With it set, a removed row raises no
	 *  message of its own; a deleted card's names what went in either case. */
	onHistory?: (can: { canUndo: boolean; canRedo: boolean }) => void;
	/**
	 * Every edit that lands on the document: a prose commit, a scalar/array/object
	 * write, a card operation. The signal a host recompiles off; `source` is what
	 * moved.
	 *
	 * **The lane split is the default, not a tuning exercise.** `'structure'` arrives
	 * once per gesture and recompiles at once; `'prose'` and `'field'` arrive per
	 * keystroke and wait for the burst to settle. Recompiling structure on the debounce
	 * makes a card insert look dropped, and recompiling prose at once compiles the
	 * document on every character.
	 */
	onChange?: (change: EditorChange) => void;
	/**
	 * Failures the editor recovered from: a commit the boundary refused (also
	 * pinned as a diagnostic on its field), a card operation that threw, a
	 * `validate`/`resolve` that threw, a prose commit that fell back. None of them
	 * stop editing; without this hook each is a `console.error` an app cannot
	 * route. Reaches the prose leaves too, so one handler covers the surface.
	 */
	onError?: EditorErrorHandler;
	/**
	 * The fields drawing an error, in the page's order, each time that set changes. An entry the
	 * editor refused never reaches the document, so the page compiles without it, and only this
	 * tells the host that the two differ.
	 */
	onFieldErrors?: (fields: DocPath[]) => void;
	/**
	 * External diagnostics, routed by `.path` and merged with `quill.validate`
	 * and local commit errors. Warnings do not draw. A workspace's `state.diagnostics` is
	 * this list. `session.warnings` is a getter Svelte does not track, so a host that compiles
	 * itself copies it (`[...session.warnings]`) after each update.
	 */
	diagnostics?: Diagnostic[];
	/**
	 * Consumer policy hook: given a field `addr` and an enum option,
	 * return `false` to mark that option unavailable; `enumDisallowed` decides how
	 * the control then draws it. The stored payload is untouched either way: the
	 * schema is unchanged, this is runtime policy. Absent → every schema option is
	 * offered. It reaches a field's own enum control, where `steps` is absent, and an
	 * enum inside the field's object subform, at any depth, where `steps` names the
	 * properties from the field down to it (`['level']` for `classification.level`).
	 * An enum inside a list or matrix cell is offered whole.
	 */
	enumOptionAllowed?: (addr: Addr, value: string, steps?: readonly PathStep[]) => boolean;
	/**
	 * How an `enumOptionAllowed: false` option draws: `'disable'` (the default) greys
	 * it in place, `'hide'` leaves it out of the list. One policy for the surface, not
	 * a per-option verdict, and the selected value is drawn under either (disabled
	 * when refused), so the control always shows what the document says.
	 */
	enumDisallowed?: 'hide' | 'disable';
	/**
	 * The faces a `font_family` mark may set: `await engine.fontFaces(quill)`, over an
	 * engine built with the host's `fonts`. The format popover offers each family, and
	 * the editor registers each face with the page for as long as it is mounted, so a
	 * run draws in the face the preview sets it in. Absent or empty, no family is
	 * offered, and a family the document already sets still edits and can be cleared.
	 */
	fonts?: FontFace[];
	/**
	 * Where the document's images live, keyed by the attachment key a document names. With
	 * one, an `image` field takes a picture and alt text, and an image in prose draws its
	 * picture and lands from a paste. Absent, image authoring is off: an `image` field shows
	 * the key it holds and prose draws an image's tag. The editor keeps no bytes of its own,
	 * and the preview draws what the host passes its session: a host attaches a key `store`
	 * answers to its session (`session.attach(key, bytes)`) before the edit naming it lands.
	 */
	attachments?: AttachmentStore;
	/**
	 * The box beside the editor that the references open over, such as the preview's pane. The
	 * text stays live while they are open. A box that is not drawn, as where a phone shows one
	 * pane at a time, gives its parent's instead. Absent, they open in a modal dialog.
	 */
	beside?: () => HTMLElement | undefined;
	/**
	 * The name the picker shows for a family, keyed by the family the mark saves. A
	 * family missing here shows as itself.
	 */
	fontLabels?: Readonly<Record<string, string>>;
	/**
	 * Every word the surface says, keyed and partial: unset keys take the package's
	 * English. Several are accessible names rather than decoration, so this is what
	 * a product shipping in another language replaces. The empty body's per-card
	 * wording is the `bodyPlaceholder` key here rather than a prop of its own.
	 */
	strings?: VisualStringsInput;
	/**
	 * A boundary `Diagnostic` → the text shown under its field. Returning
	 * `undefined` takes the diagnostic's own message, which is the arm the parse and
	 * render lanes need: their parameters exist only inside that English string.
	 */
	formatDiagnostic?: FormatDiagnostic;
	/**
	 * What someone other than the reader proposes, for the editor to draw where each item sits
	 * ({@link ReviewItem}): a proposal as a word-level edit of its own blocks, a field's proposed
	 * value under its control, a new card as a preview where it would stand, and a removal as a
	 * mark on its card. One change is current while any is open, and the answer card on it is
	 * where a change is answered. Declarative: the host sets the list once and clears it once,
	 * and the editor draws every answer while the list holds the item: an answered item is drawn
	 * no more, and an accepted one is plain text. A card an item names by index is read against
	 * the cards as they stood when the list was set, so the item stays on its card through
	 * `applyCardOps` and the reader's own card edits; an item whose card is gone draws nothing.
	 * The editor keeps no record of the text an accepted item replaced, so a host that offers to
	 * take the whole answer back keeps `doc.toStored()` from before it.
	 */
	review?: readonly ReviewItem[];
	/**
	 * A reader answered an item: the answer card, the `REVIEW_KEYS` on the current change,
	 * or a host's `answerReview`; or undid an answer with ⌘Z, `reopen`. The editor has made every
	 * write an answer asks for, a card's included, and draws it, so the host leaves `review` as
	 * it set it.
	 */
	onReview?: (event: ReviewEvent) => void;
	/**
	 * What the editor draws of `review`, on each change once the leaves have drawn: the open
	 * items in document order, the proposals the reader has written past since, and every
	 * listed item it does not draw with why. What a
	 * host counts and steps its own list by.
	 */
	onReviewDrawn?: (drawn: ReviewDrawn) => void;
	/**
	 * The box the review bar stands in, read once the editor has mounted: two steps between the
	 * open changes, the current one's place among them, Reject all and Accept all, which `REVIEW_KEYS.acceptAll` presses. The editor
	 * draws the bar and runs it, and it stands only while a change is open. Absent, there is no
	 * bar, and a host builds its own from `stepReview`, `answerReview` and `onReviewDrawn`.
	 */
	reviewBar?: () => HTMLElement | undefined;
	/** A few words of the host's the review bar says after its count, such as that the preview
	 *  cannot show the changes. */
	reviewNote?: string;
	/** The room, in px, the host's chrome takes at the foot of the pane the editor scrolls in,
	 *  which the answer card keeps clear of. Default `0`. */
	reviewInset?: number;
	/**
	 * The current change, `undefined` once none is open: the one the answer card and the review
	 * keys answer. A review starts on its first change, and every answer moves on to the next.
	 * What a host counts its place in the review by.
	 */
	onReviewFocus?: (id: string | undefined) => void;
	/** Appended to the root's own class: the surface is a mounted element the
	 * consumer positions, so it needs a handle for layout it owns. */
	class?: string;
	/** Merged onto the root. The theme derivation hangs off `data-qm-root`
	 *  (core/theme.css), not this attribute. */
	style?: string;
}

/**
 * What a mounted `<VisualEditor>` carries, reached through `bind:this`. An edit made through a
 * verb reports through `onChange` as the reader's own does. A call that lands or changes a card
 * at a path or a `CardId` the editor does not hold does nothing and reports `target-unknown`
 * through `onError`.
 */
export interface VisualEditorVerbs {
	/** Land a preview pick: a caret where `at` carries a `pos` and the field can take one, the
	 *  element where the path names one inside a list, and the field's focus otherwise. Opens the
	 *  group holding the field. */
	setCaret(at: Landing): Promise<void>;
	/** Open the group holding `field`, scroll to it and focus it, or the first cell at fault in
	 *  it. */
	focusField(field: DocPath): Promise<void>;
	/** Open the group holding `field`, scroll to it and flash it without focusing it, so a touch
	 *  screen raises no keyboard. */
	revealField(field: DocPath): Promise<void>;
	/** Flash `field` where it stands: no focus, no scroll, and nothing for a field in a closed
	 *  group. For a change the host wrote. */
	washField(field: DocPath): void;
	/** Add a card of `kind` at index `at`, the end by default. Returns its `CardId`, or
	 *  `undefined` where the quill seeds no card of that kind. */
	insertCard(kind: string, at?: number): CardId | undefined;
	/** Take the card out of the document. */
	removeCard(cardId: CardId): void;
	/** Move a card one place up (`-1`) or down (`1`). Past either end, nothing. */
	moveCard(cardId: CardId, dir: -1 | 1): void;
	/** Make a card one of `kind` where it stands, keeping its fields, its body and its `$id`. */
	setKind(cardId: CardId, kind: string): void;
	/** Take the last edit back, wherever in the document it was, and show it. */
	undo(): void;
	/** Make the last edit taken back again. */
	redo(): void;
	/** Re-read the rich text at `field` after the host changed it in the document, as one step
	 *  outside the reader's undo. `delta`, what the change did to the text, carries the caret. */
	applyExternal(field: DocPath, delta?: Delta): void;
	/** Re-read the cards' kinds, titles and form fields after the host changed them. */
	refresh(): void;
	/** Follow cards the host inserted, removed or moved in the document, in the order it made
	 *  the changes, so every card that stays keeps its fields and caret. */
	applyCardOps(ops: readonly CardOp[]): void;
	/** Make the review item `id` current: open its group and scroll it to the middle of the
	 *  view. `focus` also puts the caret in it. `false` for an item the editor does not draw. */
	revealReview(id: string, opts?: { focus?: boolean }): Promise<boolean>;
	/** Answer items as the answer card would, in document order, moving neither the focus nor the
	 *  caret. `'all'` and `{ group }` accept no outdated item. Returns the ids answered. */
	answerReview(
		ids: readonly string[] | 'all' | { group: string },
		action: 'accept' | 'dismiss'
	): string[];
	/** Write every open item into `target`, a clone of `doc` the host made, as accepting them all
	 *  would. `doc` is not written and no hook fires. For a preview of the proposed page. */
	projectReview(target: Document): ReviewProjection;
	/** Make the next (`1`) or previous (`-1`) open item current, round from either end, with the
	 *  caret in it unless `focus` is false, and within `group` where given. Resolves its id. */
	stepReview(dir: 1 | -1, opts?: { focus?: boolean; group?: string }): Promise<string | undefined>;
}
