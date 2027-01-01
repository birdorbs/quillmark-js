<!--
 The federated WYSIWYG surface. A thin
 composition over many small editors; not one PM document spanning the page.

 Mounted once per document. `VisualEditor` keys this component on `doc`, so
 everything below seeds from a handle that cannot change under it: `cardIds`, the
 id `seq`, the leaf registry, the commit-error map, the active address and the
 card refs are all mount-scoped, and the prose leaves close over the `doc` they
 mounted against. That is what makes them plain state rather than something
 threaded through a generation token.

 Reactivity across the WASM handle. The `Document` is opaque to Svelte, so a
 `revision` counter is bumped after a scalar/structure mutation and the card
 tree is `$derived` by re-reading `doc.documentCard`/`doc.cards`/`quill.schema`. Prose
 leaves are mounted once per stable leaf key (keyed `<Card>`/`<ProseField>`);
 they commit to the doc directly and do not bump `revision`, so a re-derive never
 remounts them or drops a caret. `doc.documentCard`/`doc.cards` allocate per read: read
 once per derive.

 A run of commits to one field is typing in a by-value cell, and a derive per
 keystroke is a whole-document read, resolve and validate under each one. So the
 run's commits past its first rebuild the one card from the one field's value
 (`patched`), and the derive lands once the run rests.
-->
<script module lang="ts">
	/** The history of the editor last worked in, which a key pressed outside any is for. */
	let lastEditor: object | undefined;
</script>

<script lang="ts">
	import { flushSync, onDestroy, tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { keydownHandler } from 'prosemirror-keymap';
	import { DropdownMenu } from 'bits-ui';
	import { isQuillmarkError, DOCUMENT_CARD_ADDR } from '@quillmark/wasm';
	import {
		addrForFieldPath,
		cardMoved,
		nearestAddrForFieldPath,
		cardPath,
		nestedAddrForFieldPath,
		fieldPathForAddr,
		cardOfPath,
		pathOnCard,
		type DocPath,
		type Landing
	} from '../core/address.js';
	import { errorMessage, reportError } from '../core/errors.js';
	import { bloom, bloomText } from '../core/bloom.js';
	import { hearLanded } from '../core/landing.js';
	import { frame, framedTop, scrollWatch, type Band } from '../core/frame.js';
	import { createLifespan } from '../core/teardown.js';
	import { spacePx } from '../core/rungs.js';
	import { tooltips } from '../core/tooltip.js';
	import { byPointer, focusModality } from '../core/modality.js';
	import { watchPresses } from '../core/press.js';
	import {
		BIBLIOGRAPHY,
		hasBibliography,
		isBibliography,
		schemaOf,
		storedAt,
		TITLE,
		writeAt
	} from '../core/schema.js';
	import type {
		Addr,
		Card as CardData,
		Content,
		Diagnostic,
		Document,
		PathStep,
		QuillFieldSchema,
		Resolved
	} from '@quillmark/wasm';
	import type { VisualEditorProps } from './props.js';
	import type { Delta } from '../core/codec/positions.js';
	import type { Changed, Wrote } from '../core/codec/field.js';
	import { diagnosticText, mergeStrings, setWording } from './strings.js';
	import {
		askDraft,
		createRemovalNotice,
		restoring,
		setRemovalNotice,
		undoChord
	} from './undo.svelte.js';
	import { changedSpan } from './merge.js';
	import { BODY, createHistory, type Held, type How, type Spot, type Taken } from './history.js';
	import { joinsStep } from '../core/codec/undo.js';
	import { reviewKeysHeard, textBox, type ReviewKeyName } from './hears.js';
	import { createReview, setReview, type CardAdd } from './review.svelte.js';
	import {
		byBlocks,
		byCard,
		locate,
		putsIn,
		membersOf,
		onField,
		reviewText,
		shownAs,
		valueIn,
		valueInserting,
		valueWith,
		NO_PROJECTION,
		type CardProposal,
		type FieldProposal,
		type ReviewDrawn,
		type ReviewItem,
		type ReviewProjection
	} from './review.js';
	import ReviewCard from './ReviewCard.svelte';
	import { cardLayout, nextOpen, stepIn } from './review-order.js';
	import type { CardId, CardOp, ChangeSource } from './signals.js';
	import {
		DOUBLE_TAP_MS,
		justOffered,
		REVIEW_KEYS,
		valueEqual,
		type FieldController,
		type LeafProjection,
		type LeafViews
	} from '../core/codec/index.js';
	import type { CardKind, KindCut, SectionCut } from '../core/codec/index.js';
	import {
		IdSeq,
		baseType,
		controlKind,
		isContainer,
		matrixHeld,
		matrixPrinted,
		optionalCell,
		own,
		schemaAt,
		VARIANT_DISCRIMINANT,
		cardSections,
		kindTitle,
		documentValues,
		fieldValues,
		fieldTitle,
		titleOf,
		titleFirst,
		humanize,
		placeCardInto,
		sectionKind,
		bodyEnabled,
		provenanceMap,
		resolvedByCardIndex,
		titleText,
		bodyInvitation,
		NO_RESOLVED_ROWS,
		type CardModel,
		type ResolvedCardRows
	} from './structure.js';
	import {
		fieldKeyToString,
		resolveCardKey,
		routeAndResolve,
		mergeDiagnostics,
		withoutErrorsAt,
		unresolvedRefs,
		type FieldKey
	} from './diagnostics.js';
	import { fieldDomIds, groupPanelId } from './domid.js';
	import {
		createLeafRegistry,
		setMending,
		stepsTo,
		type ActiveProse,
		type FieldControl
	} from './leaves.js';
	import { leadTrip, reorder, reorderArm, reorderTrips, scrollSettled, slot } from './motion.js';
	import { tipsChannel } from './tips.js';
	import { patchEditorExt } from './ext.js';
	import { raiseGuidance } from './guidance.js';
	import { familiesOf, registerFaces } from './fonts.js';
	import { setAttachments } from './attachments.js';
	import { setPaper } from './paper.js';
	import { labelledIn, targetsAround, type Holding } from './targets.js';
	import Card from './Card.svelte';
	import Icon from './icons/Icon.svelte';
	import TipsCard from './TipsCard.svelte';
	import { holdStill } from './hold.js';
	import UndoToast from './UndoToast.svelte';
	import ReviewBar from './ReviewBar.svelte';
	import FormatPopover from './FormatPopover.svelte';
	// The add trigger and the kind menu draw shared recipes; a component carrying a
	// shared class without also pulling its rule ships unstyled (controls.css).
	import './controls.css';

	let {
		doc,
		quill,
		onActiveLeafChange,
		onFocusLeave,
		onCaretMove,
		onChange,
		onHistory,
		onError,
		onFieldErrors,
		diagnostics,
		enumOptionAllowed,
		enumDisallowed = 'disable',
		fonts,
		fontLabels,
		attachments: attachmentStore,
		beside,
		strings,
		formatDiagnostic,
		review,
		onReview,
		onReviewFocus,
		onReviewDrawn,
		reviewInset = 0,
		reviewBar,
		reviewNote,
		class: className,
		style
	}: VisualEditorProps = $props();

	// The wording, merged once and published to the tree. A getter pair rather than a
	// snapshot: a consumer swapping locale mid-session re-renders every label,
	// including the ones eight components down that never see a prop.
	const merged = $derived(mergeStrings(strings));
	setWording({
		get strings() {
			return merged;
		},
		get formatDiagnostic() {
			return formatDiagnostic;
		}
	});

	setAttachments({
		get store() {
			return attachmentStore;
		},
		get onError() {
			return onError;
		}
	});

	// The host's font library: registered with the page while mounted, so a run draws in
	// the face the preview sets it in, and offered family by family to the popover.
	const fontFamilies = $derived(familiesOf(fonts ?? []));
	$effect(() => registerFaces(fonts ?? []));

	// ── Reactivity + session identity ───────────────────────────────────────────
	let revision = $state(0);
	// This editor's own id, prefixed onto every field's DOM ids (`domid.ts`). The
	// leaf-key space is unique per editor, not per page: two editors mounted
	// side-by-side both hold `document:subject`, and a duplicate `id` makes `for` resolve
	// to whichever mounted first. `$props.id()` is stable across SSR and hydration,
	// which a module counter is not.
	const uid = $props.id();
	const seq = new IdSeq();
	// Session ids, one per composable card, reordered in lockstep with structure ops.
	// svelte-ignore state_referenced_locally
	let cardIds = $state<string[]>(seq.take(doc.cardCount));
	/** The card keys as they stood when the host set its review list: an item names its card by
	 *  index into these, so it stays on that card through every card op since. */
	let listed: { list: VisualEditorProps['review']; cards: readonly string[] } | undefined;
	function cardsListed(): readonly string[] {
		const held = listed;
		if (held && held.list === review) return held.cards;
		listed = { list: review, cards: cardIds };
		return cardIds;
	}
	function setCards(next: string[]): void {
		cardsListed();
		cardIds = next;
	}

	// Local commit-error diagnostics (producer #2),
	// id-keyed rather than positional so an error stays pinned to its field across a
	// card reorder.
	/** A refusal answers only for the stored value it left standing, `over`. */
	const commitErrors = new SvelteMap<
		string,
		{ key: FieldKey; diagnostics: Diagnostic[]; over: unknown }
	>();

	// A container commits whole, so one cell the writer refuses refuses its neighbours' edits
	// with it. The value it refused stands as the field's draft: its controls read it, so the
	// next cell's commit carries every edit since, and the one that mends the field stores them
	// all. A draft answers only for the stored value it was made over.
	interface Draft {
		card: CardId;
		name: string;
		value: object;
		over: unknown;
	}
	const drafts = new SvelteMap<string, Draft>();
	function draftOf(key: string, stored: unknown): object | undefined {
		const draft = drafts.get(key);
		return draft && valueEqual(draft.over, stored) ? draft.value : undefined;
	}
	/** `card` with each field's draft in its value's place. */
	function drafted(card: CardModel): CardModel {
		let { values } = card;
		for (const [key, { card: id, name }] of drafts) {
			const draft = id === card.id && draftOf(key, card.values[name]);
			if (draft) values = { ...values, [name]: draft };
		}
		return values === card.values ? card : { ...card, values };
	}
	const labelOf = (name: string, schema: QuillFieldSchema): string =>
		isBibliography(schema) ? merged.bibliographyLabel : fieldTitle(name, schema);
	/** A card's field values as the document holds them, read anew. */
	const valuesOf = (isDocument: boolean, at: number): Record<string, unknown> =>
		isDocument ? documentValues(quill, doc) : fieldValues(doc.card(at));
	/** The field's value as the document holds it, read anew. */
	function storedValue(id: CardId, isDocument: boolean, name: string): unknown {
		const at = isDocument ? 0 : cardIndexOf(id);
		return at < 0 ? undefined : valuesOf(isDocument, at)[name];
	}
	/** The field's value as its control is handed it, read anew. */
	function fieldValue(id: CardId, isDocument: boolean, name: string): unknown {
		const stored = storedValue(id, isDocument, name);
		const key = fieldKeyToString({ card: isDocument ? undefined : id, field: name });
		return draftOf(key, stored) ?? stored;
	}

	const kinds = $derived(Object.keys(schemaOf(quill)).filter((k) => k !== 'document'));
	const sections = $derived(sectionKind(schemaOf(quill)));
	const offered = $derived<CardKind[]>(
		kinds.map((k) => {
			const schema = schemaOf(quill)[k]!;
			const title = !!schema.title;
			return { id: k, name: kindTitle(schema, k), title, body: bodyEnabled(schema) };
		})
	);

	/** The kinds whose heading the page prints: a declared title, or a field of that name. */
	const headed = $derived.by(() => {
		const { schema } = quill;
		return new Set(
			kinds.filter((k) => schema[k]?.title || Object.hasOwn(schema[k]!.fields, TITLE))
		);
	});

	// The document's history (`history.ts`). Every edit is recorded where it is made, and a step taken
	// runs on the document through `written`.
	const notice = createRemovalNotice(() => !!onHistory, undo);
	setRemovalNotice(notice);
	const written: Held = {
		doc: untrack(() => doc),
		order: () => cardIds,
		stored: (addr) => storedAt(quill, doc, addr),
		store(addr, value) {
			if (addr.card === undefined && addr.field === BIBLIOGRAPHY && hasBibliography(quill))
				doc.setBibliography((value ?? null) as string | null);
			else if (addr.field === undefined) doc.replace(addr, value as Content);
			else if (value === undefined) doc.removeField(addr);
			else doc.unchecked.storeField(addr, value);
		},
		insert(key, card, at) {
			placeCardInto(doc, card, at);
			arm.arm();
			setCards([...cardIds.slice(0, at), key, ...cardIds.slice(at)]);
		},
		remove(key) {
			doc.removeCard(cardIndexOf(key));
			arm.arm();
			setCards(cardIds.filter((x) => x !== key));
			forget(key);
		},
		move(key, at) {
			arm.arm();
			doc.moveCard(cardIndexOf(key), at);
			const rest = cardIds.filter((x) => x !== key);
			setCards([...rest.slice(0, at), key, ...rest.slice(at)]);
		},
		retype: turnInto,
		label: (key, label) => doc.setCardLabel(cardIndexOf(key), label ?? null)
	};
	const history = createHistory(written, {
		joining: joinsStep,
		follow,
		changed: () => {
			claim();
			notice.clear();
			tellHistory();
		},
		refused: (e) =>
			reportError(onError, {
				code: 'commit-refused',
				severity: 'error',
				message: `taking a step back was refused: ${errorMessage(e)}`,
				cause: e
			})
	});
	/** What the host was last told. */
	let toldHost = '';
	/** An entry the document does not hold is there to take back too. */
	function tellHistory(): void {
		if (!onHistory) return;
		const at = document.activeElement;
		const can = {
			canUndo: !!refused || drafting(at) || heldDraft(at) || history.can(false),
			canRedo: !!dropped || history.can(true)
		};
		const now = JSON.stringify(can);
		if (now === toldHost) return;
		toldHost = now;
		onHistory(can);
	}
	$effect(() => {
		if (!onHistory) return;
		toldHost = '';
		untrack(tellHistory);
	});
	const heldDraft = (at: Element | null): boolean => !!rootEl?.contains(at) && askDraft(at, false);
	/** How an edit to a field that just landed joins the history. */
	function howOf(id: CardId, name: string, typing: boolean, read?: Content): How {
		refused = dropped = undefined;
		settledBox();
		return {
			typing: typing && !reviewing.answering,
			answer: reviewing.answering,
			from:
				spot && (labelling || (spot.card === id && spot.name === name)) ? spot : { card: id, name },
			read
		};
	}
	/** The edit is a label a reference written elsewhere gives what it names: the writer is there. */
	let labelling = false;
	function labels(write: () => boolean): boolean {
		labelling = true;
		try {
			return write();
		} finally {
			labelling = false;
		}
	}
	/** Where the caret or the focus is. */
	let spot: Spot | undefined;
	/** Read the caret of a row of text, which reports no move of its own, ahead of what may edit
	 *  it, and hold it as where the step before came to rest. */
	function noteSpot(): void {
		const at = document.activeElement;
		if (!spot || !at || !rootEl?.contains(at)) return;
		const selection = document.getSelection();
		if (spot.steps?.length && at.matches('.ProseMirror') && selection?.rangeCount) {
			const range = selection.getRangeAt(0).cloneRange();
			range.setStart(at, 0);
			spot = { ...spot, pos: range.toString().length };
		}
		history.rest(spot);
	}

	/** The controls of a row a removal lands on, where it lands in no cell. */
	const ROW_CONTROLS = ['.qm-array-row', '.qm-element-summary'];
	/** Hold where a removal put the focus as where a redo of it ends. */
	function onLanded(at: Element): void {
		if (!spot) return;
		const cell = at.closest('.qm-table-cell');
		const island = cell?.closest<HTMLElement>('[data-qm-island-id]')?.dataset.qmIslandId;
		history.rest({
			...spot,
			landed: {
				control: ROW_CONTROLS.find((control) => at.matches(control)),
				cell:
					cell && island !== undefined
						? `[data-qm-island-id="${CSS.escape(island)}"] .qm-table-cell[data-r="${cell.getAttribute('data-r')}"][data-c="${cell.getAttribute('data-c')}"] .ProseMirror`
						: undefined
			}
		});
	}
	/** Put the focus where the removal just made again had put it. Whether it is there. */
	async function landAgain(control: FieldControl, { steps = [], landed }: Spot): Promise<boolean> {
		if (landed?.cell) {
			const cell = control.el.querySelector<HTMLElement>(landed.cell);
			if (!cell) return false;
			caretAt(cell, 0);
		} else if (landed?.control) {
			await control.openPath?.(steps);
			const on = [...control.el.querySelectorAll<HTMLElement>(landed.control)].find((el) =>
				valueEqual(stepsTo(el, control.el), steps)
			);
			if (!on) return false;
			on.focus({ preventScroll: true });
		} else if (control.focusPath) await control.focusPath(steps);
		else return false;
		if (document.activeElement instanceof HTMLElement)
			frame(document.activeElement, { block: 'recenter' });
		return true;
	}

	/**
	 * Re-derive the card tree and report the edit. Called for the two lanes that go
	 * through this component; a prose leaf commits itself and reports through
	 * `proseChanged`, which does not bump the revision (bumping it would re-derive
	 * and remount every leaf, costing the caret on every keystroke).
	 *
	 * The path is minted here, after the bump, because an op's own index is only
	 * addressable against the tree the bump re-derived: an insert's card does not exist
	 * in the previous one, and a retype's kind is the previous kind.
	 */
	function bump(source: ChangeSource, cardId?: CardId, at?: Addr | number, op?: CardOp): void {
		rederive();
		report(source, cardId, at, op);
	}
	function report(source: ChangeSource, cardId?: CardId, at?: Addr | number, op?: CardOp): void {
		const path =
			at == null ? undefined : typeof at === 'number' ? cardPath(at, liveKinds()) : pathFor(at);
		if (source !== 'structure' && cardId !== undefined) reviewing.edited(cardId);
		onChange?.({ source, cardId, path, ...(op ? { op } : {}) });
	}
	function rederive(): void {
		clearTimeout(rest);
		rest = undefined;
		patched = {};
		revision++;
		liveTitles = {};
	}

	/** How long after a field's commit the next one to it still counts as the same run:
	 *  the gap between two keys of slow typing. */
	const RUN_MS = 2000;
	/** How long after a run's last commit its derive lands: a pause in the typing. */
	const REST_MS = 300;
	let run: { key: string; at: number } | undefined;
	let rest: ReturnType<typeof setTimeout> | undefined;
	/** The cards a run rebuilt, by session key, over the derive they stand on. */
	let patched = $state.raw<Record<CardId, CardModel>>({});
	/**
	 * A field's commit, re-derived. A run's commits past its first rebuild the one card:
	 * the committed field's value re-read, every other value the object the last derive
	 * read, so no control beside the one typed in is handed anything new. Validation and
	 * the resolved rows hold as the last derive left them until the run rests, which is
	 * exact for the rows a control reads: a default's, which an authored field has none
	 * of before or after. A commit that sets or unsets the field moves a row, so it
	 * derives at once.
	 */
	function fieldCommitted(id: CardId, isDocument: boolean, name: string, value: unknown): void {
		const key = fieldKeyToString({ card: isDocument ? undefined : id, field: name });
		const now = performance.now();
		const running = run?.key === key && now - run.at < RUN_MS;
		run = { key, at: now };
		const at = cardIndexOf(id);
		const shown = isDocument ? standing.document : standing.cards[at];
		if (!running || value === undefined || !shown || !Object.hasOwn(shown.values, name))
			return rederive();
		const fresh = valuesOf(isDocument, at);
		patched = {
			...patched,
			[id]: {
				...shown,
				title: titleText(fresh[TITLE]),
				values: { ...shown.values, [name]: fresh[name] }
			}
		};
		clearTimeout(rest);
		rest = setTimeout(() => {
			if (span.alive) rederive();
		}, REST_MS);
	}
	/** Read at the mutation boundary, never cached (INVARIANTS §"The address is the
	 * spine"). */
	function cardIndexOf(id: string): number {
		return cardIds.indexOf(id);
	}
	/** The inverse, for the two signals that arrive as an address and nothing else (a
	 * focus, a prose commit), off the same array the mutation boundary reads.
	 * `undefined` for an address outside the live card array, as {@link pathFor}: the
	 * key is a host's only handle on a card, so a stale one is dropped rather than
	 * reported. */
	function cardIdOf(addr: Addr): CardId | undefined {
		if (addr.card == null) return 'document';
		return typeof addr.card === 'number' ? cardIds[addr.card] : undefined;
	}

	// ── Teardown (core/teardown.ts: unregister, cancel, then free) ──────────────
	// A document swap is a remount (see the remount contract above), so a destroy is
	// the only way this surface ends and one span covers both. Cancellers register
	// below in the order they run: the registry that resolves new work first, then
	// the work already scheduled. The document handle is the consumer's to free, so
	// the span holds nothing to release.
	const span = createLifespan();
	onDestroy(() => span.end());
	span.onEnd(() => clearTimeout(rest));
	span.onEnd(notice.clear);

	// ── Leaf registry (landing target lookup + the active-leaf seam) ────────────
	// Every mounted field is in it, prose leaf and form control alike (`leaves.ts`):
	// a landing needs a focus and a box to bloom, which every control has, and the
	// codec lane is asked for only where there is an offset to place.
	const leaves = createLeafRegistry(() => recount());
	// Each leaf unregisters itself on its own teardown; this covers the surface
	// going away as a whole, where a leaf's cleanup order relative to the parent's
	// is Svelte's business and not something to depend on.
	span.onEnd(() => leaves.clear());

	// ── Undo and redo ───────────────────────────────────────────────────────────
	/** The editor the page's keys are for: the one last worked in. */
	const claim = (): void => {
		lastEditor = history;
	};
	/** The text box whose last entry its writer refused, else the field of it, which the document
	 *  never held: the first undo takes the entry back. */
	let refused: HTMLElement | undefined;
	/** The text box typed in since its field last landed, and what it held then: what is in it and
	 *  not yet committed is the browser's to take back. */
	let box: { el: HTMLInputElement | HTMLTextAreaElement; text: string } | undefined;
	function enterBox(target: EventTarget | null): void {
		if (box?.el === target) return;
		if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
			box = { el: target, text: target.value };
	}
	function settledBox(): void {
		box = undefined;
	}
	const drafting = (target: EventTarget | null): boolean =>
		!!box && box.el === target && box.el.value !== box.text;
	/** The entry an undo took out of a text box before it was written, which a redo types again. */
	let dropped:
		{ el: HTMLInputElement | HTMLTextAreaElement; text: string; latest: boolean } | undefined;
	function retext(el: HTMLInputElement | HTMLTextAreaElement, text: string, redo: boolean): void {
		el.value = text;
		const inputType = redo ? 'historyRedo' : 'historyUndo';
		el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
	}
	function onEntry(e: Event): void {
		if (!(e instanceof InputEvent && e.inputType.startsWith('history'))) dropped = undefined;
		tellHistory();
	}
	/** A long text's own typing is taken back a run at a time, as the browser holds it. */
	const browsers = (target: Element | EventTarget | null): boolean =>
		target instanceof HTMLTextAreaElement && drafting(target) && !refused;

	function onUndoKey(e: KeyboardEvent): void {
		noteSpot();
		const chord = undoChord(e);
		if (!chord || !(e.target instanceof Element)) return;
		if (!rootEl?.contains(e.target)) {
			if (lastEditor !== history || !reviewKeysHeard(e.target, rootEl, 'undo')) return;
		} else if (browsers(e.target)) return;
		// The key is the document's with nothing left to take back too: a text box's own history
		// would take back what the document has since moved past.
		e.preventDefault();
		e.stopPropagation();
		travel(chord === 'redo', true);
	}
	/** The browser's own undo, which a phone's keyboard, a shake and the Edit menu ask for. */
	function onNativeUndo(e: InputEvent): void {
		noteSpot();
		const redo = e.inputType === 'historyRedo';
		if (!redo && e.inputType !== 'historyUndo') return enterBox(e.target);
		if (browsers(e.target)) return;
		e.preventDefault();
		e.stopPropagation();
		travel(redo, true);
	}

	/** Take the latest step back, or make the last one taken back again. */
	export function undo(): void {
		travel(false, false);
	}
	export function redo(): void {
		travel(true, false);
	}

	/** The field a dialog of the editor's own is open over, whose steps alone the key then takes: the
	 *  page behind it does not move. */
	const dialogField = () => {
		const dialog = rootEl?.querySelector('dialog[open]');
		return dialog && (!dialog.matches('[popover]') || dialog.contains(document.activeElement))
			? { card: 'document', name: BIBLIOGRAPHY }
			: undefined;
	};

	function travel(redo: boolean, keyed: boolean): void {
		if (!span.alive) return;
		const active = document.activeElement;
		if (!redo && refused && (refused.contains(active) || !drafting(active))) {
			const at = refused;
			refused = undefined;
			const entry =
				at.isConnected &&
				(at instanceof HTMLInputElement
					? at
					: active instanceof HTMLInputElement && at.contains(active)
						? active
						: at.querySelector<HTMLElement>('input'));
			if (entry) {
				if (!askDraft(entry, true))
					entry.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
				settledBox();
				tellHistory();
				return;
			}
		}
		if (!redo && rootEl?.contains(active)) {
			if (drafting(active)) {
				dropped = { el: box!.el, text: box!.el.value, latest: true };
				return retext(box!.el, box!.text, false);
			}
			if (askDraft(active, true)) return tellHistory();
		}
		const writing = !!active?.closest('.qm-editor .ProseMirror');
		const retype = redo && dropped?.latest && dropped.el.isConnected;
		const within = dialogField();
		const step = restoring(() => {
			if (retype) return undefined;
			const taken = history.travel(redo, within);
			if (taken) flushSync();
			return taken;
		});
		if (step && dropped) dropped.latest = false;
		if (step && !within) void showStep(step, redo, keyed, writing);
		else if (!step && redo && dropped?.el.isConnected) {
			const { el, text } = dropped;
			dropped = undefined;
			enterBox(el);
			retext(el, text, true);
			return;
		}
		settledBox();
	}

	/** Bring the page to what a step made of the document, and report it. */
	function follow({ changes, cards }: Taken): void {
		for (const { op, key, ...at } of cards) {
			if (op === 'insert' && 'at' in at) bump('structure', key, at.at, { op, at: at.at });
			else if (op === 'remove' && 'at' in at) bump('structure', key, undefined, { op, at: at.at });
			else if (op === 'move' && 'to' in at) bump('structure', key, at.to, { op, ...at });
			else bump('structure', key, cardIndexOf(key));
		}
		for (const { card, name } of changes) {
			const field = name === BODY ? undefined : name;
			const at = card === 'document' ? undefined : cardIndexOf(card);
			if (at !== undefined && at < 0) continue;
			dropRefused(card, (n) => n === field);
			proseOf(card, field)?.applyExternal();
			rederive();
			report('field', card, { card: at, field });
		}
	}

	/** Bring what a step changed to the writer. A text takes the caret back where the writer was
	 *  in one or pressed a key; anything else, and any undo from a button outside a text, is shown
	 *  without the focus, which on a phone would raise the keyboard. */
	async function showStep(
		taken: Taken,
		redo: boolean,
		keyed: boolean,
		writing: boolean
	): Promise<void> {
		const takesCaret = keyed || writing;
		const { spot: where, cards } = taken;
		const back = cards.find(({ op }) => op === 'insert')?.key;
		if (back) {
			if (await scrollCardIntoView(back, 'nearest')) {
				const at = cardIndexOf(back);
				const el = slotEls[at]?.querySelector<HTMLElement>('.qm-wash');
				if (el) bloom(el);
				if (!keyed) return;
				if (redo && headed.has(doc.card(at).kind))
					proseOf(back, TITLE)?.selectAll({ scroll: false });
				else cardRefs[at]?.focusHeader();
			}
			return;
		}
		const changes = taken.changes.filter(
			({ card }) => card === 'document' || cardIndexOf(card) >= 0
		);
		const at = changes.find((c) => c.card === where?.card && c.name === where.name) ?? changes[0];
		if (!at) {
			const gone = cards.find((c) => c.op === 'remove');
			const near = gone
				? (cardIds[(gone as { at: number }).at] ?? cardIds.at(-1))
				: cards.at(-1)?.key;
			if (!near) return;
			if (gone) await tick();
			else await scrollCardIntoView(near, 'nearest');
			// A card on its way out holds the focus until it has left.
			const at = document.activeElement?.closest('.qm-card-slot, .qm-primary');
			const stays =
				(!!at && slotEls.slice(0, cardIds.length).some((el) => el === at)) ||
				(!keyed && !!at?.matches('.qm-primary'));
			if (takesCaret && !stays) cardRefs[cardIndexOf(near)]?.focusHeader();
			return;
		}
		const card = at.card === 'document' ? undefined : cardIndexOf(at.card);
		if (card !== undefined && card < 0) return;
		const path = pathFor({ card, field: at.name === BODY ? undefined : at.name });
		const found = path && (await revealLeaf(path));
		if (!found) return;
		const { was, now } = at;
		const prose = leaves.prose(found.key);
		const again = redo && where?.landed && where.card === at.card && where.name === at.name;
		if (again && (prose ? takesCaret : keyed) && (await landAgain(found.control, where))) return;
		if (prose) {
			const span = changedSpan(textIn(was), textIn(now));
			const cell = textIn(was) === textIn(now) ? cellChanged(prose.el, was, now) : undefined;
			if (cell) {
				if (takesCaret) caretAt(cell.el, cell.pos);
				frame(cell.el, { block: 'recenter' });
				if (!takesCaret) bloom(cell.el.closest<HTMLElement>('.qm-table-cell') ?? cell.el);
				return;
			}
			if (takesCaret) {
				const scrolled = scrollWatch(prose.el);
				const arrives = !prose.el.contains(document.activeElement);
				prose.setCaret(where?.name === at.name && where.pos !== undefined ? where.pos : span.end);
				const block = arrives || scrolled() ? prose.blockAt(span.end) : undefined;
				frame(prose.el, { block: scrolled() ? 'center' : 'recenter', extent: caretBand() });
				if (block) bloomText(block);
				return;
			}
			const block = prose.blockAt(span.end);
			frame(block ?? prose.el, { block: 'recenter' });
			if (block) bloomText(block);
			else bloom(prose.el);
			return;
		}
		const way = wayChanged(was, now);
		const place = way[0];
		const steps = where?.name === at.name && where.steps?.length ? where.steps : [];
		const down =
			steps.length && !valueEqual(valueIn(was, steps), valueIn(now, steps)) ? steps : way;
		// From a button the focus moves only within the list it is in, or where what held it went: on a
		// phone, moving it to a control with nothing to type in would put the keyboard away.
		const focused = document.activeElement;
		const moves =
			keyed || (writing && (focused === document.body || found.control.el.contains(focused)));
		if (moves && down.length && found.control.focusPath) {
			await found.control.focusPath(down, down === steps ? where?.pos : undefined);
			if (document.activeElement instanceof HTMLElement)
				frame(document.activeElement, { block: 'recenter' });
			return;
		}
		const row =
			typeof place === 'number'
				? found.control.el.querySelector<HTMLElement>(`[data-qm-index="${place}"]`)
				: undefined;
		if (moves && !found.control.focusPath && !found.control.el.contains(document.activeElement))
			found.control.focus();
		frame(row ?? found.control.el, { block: 'recenter' });
		if (row && (now as unknown[]).length >= ((was as unknown[] | undefined) ?? []).length)
			bloom(row);
		else bloom(found.control.el);
	}
	const textIn = (v: unknown): string =>
		typeof v === 'string' ? v : ((v as Content | undefined)?.text ?? '');
	/** The way down from a list or a record to the one place in it that changed, as far as rows and
	 *  members go: to the row where rows came or went, or the last where the ones that went were. */
	function wayChanged(was: unknown, now: unknown): PathStep[] {
		if (Array.isArray(now)) {
			const old = Array.isArray(was) ? was : [];
			const k = now.findIndex((v, i) => !valueEqual(v, old[i]));
			if (k < 0) return now.length ? [now.length - 1] : [];
			return old.length === now.length ? [k, ...wayChanged(old[k], now[k])] : [k];
		}
		if (!now || typeof now !== 'object' || 'blocks' in now) return [];
		const old = (was ?? {}) as Record<string, unknown>;
		const key = Object.keys({ ...old, ...now }).find(
			(k) => !valueEqual((now as Record<string, unknown>)[k], old[k])
		);
		return key === undefined ? [] : [key, ...wayChanged(old[key], (now as typeof old)[key])];
	}
	/** The editor of the one table cell that changed under `leaf`, and where in its text. */
	function cellChanged(
		leaf: HTMLElement,
		was: unknown,
		now: unknown
	): { el: HTMLElement; pos: number } | undefined {
		const [old, next] = [was, now].map((v) => (v as Content | undefined)?.islands ?? []);
		const island = next!.find((at, i) => !valueEqual(at, old![i]));
		const before = island && old!.find(({ id }) => id === island.id);
		if (island?.type !== 'table' || before?.type !== 'table') return undefined;
		const { rows, columns } = island.props;
		for (const [r, row] of rows.entries())
			for (const [c, column] of columns.entries()) {
				const slot = row.cells[column]!;
				if (valueEqual(island.slots?.[slot], before.slots?.[slot])) continue;
				const el = leaf
					.querySelector(`[data-qm-island-id="${CSS.escape(island.id)}"]`)
					?.querySelectorAll('.qm-table tr:not(.qm-table-rail)')
					[r]?.querySelectorAll('.qm-table-cell')
					[c]?.querySelector<HTMLElement>('.ProseMirror');
				const [old, next] = [before, island].map((at) => textIn(at.slots?.[slot]));
				return el ? { el, pos: changedSpan(old!, next!).end } : undefined;
			}
		return undefined;
	}
	/** Focus the one-line text `el` with the caret `pos` units into it. */
	function caretAt(el: HTMLElement, pos: number): void {
		el.focus({ preventScroll: true });
		const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		for (let node = texts.nextNode(); node; node = texts.nextNode()) {
			const { length } = node as Text;
			if (pos <= length) return void document.getSelection()?.collapse(node, pos);
			pos -= length;
		}
		document.getSelection()?.selectAllChildren(el);
		document.getSelection()?.collapseToEnd();
	}

	// ── Review (`review.svelte.ts`): the host's list, published to the tree ─────
	// A field item's path resolves here, against the live card keys, as a diagnostic's does:
	// the nearest field holding it.
	const reviewed = (path: DocPath): FieldKey | undefined => {
		const addr = nearestAddrForFieldPath(path);
		return addr && declaredField(addr) ? resolveCardKey(addr, cardIds) : undefined;
	};
	/** The key of the prose leaf a rich text field's or a body's path names. */
	function proseKeyFor(path: DocPath): string | undefined {
		const addr = addrForFieldPath(path);
		if (!addr) return undefined;
		const key = addr.field == null ? resolveCardKey({ card: addr.card }, cardIds) : reviewed(path);
		return key && fieldKeyToString(key);
	}
	/** Take a field's or a card's answer back: what it wrote taken back, if anything, and the
	 *  item reopened and brought into view, where no leaf's own undo scrolls to it. */
	const giveBack = (id: string, leaf: string): void => {
		reviewing.heard(id, 'reopen', leaf);
		void reveal(id, false, true);
	};
	/** The session key of the card holding `$id` `id`. */
	function cardKeyFor(id: string): string | undefined {
		return cardIds.find((_, k) => doc.cardId(k) === id);
	}
	/** The host's list with each card a path names moved to where that card stands now: the card
	 *  holding the item's `card`, else the one at the path's index when the list was set. */
	const reviewItems = $derived.by(() => {
		const was = cardsListed();
		const now = cardIds;
		if (!review?.length) return review;
		if (was === now && !review.some((item) => 'card' in item && item.card !== undefined))
			return review;
		let keys: Map<string, string> | undefined;
		const keyOf = (id: string): string | undefined => {
			if (!keys) {
				keys = new Map();
				const cards = doc.cards;
				for (const [k, key] of now.entries()) {
					const at = cards[k]?.id;
					if (at != null && !keys.has(at)) keys.set(at, key);
				}
			}
			return keys.get(id);
		};
		return review.map((item) => {
			if (byCard(item)) return item;
			let field: DocPath;
			if (item.card === undefined) field = cardMoved(item.field, was, now);
			else {
				const key = keyOf(item.card);
				field = pathOnCard(item.field, key === undefined ? now.length : now.indexOf(key));
			}
			return field === item.field ? item : { ...item, field };
		});
	});
	const reviewing = createReview({
		items: () => reviewItems,
		keyFor: (path) => {
			const key = reviewed(path);
			return key && fieldKeyToString(key);
		},
		exact: (path) => addrForFieldPath(path) != null,
		nested(path) {
			const target = leafTargetFor(path);
			const field = reviewed(path);
			if (!target?.steps || !field?.field) return undefined;
			const card =
				field.card === undefined ? model.document : model.cards[cardIndexOf(field.card as CardId)];
			return { key: target.key, steps: target.steps, value: card?.values[field.field] };
		},
		valueAt(path) {
			const key = reviewed(path);
			if (!key?.field) return undefined;
			const card =
				key.card === undefined ? model.document : model.cards[cardIndexOf(key.card as CardId)];
			return card?.values[key.field];
		},
		shown(path, steps, value, unset) {
			const addr = nearestAddrForFieldPath(path);
			const field = addr && declaredField(addr);
			if (!field) return undefined;
			const head = steps.slice(0, -1);
			const over = schemaAt(field, head);
			const holder = valueIn(value, head);
			const last = steps.at(-1);
			if (over && typeof last === 'string' && controlKind(over) === 'matrix')
				return matrixHeld(own(matrixPrinted(holder, over), last));
			const picks = last === VARIANT_DISCRIMINANT;
			const at = picks ? over : schemaAt(field, steps);
			const held =
				(picks && typeof holder === 'string' ? holder : valueIn(value, steps)) ??
				unset ??
				at?.default ??
				(at && baseType(at) === 'boolean' && !optionalCell(at) ? false : undefined);
			return shownAs(at, held, {
				on: merged.reviewOn,
				off: merged.reviewOff,
				today: merged.dateToday
			});
		},
		leafFor: proseKeyFor,
		layout: () => [cardLayout(model.document), ...model.cards.map(cardLayout)],
		listedCards: () => cardsListed(),
		liveCards: () => cardIds,
		cardFor: cardKeyFor,
		tie: (back, again) => history.tie(back, again),
		told: (id, action) => onReview?.({ id, action }),
		group: (run) => history.group(run),
		answered: (id, order) => advanceFrom(id, order ?? drewOrder),
		answerProse: (key, id, action) => !!leaves.prose(key)?.answerReview(id, action),
		answer(id, item, action, key, write) {
			if (write && item && onField(item)) {
				if (!takeField(item, write)) return false;
				const card = reviewed(item.field)?.card;
				if (typeof card === 'string') reviewing.edited(card);
			} else if (action === 'accept' && item && (onField(item) || byCard(item))) {
				if (!(onField(item) ? takeField(item) : takeCard(item))) return false;
			}
			onReview?.({ id, action });
			if (action !== 'accept' && action !== 'dismiss') return true;
			if (item && byCard(item))
				return () => {
					if ('add' in item) reviewing.wrote(id, undefined);
					giveBack(id, '');
				};
			const field = item && onField(item) ? reviewed(item.field) : undefined;
			const leaf = key ?? (field && fieldKeyToString(field));
			if (leaf === undefined) return true;
			return key !== undefined && !field
				? () => void leaves.prose(leaf)?.reopenReview(id)
				: () => giveBack(id, leaf);
		}
	});

	/**
	 * Take a field's proposal: its value down the lane the field's own control commits by, so
	 * the writer checks it and `onChange` reports it, or `edit`, the value a reader's own commit
	 * under it writes. A text leaf re-reads what was written. A place inside the field is written
	 * as the whole value with that place alone changed, down the lane an edit of the place takes.
	 * Returns the write back to the value it replaced, which the journal runs before any older
	 * answer's and which leaves a field holding anything but what the answer wrote, or
	 * `undefined` where the writer refused the value, which the field then says as it says any
	 * refused commit.
	 */
	function takeField(item: FieldProposal, edit?: { value: unknown }): boolean {
		const key = reviewed(item.field);
		if (!key?.field || typeof key.card === 'number') return false;
		const isDocument = key.card === undefined;
		const id = key.card ?? model.document.id;
		const name = key.field;
		const leaf = fieldKeyToString(key);
		const write = (value: unknown): boolean => {
			if (!commitScalar(id, isDocument, name, value)) return false;
			leaves.prose(leaf)?.applyExternal();
			return true;
		};
		reviewing.writing(true);
		try {
			const to = (place: unknown): unknown => (edit ? edit.value : reviewing.writes(item, place));
			let after: unknown;
			if (!addrForFieldPath(item.field)) {
				const steps = reviewing.at(leaf).nested?.find((e) => e.item.id === item.id)?.steps;
				if (!steps) return false;
				const value = fieldValue(id, isDocument, name);
				after = putsIn(item, steps)
					? valueInserting(value, steps, membersOf(item))
					: valueWith(value, steps, to(valueIn(value, steps)));
			} else after = to(fieldValue(id, isDocument, name));
			return write(after);
		} finally {
			reviewing.writing(false);
		}
	}
	/**
	 * Take a card proposal: the card written or taken out as the editor's own card edit, which
	 * `onChange` reports with its op. A new card is written with its `$id` where no card holds
	 * that one, after the card it stands after as drawn. Returns the edit's inverse, which the
	 * journal runs before any older answer's: a removal puts the card back where it stood, and
	 * the list still names it. `undefined` where there is nothing to write.
	 */
	function takeCard(item: CardProposal): boolean {
		if ('remove' in item) {
			const key = item.card === undefined ? cardsListed()[item.remove] : cardKeyFor(item.card);
			const at = key === undefined ? -1 : cardIndexOf(key);
			if (key === undefined || at < 0) return false;
			takeOut(key);
			bump('structure', key, undefined, { op: 'remove', at });
			return true;
		}
		const lead = [...reviewing.cards.adds].find(([, list]) =>
			list.some((a) => a.id === item.id)
		)?.[0];
		if (lead === undefined) return false;
		const at = lead === 'head' ? 0 : lead === 'end' ? cardIds.length : cardIndexOf(lead) + 1;
		const key = seq.next();
		if (at < 0 || !placeCard(key, item.add, at)) return false;
		reviewing.wrote(item.id, key);
		bump('structure', key, at, { op: 'insert', at });
		return true;
	}
	/** Take card `key` out of the document, as a step. */
	function takeOut(key: CardId): void {
		const [card, order] = [doc.card(cardIndexOf(key)), cardIds];
		written.remove(key);
		history.removed(key, card, order, { from: spot });
	}
	/** Write `card` into the document at `at` as `key`, with its `$id` where no card holds that one. */
	function placeCard(key: CardId, card: CardAdd['add'], at: number): boolean {
		try {
			written.insert(key, card, at);
			history.inserted(key, { from: spot, answer: reviewing.answering });
			return true;
		} catch (e) {
			reportError(onError, {
				code: 'card-op-failed',
				severity: 'error',
				message: `adding a ${card.kind} card failed: ${errorMessage(e)}`,
				cause: e
			});
			return false;
		}
	}
	/** What a new card's preview shows: its title, or its kind in the ink of what never prints,
	 *  and the start of its body, else its values as words. */
	function previewOf(item: CardAdd): {
		/** Its title, else its kind. */
		name: string;
		titled: boolean;
		fields: { label: string; value: string }[];
		text: string;
	} {
		const { add } = item;
		const schema = schemaOf(quill)[add.kind];
		const { [TITLE]: named, ...values } = fieldValues(add);
		const title = titleText(named).trim();
		const name = title || kindTitle(schema, add.kind);
		const words = { on: merged.reviewOn, off: merged.reviewOff };
		const fields = Object.entries(values).flatMap(([key, v]) => {
			const value = reviewText(v, words);
			const field = schema?.fields[key];
			return value ? [{ label: field ? fieldTitle(key, field) : humanize(key), value }] : [];
		});
		return { name, titled: title !== '', fields, text: add.body?.text?.trim() ?? '' };
	}
	setReview(reviewing);
	// The current change, to a host counting its place: each change, and not the nothing a
	// mount starts from.
	let reported: string | undefined;
	$effect(() => {
		const id = reviewing.lit;
		if (id === reported) return;
		reported = id;
		typing = false;
		onReviewFocus?.(id);
	});
	// The caret landing on a change brings back the card typing put aside, the same change
	// included once the caret has left it and come back.
	$effect(() => {
		void reviewing.landed;
		typing = false;
	});
	// The report, to a host counting its own list: each change, read once the leaves the change
	// mounted have drawn, so a list just handed over is not reported as anchored nowhere. A
	// review starts on its first change, and goes on to the first open one wherever the current
	// one went without an answer moving it on.
	const NO_REPORT = JSON.stringify({ open: [], outdated: [], undrawn: [] } satisfies ReviewDrawn);
	let drewReport = NO_REPORT;
	let drewOrder = $state.raw<readonly string[]>([]);
	let drewOutdated = $state.raw<readonly string[]>([]);
	$effect(() => {
		void reviewing.report;
		let live = true;
		void tick().then(() => {
			if (!live || !span.alive) return;
			const report = reviewing.report;
			drewOrder = report.open;
			drewOutdated = report.outdated;
			if (reviewing.lit === undefined && report.open.length) {
				reviewing.reveal(report.open[0]);
				void reveal(report.open[0], false, true);
			}
			const joined = JSON.stringify(report);
			if (joined === drewReport) return;
			drewReport = joined;
			onReviewDrawn?.(report);
		});
		return () => {
			live = false;
		};
	});
	/**
	 * Make the next open change current after `id`'s answer, in `order` as it stood before the
	 * answer, round from the end. The pane scrolls only where that change is out of comfortable
	 * view, and neither the focus nor the caret moves.
	 */
	function advanceFrom(id: string, order: readonly string[]): void {
		const next = nextOpen(order, id, new Set(reviewing.items.map((item) => item.id)));
		if (next === undefined) return;
		typing = false;
		reviewing.reveal(next);
		void reveal(next, false, true);
	}
	/** The item a step last went to, and where it stood in the order then, so a step from an
	 *  item since answered goes on from its place. */
	let stepped: { id: string; index: number } | undefined;
	async function step(dir: 1 | -1, focus: boolean, group?: string): Promise<string | undefined> {
		if (!span.alive) return undefined;
		const order = reviewing.order;
		const index = stepIn(
			order,
			dir,
			reviewing.lit ?? stepped?.id,
			stepped?.index,
			group === undefined ? undefined : inGroup(group)
		);
		if (index === undefined) return undefined;
		const id = order[index];
		stepped = { id, index };
		typing = false;
		await reveal(id, focus, true);
		return id;
	}

	// ── The review keys: the editor's wherever the focus is while a review is open ──────
	/** Answer the current change, as its card would. False with none open. */
	function answerCurrent(action: 'accept' | 'dismiss'): boolean {
		const id = reviewing.lit;
		if (id === undefined) return false;
		const at = document.activeElement;
		const held = at instanceof Element && reviewIds(at.closest(THING)).includes(id);
		if (!answerReview([id], action).length) return false;
		// A change that is a thing goes with its answer, and the focus it held with it: the focus
		// goes on to the next change, as a step would take it.
		if (held)
			void tick().then(() => {
				const next = reviewing.lit;
				if (next !== undefined && !rootEl?.contains(document.activeElement))
					void reveal(next, true, true);
			});
		return true;
	}
	/** An answer key: the card's, so it answers only a change whose card stands whole in view. A
	 *  press with the change or its card out of view, or the card out of the way of the reader's
	 *  typing, brings both back, and the next answers. */
	function answerByKey(action: 'accept' | 'dismiss'): boolean {
		const id = reviewing.lit;
		if (id === undefined) return false;
		if (!typing && inView(id) && (answerCard?.standsInView() ?? true)) {
			answerCurrent(action);
			return true;
		}
		typing = false;
		asked = action;
		void reveal(id, false, false);
		return true;
	}
	/** The answer key whose press only brought the card, which the card's hint for it shows. */
	let asked = $state<'accept' | 'dismiss' | undefined>();
	$effect(() => {
		void reviewing.lit;
		asked = undefined;
	});
	/** An answer key's fresh press. Its repeats are never an answer: a held key answers once. */
	function answerKey(action: 'accept' | 'dismiss'): boolean {
		if (repeat) return false;
		answered = answerByKey(action);
		return answered;
	}
	/** The review took the press being matched as an answer key's. */
	let answered = false;
	/** The chord of the answer key the review took and the keyboard may still repeat, whose
	 *  repeats it swallows even once no change is left, so none falls through to a leaf. */
	let heldChord: string | undefined;
	const chordOf = (e: KeyboardEvent): string =>
		`${e.key}:${+e.metaKey}${+e.ctrlKey}${+e.altKey}${+e.shiftKey}`;
	let answerCard = $state<ReviewCard | undefined>();
	const reviewKeys = keydownHandler({
		[REVIEW_KEYS.accept]: () => answerKey('accept'),
		[REVIEW_KEYS.dismiss]: () => answerKey('dismiss'),
		[REVIEW_KEYS.acceptAll]: () => {
			if (repeat || !barHost) return false;
			answered = reviewing.answer('all', 'accept').length > 0;
			return answered;
		},
		[REVIEW_KEYS.next]: () => {
			void step(1, inside);
			return true;
		},
		[REVIEW_KEYS.previous]: () => {
			void step(-1, inside);
			return true;
		},
		'Alt-F10': () => {
			const id = reviewing.lit;
			if (!answerCard || id === undefined || document.getSelection()?.isCollapsed === false)
				return false;
			void enterCard(id);
			return true;
		}
	});
	/** The review key being matched, by the name a host's text box hands it over by. */
	let named: ReviewKeyName | undefined;
	const reviewKeyName = keydownHandler(
		Object.fromEntries(
			(['accept', 'acceptAll', 'dismiss', 'next', 'previous'] as const).map((key) => [
				REVIEW_KEYS[key],
				() => {
					named = key === 'acceptAll' ? 'accept' : key;
					return true;
				}
			])
		)
	);
	/** Alt-F10: the card brought back from wherever typing or a scroll put it, then entered. */
	async function enterCard(id: string): Promise<void> {
		typing = false;
		if (!inView(id) || !(answerCard?.standsInView() ?? true)) await reveal(id, false, false);
		await tick();
		// A reveal glides, and the card is entered once it stands in the pane.
		for (let frame = 0; frame < ENTER_FRAMES && reviewing.lit === id; frame++) {
			if (await answerCard?.enter()) return;
			await new Promise(requestAnimationFrame);
		}
	}
	/** How many frames Alt-F10 waits for a reveal's scroll to bring the card into the pane. */
	const ENTER_FRAMES = 90;
	/** Whether the key being matched was pressed inside the editor, where a step takes the caret
	 *  with it. */
	let inside = false;
	/** Whether the key being matched is the keyboard's repeat of a held one. */
	let repeat = false;
	/** The review keys, captured on the document ahead of a leaf's arrows and a host's own keys. */
	function onReviewKey(e: KeyboardEvent): void {
		if (!e.repeat) {
			asked = undefined;
			heldChord = undefined;
		} else if (heldChord === chordOf(e)) {
			e.preventDefault();
			e.stopPropagation();
			return;
		}
		if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
		if (reviewing.lit === undefined || !rootEl) return;
		named = undefined;
		reviewKeyName({} as never, e);
		if (!reviewKeysHeard(e.target, rootEl, named)) return;
		inside = rootEl.contains(e.target as Node);
		repeat = e.repeat;
		answered = false;
		// The bindings read no view: this is `prosemirror-keymap`'s chord matcher alone.
		if (!reviewKeys({} as never, e)) return;
		if (answered) heldChord = chordOf(e);
		e.preventDefault();
		e.stopPropagation();
	}

	/** The reader is typing: the card keeps out of the way until the pointer moves, the caret
	 *  lands on a change, the focus moves to another leaf or place, or an answer key or Alt-F10
	 *  asks for it. */
	let typing = $state(false);
	let pointerAt = { x: NaN, y: NaN };
	function onTyped(e: KeyboardEvent): void {
		if (reviewing.lit === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.target instanceof Element && e.target.closest('.qm-review-card')) return;
		if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter')
			typing = true;
	}
	function onPointerMove(e: PointerEvent): void {
		asked = undefined;
		if (!typing) {
			pointerAt = { x: e.clientX, y: e.clientY };
			return;
		}
		const moved = Math.abs(e.clientX - pointerAt.x) + Math.abs(e.clientY - pointerAt.y);
		pointerAt = { x: e.clientX, y: e.clientY };
		if (moved >= MOVED_PX) typing = false;
	}
	/** How far, in px, the pointer moves before it means to: a hand resting on a trackpad
	 *  jitters by less. */
	const MOVED_PX = 3;
	/** The items an element draws: one for a piece of a change, several for a control that
	 *  marks a proposal for each place inside it. */
	function reviewIds(el: Element | null | undefined): string[] {
		return el?.getAttribute('data-qm-review')?.split(' ').filter(Boolean) ?? [];
	}
	/** A press on a change makes it current at once, and a press elsewhere the change nearest it
	 *  in its place (`placeOf`). */
	function onPick(e: PointerEvent): void {
		const target = e.target instanceof Element ? e.target : null;
		if (target && !nameAt(target)) pickNear(target);
	}
	/** The focus arriving from elsewhere on the page, not handed back from a surface floating over
	 *  the editor, is a press by another hand: on a change it names it, and elsewhere the change
	 *  nearest it in its place. Moving from one leaf or place to another ends the writing the
	 *  card stood aside for. A leaf of words that draws changes of its own names them from its
	 *  caret (`review-caret.ts`). */
	function onArrive(e: FocusEvent): void {
		const target = e.target instanceof Element ? e.target : null;
		const from = e.relatedTarget instanceof Element ? e.relatedTarget : null;
		if (!target || !from || from.closest('.qm-popover-surface')) return;
		if (
			from.closest('.ProseMirror') !== target.closest('.ProseMirror') ||
			placeOf(from) !== placeOf(target)
		)
			typing = false;
		if (target.closest('.ProseMirror')?.querySelector('[data-qm-review]')) return;
		const marked = target.closest('[data-qm-review]');
		if (marked && openIds(marked).length) {
			if (!marked.contains(from)) nameAt(target);
			return;
		}
		const place = placeOf(target);
		if (place && !place.contains(from)) pickNear(target);
	}
	/** The card last pressed or focused in, whose controls show where no pointer hovers
	 *  (`CardControls`). It outlives the focus, which goes with a phone's keyboard. */
	let currentCard = $state<CardId | undefined>(undefined);
	function onEnterCard(e: Event): void {
		const card = e.target instanceof Element ? e.target.closest('.qm-card') : null;
		if (!card) return;
		const at = slotEls.findIndex((slot) => slot?.contains(card));
		currentCard = model.cards[at]?.id;
	}
	/** The focus left the editor: the reader is no longer writing in it. */
	function onLeave(e: FocusEvent): void {
		if (e.relatedTarget instanceof Node && rootEl?.contains(e.relatedTarget)) return;
		typing = false;
		onFocusLeave?.();
	}
	/** The open items `el` draws. */
	function openIds(el: Element): string[] {
		return reviewIds(el).filter((id) => reviewing.items.some((item) => item.id === id));
	}
	/** Make current the open change `el` stands in, the current one where it stands in several.
	 *  False where it stands in none. */
	function nameAt(el: Element): boolean {
		const ids = openIds(el.closest('[data-qm-review]') ?? el);
		if (!ids.length) return false;
		typing = false;
		reviewing.reveal(ids.includes(reviewing.lit ?? '') ? reviewing.lit! : ids[0]);
		return true;
	}
	/** Where a reader arriving at `el` means to work: the list it is a row of, else the control it
	 *  is in, a record's property as much as a field. A group or a record holding properties is
	 *  no place, so its header and the gaps between its properties name nothing. */
	function placeOf(el: Element): Element | undefined {
		const row = el.closest('.qm-array-row');
		if (row?.parentElement)
			return row.parentElement.closest('.qm-object-prop, .qm-field') ?? undefined;
		const place = el.closest('.qm-object-prop, .qm-field');
		return place?.matches('.qm-field') && place.querySelector('.qm-object-prop')
			? undefined
			: (place ?? undefined);
	}
	/** Make the change in `target`'s place nearest it current, the fewest rows away and then the
	 *  fewest pixels across, the current item being another place's. A leaf of words that draws
	 *  changes of its own names them from its caret (`review-caret.ts`). */
	function pickNear(target: Element): void {
		if (target.closest('.ProseMirror')?.querySelector('[data-qm-review]')) return;
		const place = placeOf(target);
		if (!place) return;
		const open = new Set(reviewing.order);
		const marks = [...place.querySelectorAll('[data-qm-review]')].filter((el) =>
			reviewIds(el).some((id) => open.has(id))
		);
		if (!marks.length) return;
		if (reviewing.lit !== undefined && marks.some((el) => reviewIds(el).includes(reviewing.lit!)))
			return;
		const at = target.getBoundingClientRect();
		const gap = (a: number, b: number, c: number, d: number): number =>
			b < c ? c - b : d < a ? a - d : 0;
		let best: { el: Element; down: number; across: number } | undefined;
		for (const el of marks) {
			const r = el.getBoundingClientRect();
			const down = gap(at.top, at.bottom, r.top, r.bottom);
			const across = gap(at.left, at.right, r.left, r.right);
			if (!best || down < best.down || (down === best.down && across < best.across))
				best = { el, down, across };
		}
		const id = best && reviewIds(best.el).find((id) => open.has(id));
		if (id) reviewing.reveal(id);
	}
	/** What the change `id` is to: the field it is drawn in, the body, or the card it adds or
	 *  takes out. */
	function reviewName(id: string): string {
		const item = reviewing.items.find((it) => it.id === id);
		if (!item) return '';
		if ('add' in item) return `${merged.reviewNewCard}, ${previewOf(item).name}`;
		if ('remove' in item) {
			const c = model.cards.find((c) => reviewing.cards.removes.get(c.id)?.id === id);
			return c ? `${merged.reviewRemoveCard}, ${nameOf(c)}` : '';
		}
		if (addrForFieldPath(item.field)?.field == null && byBlocks(item)) return merged.bodyLabel;
		const key = reviewed(item.field);
		if (!key?.field) return '';
		const isDocument = key.card === undefined;
		const card = isDocument ? model.document : model.cards[cardIndexOf(key.card as CardId)];
		const schema = schemaOf(quill)[isDocument ? 'document' : (card?.kind ?? '')];
		const sub = schema?.fields[key.field];
		return sub ? labelOf(key.field, sub) : humanize(key.field);
	}
	/** Whether accepting the current change takes writing of the reader's: an addition that meets
	 *  it goes in beside it. */
	const reviewReplaces = $derived.by(() => {
		const item = reviewing.items.find((it) => it.id === reviewing.lit);
		return !!item && drewOutdated.includes(item.id) && !('insert' in item) && !('ahead' in item);
	});
	/** The host's box for the review bar, which is in the page only once the host has mounted. */
	let barHost = $state.raw<HTMLElement | undefined>();
	$effect(() => {
		barHost = reviewBar?.();
	});
	/** Which of the open changes, from 1, is the current one; 0 for none. */
	const reviewAt = $derived(reviewing.lit === undefined ? 0 : drewOrder.indexOf(reviewing.lit) + 1);
	/** Where the current change stands and what it is to, for a screen reader to hear on each
	 *  step. */
	const reviewPlace = $derived(
		reviewAt && merged.reviewPosition(reviewAt, drewOrder.length, reviewName(reviewing.lit!))
	);
	// Card handles, for `setCaret`'s reveal hop: the one thing a leaf's own controller
	// cannot do, since which group is open is the card's state (Card §revealLeaf).
	type CardHandle = {
		revealLeaf(key: string): void;
		scrollIntoViewCard(block: ScrollLogicalPosition): void;
		focusHeader(): void;
	};
	let documentCard = $state<CardHandle | undefined>(undefined);
	let cardRefs = $state<(CardHandle | undefined)[]>([]);
	/** The slot each card sits in: what a reorder animates, and so what the post-mutation
	 *  scroll waits on before it measures anything. */
	let slotEls = $state<(HTMLElement | undefined)[]>([]);
	/** The stack's own element: it carries `data-qm-root`, so it is what the kind
	 * menu portals into, the way each leaf's surface resolves its nearest root. */
	let rootEl = $state<HTMLElement | undefined>(undefined);

	// ── Focus + bridge outputs ──────────────────────────────────────────────────
	// `activeCardId` is the id-keyed half of `activeAddr` (whose `card` is positional),
	// and it feeds lookups only: the `activeController` seam below, and the clear on
	// delete. Nothing draws it: a card's active treatment is its controls' reveal,
	// which the card reads off `:focus-within`.
	let activeAddr = $state<Addr | undefined>(undefined);
	let activeCardId = $state<CardId | undefined>(undefined);

	/** Snapshot a (possibly getter-backed) addr to a plain, index-resolved value. */
	function normalize(addr: Addr): Addr {
		const card = addr.card;
		return card != null ? { card, field: addr.field } : { field: addr.field };
	}
	function handleFocus(addr: Addr, steps: readonly PathStep[] = []): void {
		const plain = normalize(addr);
		activeAddr = plain;
		activeCardId = cardIdOf(plain);
		// The arrival ends the caret memo's run (`lastCaretField` below): a leaf returned
		// to at the offset it still names has to report again.
		lastCaretField = undefined;
		lastCaretPos = undefined;
		if (activeCardId != null) spot = { card: activeCardId, name: plain.field ?? BODY, steps };
		claim();
		const field = pathFor(plain, steps);
		// Both halves or neither: a stale addr names no path and no live card.
		if (field != null && activeCardId != null)
			onActiveLeafChange?.({
				field,
				cardId: activeCardId,
				...(byPointer(rootEl) && document.activeElement?.matches('.qm-array-row')
					? { unmarked: true }
					: {})
			});
	}
	/** No card kinds are read for a document-card address; the shared empty stands in so the
	 *  common case allocates nothing. */
	const NO_KINDS: readonly string[] = [];
	/**
	 * The live kinds by content index, off the derived card tree rather than
	 * `doc.cards`: they are already in hand, and `doc.cards` serializes every card on
	 * each read, which is not a thing to do per keystroke.
	 */
	function liveKinds(): string[] {
		return model.cards.map((c) => c.kind);
	}
	/**
	 * A leaf's canonical `DocPath`, `steps` down from the field. `undefined` for an
	 * address outside the live card array (a stale addr: drop rather than mis-target).
	 */
	function pathFor(addr: Addr, steps: readonly PathStep[] = []): DocPath | undefined {
		return fieldPathForAddr(addr, addr.card == null ? NO_KINDS : liveKinds(), steps);
	}
	// The last place reported, so a caret that did not move is not news. A leaf fires
	// one caret signal per transaction, and a transaction need not have moved the
	// caret to exist: a mark toggle over the same range, an anchor op, a plugin's own
	// bookkeeping. The memo is the editor's rather than each leaf's, because a place
	// spans leaves: a caret that leaves `document.body` at 5 for a card leaf and comes
	// back to 5 made two moves, and a per-leaf memo would swallow the second. An edit
	// that reflows the page under a caret holding its offset is the case this drops,
	// and a preview does not need the signal to answer it: the place is unchanged, so
	// the one it already followed is the one its recompile re-locates.
	//
	// A focus clears it, and must: a focus into a leaf with no caret to report ends a
	// consumer's follow, and the return to the
	// offset the memo still names is the only thing that would restart it.
	let lastCaretField: DocPath | undefined;
	let lastCaretPos: number | undefined;
	function handleCaret(addr: Addr, pos: number): void {
		const plain = normalize(addr);
		const field = pathFor(plain);
		if (field == null) return;
		const card = cardIdOf(plain);
		if (card !== undefined) history.rest((spot = { card, name: plain.field ?? BODY, pos }));
		if (field === lastCaretField && pos === lastCaretPos) return;
		lastCaretField = field;
		lastCaretPos = pos;
		onCaretMove?.({ field, pos });
	}
	/** A prose leaf's own commit: the third change lane, and the one that must not
	 *  bump `revision` (see {@link bump}). */
	function proseChanged(addr: Addr, wrote?: Wrote): void {
		const plain = normalize(addr);
		const cardId = cardIdOf(plain);
		if (cardId == null) return;
		refreshTitle(plain, cardId);
		const name = plain.field ?? BODY;
		if (wrote && 'receipt' in wrote) history.wrote(cardId, name, wrote, howOf(cardId, name, true));
		else if (wrote) history.set(cardId, name, wrote.was, howOf(cardId, name, true, wrote.before));
		recount();
		reviewing.edited(cardId);
		onChange?.({ source: 'prose', cardId, path: pathFor(plain) });
	}

	/** The titles typed since the last derive, by session key: the one piece of the model a prose
	 *  commit moves, held beside it and dropped on the next bump, which reads the document. */
	let liveTitles = $state<Record<CardId, string>>({});
	function refreshTitle({ card: at, field }: Addr, cardId: CardId): void {
		if (field !== TITLE || typeof at !== 'number') return;
		liveTitles = { ...liveTitles, [cardId]: titleText(doc.card(at).title) };
	}
	/** `c` with the title as typed. */
	function titled(c: CardModel): CardModel {
		const title = liveTitles[c.id] ?? c.title;
		return title === c.title ? c : { ...c, title };
	}
	const nameOf = (c: CardModel): string => titled(c).title.trim() || c.name;

	// ── Commit routing ──────────────────────────────────────────────────────────
	// Scalars / arrays / objects → the typed writer (schema-checked); a cleared entry
	// arrives as `undefined` and takes the unset lane instead. Prose leaves commit
	// themselves via the codec (`apply`) and do not pass through here.
	//
	// A bad value makes `writer.set` throw a `QuillmarkError` whose `diagnostics[0]`
	// carries a `code` and a canonical `path` (`edit::field_coercion_failed` at
	// `document.font_size`, `edit::unknown_field`). That diagnostic is surfaced verbatim,
	// under a key minted from the address being committed rather than parsed from the
	// positional path, so it survives a later card reorder. Nothing gates: the document
	// is unchanged on throw, per the boundary's transactional contract, and editing
	// continues.
	function commitScalar(id: string, isDocument: boolean, name: string, value: unknown): boolean {
		const key: FieldKey = { card: isDocument ? undefined : id, field: name };
		const keyStr = fieldKeyToString(key);
		try {
			// `undefined` is the unset rung: removing the field leaves Quillmark's authored ›
			// `default:` › blank-fill resolve to render the default, where writing one bakes a
			// snapshot the schema cannot track (quillmark/INVARIANTS §"The commitment ladder":
			// Quillmark never writes a default; the editor writes one only as the edit that
			// takes it).
			const card = isDocument ? undefined : cardIndexOf(id);
			if (card !== undefined && card < 0) return false;
			const was = storedAt(quill, doc, { card, field: name });
			writeAt(quill, doc, { card, field: name }, value);
			commitErrors.delete(keyStr);
			drafts.delete(keyStr);
			fieldCommitted(id, isDocument, name, value);
			const at = document.activeElement;
			history.set(id, name, was, howOf(id, name, !!at && textBox(at)));
			report('field', id, makeAddr(id, isDocument, name));
			return true;
		} catch (e) {
			const refusal: Diagnostic = (isQuillmarkError(e) ? e.diagnostics[0] : undefined) ?? {
				severity: 'error',
				message: errorMessage(e)
			};
			const cells = refusedCells(makeAddr(id, isDocument, name), value);
			const args = typeof value === 'string' ? { ...refusal.args, value } : refusal.args;
			commitErrors.set(keyStr, {
				key,
				diagnostics: cells.length ? cells : [{ ...refusal, ...(args && { args }) }],
				over: storedValue(id, isDocument, name)
			});
			const control = leaves.control(keyStr)?.el;
			refused = box && control?.contains(box.el) ? box.el : control;
			tellHistory();
			// Both channels, deliberately: the diagnostic pins to the field on
			// screen, the error reaches the app's sink (core/errors.ts).
			reportError(onError, {
				code: 'commit-refused',
				severity: 'error',
				message: `write to ${name} refused: ${errorMessage(e)}`,
				cause: e,
				path: pathFor(makeAddr(id, isDocument, name))
			});
			return false;
		}
	}
	/** The cells a container is refused for. The refusal names the field alone, so a copy of the
	 *  document holding the value is validated, which names each cell by its path. */
	function refusedCells(addr: Addr, value: unknown): Diagnostic[] {
		if (typeof value !== 'object' || value === null) return [];
		const path = pathFor(addr);
		if (!path) return [];
		const copy = doc.clone();
		try {
			copy.unchecked.storeField(addr, value);
			return quill
				.validate(copy)
				.filter(
					(d) =>
						d.severity === 'error' &&
						(d.path?.startsWith(`${path}.`) || d.path?.startsWith(`${path}[`))
				)
				.map((d) => {
					const held = valueIn(value, nestedAddrForFieldPath(d.path!)?.steps ?? []);
					return typeof held === 'string' ? { ...d, args: { value: held, ...d.args } } : d;
				});
		} catch {
			return [];
		} finally {
			copy.free();
		}
	}
	/** A control's commit: a container the writer refuses stands as the field's draft. */
	function commitControl(id: string, isDocument: boolean, name: string, value: unknown): void {
		if (commitScalar(id, isDocument, name, value)) return;
		if (typeof value !== 'object' || value === null) return;
		if (!isDocument && cardIndexOf(id) < 0) return;
		const over = storedValue(id, isDocument, name);
		const key = fieldKeyToString({ card: isDocument ? undefined : id, field: name });
		drafts.set(key, { card: id, name, value, over });
	}

	// ── Structure mutators (resolve id→index here, then reorder ids in lockstep) ──
	const tripsOf = (id: string): Animation[] => {
		const slot = slotEls[cardIndexOf(id)];
		return slot ? reorderTrips(slot) : [];
	};
	/**
	 * Scroll the card `id` into view once the mutation that placed it has rendered:
	 * on a document of any length an insert lands off-screen, and a
	 * viewport that does not follow reads as nothing happening.
	 *
	 * Coalesced on the last call: each takes a ticket and a continuation holding a stale
	 * one drops out, so two mutations inside a tick run one smooth scroll to the last of
	 * them rather than two fighting over the same scroller. A ticket rather than the id
	 * being scrolled to, because an insert and a move of the *same* card are two calls
	 * naming one id, on different terms — `center` against `nearest`.
	 */
	let scrollTicket = 0;
	async function scrollCardIntoView(id: string, block: ScrollLogicalPosition): Promise<boolean> {
		const ticket = ++scrollTicket;
		if (!(await span.resumes(tick()))) return false;
		if (ticket !== scrollTicket) return false;
		// A reorder is running by this flush and holds the slot at its pre-move position
		// for the length of the trip (`motion.ts`), so asking now measures the box the
		// card is leaving — where a `nearest` would take the stack back to for the card
		// that moved in from off screen. The trip says the card moved; the scroll follows
		// it to where it landed. `allSettled`, because a second reorder cancels the first
		// and a cancelled run rejects.
		const trips = tripsOf(id);
		if (trips.length) {
			if (!(await span.resumes(Promise.allSettled(trips.map((trip) => trip.finished)))))
				return false;
			if (ticket !== scrollTicket) return false;
		}
		const i = cardIndexOf(id);
		if (i < 0) return false;
		cardRefs[i]?.scrollIntoViewCard(block);
		return true;
	}
	/** Returns the new card's session key, or `undefined` when the kind seeds nothing
	 *  or the insert threw: what `insertCard` hands a host that wants to track it. The
	 *  strip's own add `land`s focus in the new card; a host's leaves focus where it is. */
	function addCard(atIndex: number, kind: string, land = false): CardId | undefined {
		try {
			const overlay = doc.seedOverlay(kind);
			const card = quill.seedCard(kind, overlay);
			if (!card) return undefined;
			const from = document.activeElement;
			const id = seq.next();
			written.insert(id, card, atIndex);
			history.inserted(id, { from: spot });
			bump('structure', id, atIndex, { op: 'insert', at: atIndex });
			// Centred: the new card is the subject, and the neighbours it landed between
			// are what say where it went.
			const scrolled = scrollCardIntoView(id, 'center');
			if (land) void landInCard(id, scrolled, from);
			return id;
		} catch (e) {
			reportError(onError, {
				code: 'card-op-failed',
				severity: 'error',
				message: `adding a ${kind} card failed: ${errorMessage(e)}`,
				cause: e
			});
			return undefined;
		}
	}
	/**
	 * Focus the card the strip just added: its title where the page prints one, selected, so what is
	 * typed next names it, else its first field, else its body.
	 *
	 * A title takes it as the centring scroll starts, without a scroll of its own, so nothing typed
	 * in between is lost. A field takes it once that scroll has run: revealing one scrolls too, which
	 * cuts a smooth scroll short. A focus that went elsewhere meanwhile was the user's, and stays.
	 */
	async function landInCard(
		id: CardId,
		scrolled: Promise<boolean>,
		from: Element | null
	): Promise<void> {
		if (!(await scrolled)) return;
		if (cardIndexOf(id) < 0) return;
		const titled = headed.has(doc.card(cardIndexOf(id)).kind);
		if (!titled && !(await span.resumes(scrollSettled()))) return;
		const now = document.activeElement;
		if (now !== from && now !== document.body) return;
		const at = cardIndexOf(id);
		if (at < 0) return;
		const title = titled ? proseOf(id, TITLE) : undefined;
		if (title) title.selectAll({ scroll: false });
		else await landPast(id);
	}
	/** The second press of a double press on an add button falls on the title the first one brought
	 *  under it, and would take the place of its selection. */
	function onSecondPress(e: MouseEvent): void {
		const selection = getActiveLeaf()?.views.view.state.selection;
		if (!selection || !justOffered(selection)) return;
		if (!(e.target as Element).closest('.ProseMirror')) return;
		e.preventDefault();
		e.stopPropagation();
	}
	/** Enter from a title: to the text the card holds, or its first field without one. */
	function enterFromTitle(id: CardId): void {
		const body = proseOf(id);
		if (body) body.setCaretFirst();
		else void landPast(id);
	}
	const ARROWS: Record<string, { side: -1 | 1; vertical: boolean }> = {
		ArrowUp: { side: -1, vertical: true },
		ArrowDown: { side: 1, vertical: true },
		ArrowLeft: { side: -1, vertical: false },
		ArrowRight: { side: 1, vertical: false }
	};
	/** An arrow at the edge of a title or a body goes on to the one before or after it, past the
	 *  fields between, as Enter in a title does. */
	function onArrow(e: KeyboardEvent): void {
		const arrow = ARROWS[e.key];
		if (!arrow || e.defaultPrevented || e.isComposing) return;
		if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
		const at = (e.target as Element).closest('.ProseMirror');
		const texts = (['document', ...cardIds] as CardId[])
			.flatMap((id) => [proseOf(id, TITLE), proseOf(id)])
			.filter((leaf) => leaf !== undefined);
		const i = texts.findIndex((leaf) => at?.parentElement === leaf.el);
		const next = i < 0 ? undefined : texts[i + arrow.side];
		const x = next && texts[i]!.atEdge(arrow.side, arrow.vertical);
		if (x === undefined) return;
		e.preventDefault();
		next!.arrive(arrow.side, arrow.vertical ? x : undefined);
	}
	/** Focus what card `id` holds past its title. */
	async function landPast(id: CardId): Promise<void> {
		const at = cardIndexOf(id);
		const shown = model.cards[at];
		if (!shown) return;
		const past = titleOf(shown.sections) ? shown.sections.slice(1) : shown.sections;
		const first = (past.find((s) => s.group == null) ?? past[0])?.fields[0];
		const path = first || shown.hasBody ? pathFor({ card: at, field: first?.name }) : undefined;
		const found = path && (await revealLeaf(path));
		if (found) await land(found, undefined);
		else cardRefs[cardIndexOf(id)]?.focusHeader();
	}
	// A kind picked off the menu lands focus in the card it added, so the menu's close
	// hands none back to its trigger; an Escape out of the menu still does.
	let picked = false;
	function addPicked(atIndex: number, kind: string): void {
		picked = addCard(atIndex, kind, true) != null;
	}

	// The list gesture's arming window (`motion.ts`): the reconcile that moves a slot is
	// the trip, and every other reconcile that happens to move one is not.
	const arm = reorderArm();
	span.onEnd(arm.cancel);

	function moveCardById(id: string, dir: -1 | 1, held = false): void {
		const from = cardIndexOf(id);
		if (from < 0) return;
		shiftCard(from, from + dir, held);
	}
	/** A move by an arrow. A pointer's press holds the arrow where it was pressed (`hold.ts`), so
	 *  the next one moves the card on where the page has room to scroll. */
	function pressMove(id: string, dir: -1 | 1, e: MouseEvent): void {
		// `detail` is 0 for a press no pointer made.
		if (e.detail === 0) return moveCardById(id, dir);
		holdStill(
			e.currentTarget as HTMLElement,
			() => moveCardById(id, dir, true),
			() => tripsOf(id).length > 0
		);
		const slot = slotEls[cardIndexOf(id)];
		if (slot) leadTrip(slot);
	}
	/** `held`: the page scrolls with the card already. */
	function shiftCard(from: number, to: number, held: boolean): boolean {
		if (to < 0 || to >= doc.cardCount) return false;
		const id = cardIds[from]!;
		const focused = document.activeElement;
		const within = focused instanceof HTMLElement && slotEls[from]?.contains(focused);
		const order = cardIds;
		written.move(id, to);
		history.moved(id, order, { from: spot });
		bump('structure', id, to, { op: 'move', from, to });
		if (within) void keepFocus(focused);
		// `nearest`: the card was already in view and only needs to stay there, so one
		// that never left the viewport moves it not at all.
		if (!held) void scrollCardIntoView(id, 'nearest');
		const shown = model.cards[to];
		if (shown) told = merged.cardMoved(nameOf(shown), to + 1, cardIds.length);
		return true;
	}
	/** Give the focus back to the control a move was made from. The reconcile reorders by
	 *  re-inserting slots, and a re-inserted node loses the focus to the page's body with no
	 *  blur to say so; which of two swapped slots it re-inserts is its own choice. */
	async function keepFocus(el: HTMLElement): Promise<void> {
		if (!(await span.resumes(tick()))) return;
		if (el.isConnected && document.activeElement !== el) el.focus({ preventScroll: true });
	}
	/** A deleted card's place is taken by the next, its delete under the same finger, so a press
	 *  this soon after a delete is the second half of a double tap. */
	let deletedAt = -Infinity;
	function removeCardById(id: string): void {
		const i = cardIndexOf(id);
		if (i < 0) return;
		// Held visibly, which a pointer's press on delete is not: some engines focus a
		// pressed button, and the hand-on is the keyboard's.
		const focused = document.activeElement;
		const held = !!focused && !!slotEls[i]?.contains(focused) && focused.matches(':focus-visible');
		const { kind } = doc.card(i);
		const shown = model.cards[i];
		const name = shown ? nameOf(shown) : kindTitle(schemaOf(quill)[kind], kind);
		takeOut(id);
		// No addr: the removed card has none left and every survivor's shifted. The
		// stack changed, not a leaf, and the id is the only handle the removal leaves.
		bump('structure', id, undefined, { op: 'remove', at: i });
		notice.say(merged.undoDeleted(name), true);
		if (held) void focusAfterRemove(i);
	}
	/** The leaf of card `id`'s field or body, `document`'s under its own id. */
	const proseOf = (id: CardId, field?: string) =>
		leaves.prose(fieldKeyToString({ card: id === 'document' ? undefined : id, field }));
	/** Card `at`, or `document` before the first. */
	const cardAt = (at: number) => (at < 0 ? doc.documentCard : doc.card(at));
	/** Write card `at`'s body whole, its leaf reading it back outside its own history. */
	function writeBody(at: number, content: Content): Changed {
		const before = cardAt(at).body;
		const receipt = doc.replace(at < 0 ? {} : { card: doc.cardId(at) }, content);
		proseOf(cardIds[at] ?? 'document')?.applyExternal();
		return { receipt, before, value: cardAt(at).body };
	}
	const bodyChanged = (at: number): void => proseChanged(at < 0 ? {} : { card: at });
	/** Put the caret at `pos` in a prose leaf of card `id` once the tree has drawn it. */
	async function caretIn(id: CardId, field: string | undefined, pos: number): Promise<void> {
		if (!(await span.resumes(tick()))) return;
		proseOf(id, field)?.setCaret(pos);
	}
	/** Go to the title of a card just started: selected where the card came with it, so typing
	 *  replaces it, the caret at its head where `cut` holds the writer's own words. */
	async function landTitle(id: CardId, cut: KindCut): Promise<void> {
		if (typed(cut)) return caretIn(id, TITLE, 0);
		if (await span.resumes(tick())) proseOf(id, TITLE)?.selectAll();
	}
	const typed = (cut: KindCut): boolean => !!cut.title?.text.trim();
	/** Start a section at the line `cut` names, holding the text under it, the caret going on to
	 *  that text: Enter ended the title. A line with no words goes to the title instead. */
	function splitCard(id: CardId, cut: SectionCut): boolean {
		const added = sections && startCard(id, sections, cut);
		if (added) void landSplit(added, cut);
		return !!added;
	}
	async function landSplit(id: CardId, cut: KindCut): Promise<void> {
		if (!typed(cut)) return landTitle(id, cut);
		if (await span.resumes(tick())) proseOf(id)?.setCaretFirst();
	}
	/** Start a card of a kind picked or written, the caret going on to its title, or to its text past a
	 *  title typed with it. */
	function startKind(id: CardId, kind: string, cut: KindCut): boolean {
		const from = document.activeElement;
		const added = startCard(id, kind, cut);
		if (!added) return false;
		const scrolled = scrollCardIntoView(added, 'nearest');
		if (!cut.picked && cut.title && bodyEnabled(schemaOf(quill)[kind])) void landSplit(added, cut);
		else if (headed.has(kind)) void landTitle(added, cut);
		else void landInCard(added, scrolled, from);
		return true;
	}
	function startCard(id: CardId, kind: string, cut: KindCut): CardId | undefined {
		return history.group(() => cardStarted(id, kind, cut));
	}
	function cardStarted(id: CardId, kind: string, cut: KindCut): CardId | undefined {
		const at = cardIndexOf(id);
		if (at < 0 && id !== 'document') return undefined;
		const seeded = quill.seedCard(kind, doc.seedOverlay(kind));
		if (!seeded) return undefined;
		const before = cardAt(at).body;
		let cutOff: Changed;
		try {
			cutOff = writeBody(at, cut.before);
			const title = typed(cut) ? cut.title : seeded.title;
			const { after = seeded.body } = cut;
			doc.unchecked.insertCard({ ...seeded, title, body: after }, at + 1);
		} catch (e) {
			writeBody(at, before);
			reportError(onError, {
				code: 'card-op-failed',
				severity: 'error',
				message: `starting a ${kind} card failed: ${errorMessage(e)}`,
				cause: e
			});
			return undefined;
		}
		const added = seq.next();
		setCards([...cardIds.slice(0, at + 1), added, ...cardIds.slice(at + 1)]);
		history.wrote(id, BODY, cutOff, { from: spot });
		history.inserted(added);
		bump('structure', added, at + 1, { op: 'insert', at: at + 1 });
		bodyChanged(at);
		return added;
	}
	/** What a move or a join did, for a screen reader: neither moves the focus somewhere that says. */
	let told = $state('');
	/** Take card `id` into the one before it, its title a paragraph. */
	function joinCard(id: CardId): boolean {
		return history.group(() => cardJoined(id));
	}
	function cardJoined(id: CardId): boolean {
		const at = cardIndexOf(id);
		if (at < 0 || Object.keys(model.cards[at]?.values ?? {}).some((name) => name !== TITLE))
			return false;
		const prev = cardIds[at - 1] ?? 'document';
		const leaf = proseOf(prev);
		if (!leaf) return false;
		const card = doc.card(at);
		const { content, caret } = leaf.joined(
			card.title ?? { text: '', blocks: [{ id: 'b0', kind: 'para' }] },
			card.body
		);
		const order = cardIds;
		doc.removeCard(at);
		setCards(cardIds.filter((x) => x !== id));
		forget(id);
		history.removed(id, card, order, { from: spot });
		history.wrote(prev, BODY, writeBody(at - 1, content));
		bump('structure', id, undefined, { op: 'remove', at });
		bodyChanged(at - 1);
		void caretIn(prev, undefined, caret);
		told = merged.cardJoined;
		return true;
	}
	/** Drop what the surface holds for a removed card. Ids are never reused, so an entry
	 *  keyed to the gone card is unreachable rather than mis-attributed to whichever card
	 *  takes this position: it needs dropping because nothing else will ever clear it. */
	function forget(id: CardId): void {
		if (activeCardId === id) {
			activeCardId = undefined;
			activeAddr = undefined;
		}
		dropRefused(id, () => true);
	}
	/** Drop the refusals and drafts of card `id`'s fields that `gone` names. */
	function dropRefused(id: CardId, gone: (name: string) => boolean): void {
		for (const [key, { key: at }] of [...commitErrors])
			if (at.card === id && gone(at.field ?? '')) commitErrors.delete(key);
		for (const [key, draft] of [...drafts])
			if (draft.card === id && gone(draft.name)) drafts.delete(key);
	}
	/** Hand the focus a removed card held to the title of the card before it, else the
	 *  one that took its place, else the strip that adds one: a focused node the flush
	 *  drops leaves the focus on the page's body, and the keyboard's place with it. */
	async function focusAfterRemove(at: number): Promise<void> {
		if (!(await span.resumes(tick()))) return;
		if (cardIds.length) cardRefs[Math.max(at - 1, 0)]?.focusHeader();
		else rootEl?.querySelector<HTMLElement>('.qm-add-kind')?.focus();
	}
	/** Write card `id` as a `kind`, its values and its `$id` its own still. Two cards cannot hold one
	 *  `$id` at once, so the original goes first and comes back where `insertCard` refuses: it
	 *  validates the whole card before it mutates, so the document is as it was. */
	function turnInto(id: string, kind: string): void {
		const i = cardIndexOf(id);
		const card = doc.card(i);
		doc.removeCard(i);
		try {
			doc.unchecked.insertCard({ ...card, kind }, i);
		} catch (e) {
			doc.unchecked.insertCard(card, i);
			throw e;
		}
		const [was, now] = [card.kind, kind].map((k) => schemaOf(quill)[k]?.fields ?? {});
		dropRefused(id, (name) => JSON.stringify(was[name]) !== JSON.stringify(now[name]));
	}
	function retypeCardById(id: string, kind: string): void {
		const i = cardIndexOf(id);
		if (i < 0) return;
		try {
			const was = doc.card(i).kind;
			turnInto(id, kind);
			history.retyped(id, was, { from: spot });
			bump('structure', id, i);
		} catch (e) {
			reportError(onError, {
				code: 'card-op-failed',
				severity: 'error',
				message: `retyping the card to ${kind} failed: ${errorMessage(e)}`,
				cause: e
			});
		}
	}
	/** The only write tips make. `undefined` drops the key while any sibling rides through;
	 *  `ext.ts` holds why that matters. */
	function dismissTips(): void {
		patchEditorExt(doc, DOCUMENT_CARD_ADDR, { tips: undefined });
		// Document-level chrome, not a leaf's: no addr, as for a card removal, and no
		// card either. Tips ride `document`'s `$ext` because that is where a document-scoped
		// `$ext` lives, which is not a claim that the document card changed.
		bump('structure');
	}

	// ── Addressing + per-card op bundle ─────────────────────────────────────────
	/** A live card address: `card` is a getter, so a reorder re-targets in place. */
	function cardAddr(id: string, field?: string): Addr {
		return field != null
			? ({
					get card() {
						return cardIndexOf(id);
					},
					field
				} as Addr)
			: ({
					get card() {
						return cardIndexOf(id);
					}
				} as Addr);
	}
	function makeAddr(id: string, isDocument: boolean, field?: string): Addr {
		if (isDocument) return field != null ? { field } : {};
		return cardAddr(id, field);
	}

	// ── Diagnostics routing ────────────────────────
	// Producer #1: quill.validate(doc), re-run every revision.
	const validation = $derived.by(() => {
		revision; // re-run on every mutation
		try {
			return quill.validate(doc);
		} catch (e) {
			reportError(onError, {
				code: 'validate-failed',
				severity: 'error',
				message: `quill.validate threw; this derive contributes no validation diagnostics: ${errorMessage(e)}`,
				cause: e
			});
			return [] as Diagnostic[];
		}
	});

	// All three producers. The two positional ones resolve their `.path` to the live
	// stable-id keying; commit errors are id-keyed already. Nothing is dropped for
	// being unwelcome — diagnostics never gate — but warnings do not draw: only
	// errors reach a control (`routeAndResolve`).
	const standingErrors = $derived.by(() => {
		const fromValidate = routeAndResolve(validation, cardIds);
		const fromExternal = routeAndResolve(diagnostics, cardIds);
		const refused = [...commitErrors.values()]
			.filter(({ key, over }) => {
				const card =
					key.card === undefined
						? standing.document
						: standing.cards[cardIndexOf(key.card as CardId)];
				return !!key.field && valueEqual(card?.values[key.field], over);
			})
			.flatMap(({ key, diagnostics }) => diagnostics.map((diagnostic) => ({ key, diagnostic })));
		return mergeDiagnostics(fromValidate, fromExternal, refused);
	});
	/** The control whose entry is mended and not yet settled. */
	let mended = $state.raw<{ key: string; steps: readonly PathStep[] }>();
	const diagByKey = $derived(
		mended ? withoutErrorsAt(standingErrors, mended.key, mended.steps) : standingErrors
	);
	setMending({
		start(el) {
			const key = leaves.keyOf(el);
			if (key === undefined) return false;
			const steps = stepsTo(el, leaves.control(key)!.el);
			if (withoutErrorsAt(standingErrors, key, steps) === standingErrors) return false;
			mended = { key, steps };
			return true;
		},
		end: () => (mended = undefined)
	});
	function opsFor(id: string, isDocument: boolean) {
		// One identity per field: the leaf registry, the DOM's three names, and the
		// diagnostics map all key off this string, so a leaf, its label and its
		// diagnostics can only ever resolve together.
		const leafKey = (field?: string) =>
			fieldKeyToString({ card: isDocument ? undefined : id, field });
		return {
			makeAddr: (field?: string) => makeAddr(id, isDocument, field),
			leafKey,
			domIds: (field?: string) => fieldDomIds(uid, leafKey(field)),
			panelId: (group: string) => groupPanelId(uid, isDocument ? undefined : id, group),
			commit: (name: string, value: unknown) => commitControl(id, isDocument, name, value),
			drafted: (name: string, value: unknown) =>
				value != null && drafts.get(leafKey(name))?.value === value,
			move: (dir: -1 | 1, e: MouseEvent) => pressMove(id, dir, e),
			remove: (pressed: boolean) => {
				const now = performance.now();
				if (pressed && now - deletedAt < DOUBLE_TAP_MS) return;
				deletedAt = now;
				removeCardById(id);
			},
			split: (cut: SectionCut) => splitCard(id, cut),
			get sectionKind() {
				return sections;
			},
			get offered() {
				return offered;
			},
			start: (kind: string, cut: KindCut) => startKind(id, kind, cut),
			past: () => enterFromTitle(id),
			join: () => joinCard(id),
			retype: (kind: string) => retypeCardById(id, kind),
			diagFor: (field?: string) => diagByKey.get(leafKey(field)),
			enumAllowed: (field: string, value: string, steps?: readonly PathStep[]) =>
				enumOptionAllowed?.(makeAddr(id, isDocument, field), value, steps) ?? true
		};
	}

	// ── The derived card tree (schema × payload join) ───────────────────────────
	function buildCard(
		id: string,
		isDocument: boolean,
		kind: string,
		card: Pick<CardData, 'title' | 'label' | 'payloadItems'>,
		cardSchema: Parameters<typeof cardSections>[0] | undefined,
		rows: ResolvedCardRows
	): CardModel {
		const sections = cardSchema ? titleFirst(cardSections(cardSchema)) : [];
		const hasBody = bodyEnabled(cardSchema);
		return {
			id,
			isDocument,
			kind,
			// `document` always resolves `schema.document`, so it is never unschemable.
			unschemable: !isDocument && !cardSchema,
			title: titleText(card.title),
			label: card.label,
			name: kindTitle(cardSchema, isDocument ? (quill.metadata.name ?? kind) : kind),
			printsTitle: isDocument || headed.has(kind),
			values: isDocument ? documentValues(quill, doc, card) : fieldValues(card),
			provenance: provenanceMap(rows),
			sections,
			hasBody,
			// A body has no `default:`, and invites where an empty control shows nothing: it is a
			// surface to write on, where a control is a value not yet given. The
			// hook is pure by contract, so its answer is kept nowhere — a ghost holds
			// still across a re-derive because the function does.
			bodyGhost: hasBody
				? (merged.bodyPlaceholder?.({ cardId: id, kind, isDocument }) ??
						bodyInvitation(cardSchema?.body?.description)) ||
					merged.bodyGhost
				: undefined
		};
	}

	const tree = $derived.by(() => {
		revision; // re-derive on every mutation
		const schema = schemaOf(quill);
		const documentCard = doc.documentCard;
		const cards = doc.cards;
		// The provenance channel (FIELD_PROVENANCE): one whole-doc resolve per
		// derive, feeding the ghosted `default:` only. Guarded: provenance is
		// chrome, so a resolve failure degrades to no ghosts, never a blank form.
		let resolved: Resolved | undefined;
		try {
			resolved = quill.reader(doc).resolve();
		} catch (e) {
			reportError(onError, {
				code: 'resolve-failed',
				severity: 'error',
				message: `reader.resolve threw; ghosted defaults fall back to none: ${errorMessage(e)}`,
				cause: e
			});
		}
		const byCard = resolvedByCardIndex(resolved);
		return {
			// Tips are document-level, not a property of the document card: they hang off
			// `document`'s `$ext` because that is where a document-scoped `$ext` lives, and
			// the model says so at the root rather than making every card carry a field
			// one card renders.
			tips: tipsChannel((documentCard.ext?.editor as { tips?: unknown } | undefined)?.tips),
			document: buildCard('document', true, 'document', documentCard, schema.document, {
				fields: resolved?.documentCard.fields ?? [],
				title: resolved?.documentCard.title ?? null,
				body: resolved?.documentCard.body ?? null
			}),
			cards: cards.map((c, i) =>
				buildCard(
					cardIds[i] ?? `orphan${i}`,
					false,
					c.kind,
					c,
					schema[c.kind],
					byCard.get(i) ?? NO_RESOLVED_ROWS
				)
			)
		};
	});

	/** The tree as the document holds it. */
	const standing = $derived({
		tips: tree.tips,
		document: patched.document ?? tree.document,
		cards: tree.cards.map((c) => patched[c.id] ?? c)
	});
	/** The tree as it draws, each refused draft in its field's place. */
	const model = $derived(
		drafts.size
			? { ...standing, document: drafted(standing.document), cards: standing.cards.map(drafted) }
			: standing
	);
	/** The document's body ends the page: a quill with no kinds stands no add under it. */
	const bodyLast = $derived(
		model.document.hasBody && !kinds.length && !model.cards.length && !model.tips.length
	);

	// ── What a reference can name, published to the prose leaves (`paper.ts`) ──
	const bibSource = $derived.by(() => {
		const held = hasBibliography(quill) ? model.document.values[BIBLIOGRAPHY] : undefined;
		return typeof held === 'string' ? held : '';
	});
	const bibliography = $derived(
		hasBibliography(quill)
			? {
					source: bibSource,
					open: (added: (key: string) => void) =>
						leaves.control(fieldKeyToString({ field: BIBLIOGRAPHY }))?.open?.(added)
				}
			: undefined
	);
	const lostRefs = $derived(unresolvedRefs(diagnostics, cardIds));
	setPaper({
		get bibliography() {
			return bibliography;
		},
		beside: () => beside?.(),
		unresolved: (key) => lostRefs.get(key),
		around: (key) => ({
			targets: () => untrack(() => targetsAround(holdings(), key)),
			words: labelled,
			labels: () => new Set(Array.from(doc.toMarkdown().matchAll(/\{#([^\s}]+)/g), ([, l]) => l!))
		})
	});
	/** Each card with the prose leaves it draws, in the document's order. */
	function holdings(): Holding[] {
		return [model.document, ...model.cards].map((c) => {
			const card = titled(c);
			return {
				card,
				kindName: kindTitle(schemaOf(quill)[c.kind], c.kind),
				leaves: cardLayout(card).leaves.map(({ key }) => ({
					key,
					view: (leaves.prose(key) as (FieldController & LeafViews) | undefined)?.view
				})),
				setLabel: (label) => labelCard(c.id, label),
				labels
			};
		});
	}
	/** Every word of the document's that a reference draws: counted after the edits of a turn, so no
	 *  leaf is drawn again inside another's transaction. */
	let labelled = $state('');
	let counting = false;
	function recount(): void {
		if (counting) return;
		counting = true;
		queueMicrotask(() => {
			counting = false;
			if (span.alive) labelled = labelledIn(holdings());
		});
	}
	$effect(() => {
		void model;
		recount();
	});
	/** The label a reference's pick gives a card. */
	function labelCard(id: CardId, label: string): boolean {
		const at = cardIndexOf(id);
		if (at < 0) return false;
		const was = doc.card(at).label;
		try {
			doc.setCardLabel(at, label);
		} catch (e) {
			reportError(onError, {
				code: 'card-op-failed',
				severity: 'error',
				message: `labelling a card failed: ${errorMessage(e)}`,
				cause: e
			});
			return false;
		}
		history.labelled(id, was, { from: spot });
		bump('structure', id, at);
		return true;
	}

	// ── What a screen reader hears of the diagnostics ──
	/** How long the drawn errors hold before they are spoken, so an edit's validation and
	 *  the diagnostics a host raises for it are one announcement, and a set that returns
	 *  to what was last said meanwhile says nothing. */
	const SPOKEN_MS = 500;
	/** Every error a leaf of the page draws, in the page's order, under its field's label. */
	const issues = $derived(
		[model.document, ...model.cards].flatMap((card) =>
			cardLayout(card).leaves.flatMap(({ key, name, schema }) => {
				const field = name !== undefined && schema ? labelOf(name, schema) : merged.bodyLabel;
				return (diagByKey.get(key) ?? []).map((d) => ({
					field,
					message: diagnosticText(d, formatDiagnostic, merged)
				}));
			})
		)
	);
	const errorFields = $derived(
		[model.document, ...model.cards].flatMap((card) =>
			cardLayout(card).leaves.flatMap(({ key, name: field }) => {
				if (!diagByKey.get(key)?.some((d) => d.severity === 'error')) return [];
				return pathFor(card.isDocument ? { field } : { card: cardIndexOf(card.id), field }) ?? [];
			})
		)
	);
	let reportedFields = '[]';
	$effect(() => {
		const key = JSON.stringify(errorFields);
		if (key === reportedFields) return;
		reportedFields = key;
		onFieldErrors?.(errorFields);
	});
	const issuesKey = $derived(JSON.stringify(issues));
	// What a mount starts from is not a change, so the first set is held as said.
	let spokenKey: string | undefined;
	let spoken = $state('');
	$effect(() => {
		const key = issuesKey;
		spokenKey ??= key;
		if (key === spokenKey) return;
		const timer = setTimeout(() => {
			spokenKey = issuesKey;
			spoken = merged.diagAnnounced(issues);
		}, SPOKEN_MS);
		return () => clearTimeout(timer);
	});

	// ── Public entry points ─────────────────────────────────────────────────────
	/**
	 * Resolve a preview {@link Landing} to a mounted leaf and land in it.
	 *
	 * Async because the reveal has to render before the landing: a collapsed group
	 * is `inert`, which swallows a focus silently, so a caret placed in the same
	 * tick as the reveal would go nowhere and report nothing. The consumer's
	 * `onPick` ignores the promise: awaiting it is for a caller that wants to
	 * observe where the caret went.
	 */
	export async function setCaret(at: Landing): Promise<void> {
		const found = await revealLeaf(at.field);
		if (!found) return missed(`no mounted field at ${at.field}`, at.field);
		// A `'segment'` hit landed on origin-less ink (list markers, a code fence's
		// interior): `pos` is the segment start, not a cluster-exact caret
		// (HitGranularity), so it is dropped rather than snapped to a spot the click
		// did not resolve. `'cluster'` (and an absent granularity: the backend did not
		// report it, treat as exact) places the caret. An absent `pos` is the placement
		// rung and reaches the same floor.
		// The wash is unconditional, and takes the box the landing settled in: a preview
		// click is one discrete act, and its commonest target is the leaf already focused
		// (where landing a caret changes nothing on screen) or one off-screen, where the
		// browser's focus-scroll moves the page and leaves the caret to be hunted for.
		const box = await land(found, at.granularity === 'segment' ? undefined : at.pos);
		if (span.alive) bloom(box);
	}
	/** The active prose leaf: the formatting popover's observation seam. The active
	 *  field's own leaf where it registered one, else the by-value leaf focused last
	 *  under it (`leaves.ts`); `undefined` for a form control, which holds no marks to
	 *  toggle. */
	export function getActiveLeaf(): ActiveProse | undefined {
		if (!activeAddr) return undefined;
		const card = activeAddr.card != null ? activeCardId : undefined;
		const key = fieldKeyToString({ card, field: activeAddr.field });
		const controller = leaves.prose(key);
		if (controller) return { views: controller as FieldController & LeafViews };
		const views = leaves.value(key);
		return views && { views };
	}

	/**
	 * Reveal the field at `field` and hand back its landing handle plus the target it
	 * resolved to, once the reveal has rendered. The shared half of the two landing
	 * verbs: a collapsed group is clipped to zero height and sits inside an `inert`
	 * panel, which swallows a focus silently, so a caret placed in the same tick as the
	 * reveal goes nowhere and reports nothing. Exactly one card holds the key; the rest
	 * do nothing.
	 *
	 * The target comes back with the handle because the caller needs its key to ask for
	 * the codec lane (`leaves.prose`), and minting it twice would be two parses of one
	 * path.
	 *
	 * A destroy lands inside the flush, and a PM view destroyed in that window throws on
	 * the dispatch that follows. A consumer's call outlives the surface it points at
	 * too, so the span is asked on the way in as well as after the await.
	 */
	async function revealLeaf(field: DocPath): Promise<Landed | undefined> {
		if (!span.alive) return undefined;
		const target = leafTargetFor(field);
		const control = target && leaves.control(target.key);
		if (!target || !control) return undefined;
		documentCard?.revealLeaf(target.key);
		for (const card of cardRefs) card?.revealLeaf(target.key);
		if (!(await span.resumes(tick()))) return undefined;
		return { ...target, control };
	}

	/**
	 * Put the caret in a revealed target, at the finest grain it can take: a UTF-16 offset
	 * in a prose leaf or a nested content cell, a bare focus everywhere else. A form
	 * control has no coordinate to spend an offset in (an `<input type="number">`
	 * refuses a selection outright), which is also the whole of what a click on
	 * plate-placed ink can mean. A cell is no `createField` leaf, so the offset goes
	 * down the container's walk instead, where what it means is the leaf's (`leaves.ts`).
	 *
	 * Hands back the box the arrival wash blooms in, which is the landing's own
	 * granularity rather than the registry's: a walk lands in one row and says so over
	 * the innermost row it opened, and everything else — the field, a property under a
	 * field-level subform, and a row the document has since dropped — over the field's
	 * box. Async because a row two closed boxes down exists only once the row above it
	 * has opened and flushed.
	 *
	 * A target the landing had to scroll for arrives centred, its neighbours on both sides;
	 * one already in view stays where it is.
	 */
	async function land(found: Landed, pos: number | undefined): Promise<HTMLElement> {
		const scrolled = scrollWatch(found.control.el);
		const settle = (box: HTMLElement, caret: boolean): void =>
			frame(box, {
				block: scrolled() ? 'center' : 'recenter',
				extent: caret ? caretBand() : undefined
			});
		if (found.steps && found.control.focusPath) {
			const box = (await found.control.focusPath(found.steps, pos)) ?? found.control.el;
			settle(box, pos != null);
			return box;
		}
		if (pos != null) {
			const prose = leaves.prose(found.key);
			if (prose) {
				prose.setCaret(pos);
				settle(found.control.el, true);
				return found.control.el;
			}
		}
		found.control.focus();
		settle(found.control.el, false);
		return found.control.el;
	}
	/** The line the caret stands on, in viewport px: what a landing in a leaf taller than a line
	 *  frames in place of the leaf. `undefined` where the selection has no box to read. */
	function caretBand(): Band | undefined {
		const sel = rootEl?.ownerDocument.getSelection();
		if (!sel?.rangeCount) return undefined;
		const line = sel.getRangeAt(0).getBoundingClientRect();
		if (line.height) return line;
		const node = sel.anchorNode;
		const box = (node instanceof Element ? node : node?.parentElement)?.getBoundingClientRect();
		return box?.height ? box : undefined;
	}

	// ── The verbs, as instance exports ──────────────────────────────────────────
	// The same functions the card's own chrome calls, reached through `bind:this`, and
	// they speak the public vocabulary — a `DocPath` for a place, a `CardId` for a card
	// — so a host drives them with what the hooks handed it.
	//
	// A target the surface does not hold is a no-op that reports `target-unknown` at
	// `dev`: a key from a previous session, a card already removed, a path naming no
	// declared field. `setCaret` reports it too, being the verb a preview click drives:
	// a landing that resolved nothing is indistinguishable from one that landed, and a
	// consumer wiring the bridge reads the difference off nothing else.

	/** Reveal and focus the field at `field`, placing no caret inside it: a form control
	 *  takes the same handoff a click on its label does (`Field`, `leaves.ts`). A container
	 *  with a cell at fault lands in that cell. */
	export async function focusField(field: DocPath): Promise<void> {
		const target = leafTargetFor(field);
		const faults = target && !target.steps ? diagByKey.get(target.key) : undefined;
		const fault = faults?.find(
			(d) => d.severity === 'error' && d.path && leafTargetFor(d.path)?.steps
		);
		const found = await revealLeaf(fault?.path ?? field);
		if (!found) return missed(`no mounted field at ${field}`, field);
		const box = await land(found, undefined);
		if (span.alive) bloom(box);
	}
	/** Reveal the field at `field`, scroll it into the fold and wash it, taking no focus:
	 *  the landing a host makes on a touch screen, where a focus raises the keyboard. A
	 *  nested address reveals and washes its field, a row being something only a focus
	 *  opens. */
	export async function revealField(field: DocPath): Promise<void> {
		const found = await revealLeaf(field);
		if (!found) return missed(`no mounted field at ${field}`, field);
		frame(found.control.el, { block: 'recenter' });
		bloom(found.control.el);
	}
	/** Play the arrival wash over the field at `field` and touch nothing else: no focus,
	 *  no reveal, no scroll. A field in a closed panel is skipped, its box clipped to
	 *  nothing; a nested address washes its field's box, a row being something only a
	 *  landing opens. */
	export function washField(field: DocPath): void {
		if (!span.alive) return;
		const target = leafTargetFor(field);
		const control = target && leaves.control(target.key);
		if (!control) return missed(`no mounted field at ${field}`, field);
		for (let n: HTMLElement | null = control.el; n; n = n.parentElement) if (n.inert) return;
		bloom(control.el);
	}
	/** Seed a card of `kind` and insert it at `at` (default: the end). Returns the new
	 *  card's session key, or `undefined` when the quill seeds no card of that kind. */
	export function insertCard(kind: string, at: number = cardIds.length): CardId | undefined {
		return addCard(Math.min(Math.max(at, 0), cardIds.length), kind);
	}
	export function removeCard(cardId: CardId): void {
		if (!holds(cardId)) return;
		removeCardById(cardId);
	}
	/** One slot: the step the reorder control takes, and the one the surface animates. */
	export function moveCard(cardId: CardId, dir: -1 | 1): void {
		if (!holds(cardId)) return;
		moveCardById(cardId, dir);
	}
	export function setKind(cardId: CardId, kind: string): void {
		if (!holds(cardId)) return;
		retypeCardById(cardId, kind);
	}

	// ── Changes the host made ───────────────────────────────────────────────────
	// A live session writes another client's edits into the document itself and then
	// says what it moved. The surface re-reads, keeps every mounted leaf and caret it can,
	// and reports none of it through `onChange`: the edit is not this surface's.

	/** Re-read the prose leaf at `field` from the document, landing the difference as one
	 *  step outside its undo history; `delta`, the change's text delta over what the leaf
	 *  held, carries the caret. */
	export function applyExternal(field: DocPath, delta?: Delta): void {
		if (!span.alive) return;
		const target = leafTargetFor(field);
		if (target && !target.steps) leaves.prose(target.key)?.applyExternal(delta);
		const addr = target && !target.steps ? addrForFieldPath(field) : undefined;
		const card = addr && cardIdOf(addr);
		if (card !== undefined) history.heard(card, addr!.field ?? BODY, delta);
		rederive();
		tellHistory();
	}
	/** Re-read the cards' kinds, titles and form fields from the document. */
	export function refresh(): void {
		if (!span.alive) return;
		rederive();
		tellHistory();
	}
	/** Move the card keys in step with card-list changes the document already holds, in the
	 *  order it applied them, so every card that stays keeps its leaves. */
	export function applyCardOps(ops: readonly CardOp[]): void {
		if (!span.alive) return;
		const ids = cardIds.slice();
		for (const op of ops) {
			if (op.op === 'insert') ids.splice(op.at, 0, seq.next());
			else if (op.op === 'remove') forget(ids.splice(op.at, 1)[0]);
			else ids.splice(op.to, 0, ...ids.splice(op.from, 1));
		}
		setCards(ids);
		rederive();
		tellHistory();
	}

	// ── Review ──────────────────────────────────────────────────────────────────

	/**
	 * Bring the review item `id` to the reader as the current change: open the panel holding
	 * it and every collapsed row it is under, and scroll it to the middle of the view. The focus stays where it is, the reader having
	 * asked to look, unless `focus` asks for it: the caret then goes into the item, or the focus
	 * to the control drawing it, a property inside a field included. False for an item the
	 * editor does not draw.
	 */
	export function revealReview(id: string, opts: { focus?: boolean } = {}): Promise<boolean> {
		return reveal(id, opts.focus ?? false, false);
	}
	/** {@link revealReview}; a step scrolls only where the item is out of comfortable view, room
	 *  for the answer card under it included, so a walk down neighbouring items moves the card
	 *  and not the page, and an item in a pane that scrolls on its own is shown by that pane. */
	async function reveal(id: string, focus: boolean, stepping: boolean): Promise<boolean> {
		if (!span.alive) return false;
		const key = reviewing.keyOf(id);
		const card = byCardId(id);
		if (key === undefined && !card) return false;
		if (key !== undefined) {
			documentCard?.revealLeaf(key);
			for (const ref of cardRefs) ref?.revealLeaf(key);
		}
		if (!(await span.resumes(tick()))) return false;
		const steps =
			key !== undefined
				? reviewing.at(key).nested?.find((e) => e.item.id === id)?.steps
				: undefined;
		if (steps) await leaves.control(key!)?.openPath?.(steps);
		if (!span.alive) return false;
		reviewing.reveal(id);
		const thing = focus ? reviewEls(id).find((el) => el.matches(THING)) : undefined;
		if (thing) thing.focus({ preventScroll: true });
		else if (focus && key !== undefined && !leaves.prose(key)?.enterReview(id)) {
			const control = leaves.control(key);
			if (steps && control?.focusPath) await control.focusPath(steps);
			else control?.focus();
			if (!span.alive) return false;
			caretToEnd(id);
		}
		// The current item is drawn again, so its element is read once it has been.
		if (!(await span.resumes(tick()))) return false;
		const els = reviewEls(id);
		const at =
			(key !== undefined ? leaves.prose(key)?.reviewElements(id)[0] : undefined) ??
			els[0] ??
			(key !== undefined ? leaves.control(key)?.el : undefined);
		if (!at) return true;
		const extent = framing(answerCard?.extent());
		if (stepping && comfortable(els.length ? els : [at], extent)) return true;
		const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		frame(at, {
			block: 'center',
			foot: reviewInset,
			behavior: reduce ? 'instant' : 'smooth',
			extent
		});
		return true;
	}
	/** What a reveal frames beside the change: `whole`, the change's blocks and its card, where
	 *  they fit in the pane together. Where they do not, the card pins at the pane's foot and the
	 *  change's own words are what to show, so nothing is framed beside them. */
	function framing(
		whole: { top: number; bottom: number } | undefined
	): { top: number; bottom: number } | undefined {
		if (!whole) return undefined;
		const { top, bottom } = pane();
		const room = bottom - reviewInset - top - 2 * (spacePx(rootEl, 1) ?? 0);
		return whole.bottom - whole.top <= room ? whole : undefined;
	}
	/** What a change that is a thing draws, which takes the focus as one stop: a row or a card
	 *  proposed new, and a card proposed for removal. */
	const THING = '.qm-review-added, .qm-review-card-add, .qm-review-card-remove.qm-review-on';
	/** Put the caret at the end of the words of `id` in the leaf holding the focus: past its last
	 *  run, or ahead of a piece it adds, which stands at the end of the line it follows. */
	function caretToEnd(id: string): void {
		const leaf = document.activeElement?.closest('.ProseMirror');
		const last = leaf
			? [...leaf.querySelectorAll('[data-qm-review]')]
					.filter((el) => reviewIds(el).includes(id))
					.at(-1)
			: undefined;
		const selection = document.getSelection();
		if (!last || !selection) return;
		const range = document.createRange();
		if (last.getAttribute('contenteditable') === 'false') range.setStartBefore(last);
		else range.selectNodeContents(last);
		range.collapse(last.getAttribute('contenteditable') === 'false');
		selection.removeAllRanges();
		selection.addRange(range);
	}
	/** Whether the open card item `id` is drawn. */
	function byCardId(id: string): boolean {
		for (const list of reviewing.cards.adds.values())
			if (list.some((a) => a.id === id)) return true;
		for (const item of reviewing.cards.removes.values()) if (item.id === id) return true;
		return false;
	}
	/** The elements that draw the item `id`. */
	function reviewEls(id: string): HTMLElement[] {
		return [...(rootEl?.querySelectorAll<HTMLElement>('[data-qm-review]') ?? [])].filter((el) =>
			reviewIds(el).includes(id)
		);
	}
	/** The band of the window the editor shows through: its nearest scroller's. */
	function pane(): { top: number; bottom: number } {
		for (let at = rootEl ?? null; at; at = at.parentElement) {
			const { overflowY } = getComputedStyle(at);
			if (overflowY !== 'auto' && overflowY !== 'scroll') continue;
			const box = at.getBoundingClientRect();
			return { top: Math.max(box.top, 0), bottom: Math.min(box.bottom, window.innerHeight) };
		}
		return { top: 0, bottom: window.innerHeight };
	}
	const boxes = (els: readonly HTMLElement[]): DOMRect[] =>
		els.map((el) => el.getBoundingClientRect()).filter((r) => r.width || r.height);
	/** Whether `els` stand in the view the editor scrolls in, clear of the host's chrome at its
	 *  foot, with `extent`, the change and its answer card as the card stands, inside it too. */
	function comfortable(
		els: readonly HTMLElement[],
		extent: { top: number; bottom: number } | undefined
	): boolean {
		const rects = boxes(els);
		if (!rects.length) return false;
		const { top, bottom } = pane();
		const band = { top, bottom: bottom - reviewInset - (spacePx(rootEl, 1) ?? 0) };
		const lowest = Math.max(extent?.bottom ?? -Infinity, ...rects.map((r) => r.bottom));
		return (framedTop(els, band) ?? top) >= top && lowest <= band.bottom;
	}
	/** Whether any of the item `id` shows in that view, which is where its answer card stands.
	 *  An editor with no box of its own measures nothing, and every item counts as shown. */
	function inView(id: string): boolean {
		if (!rootEl || !boxes([rootEl]).length) return true;
		const { top, bottom } = pane();
		return boxes(reviewEls(id)).some((r) => r.bottom > top && r.top < bottom - reviewInset);
	}

	/** Whether the item `id` is listed in `group`. */
	function inGroup(group: string): (id: string) => boolean {
		const ids = new Set(reviewing.items.filter((i) => i.group === group).map((i) => i.id));
		return (id) => ids.has(id);
	}

	/**
	 * Answer items as the answer card would, in document order: `'all'` is every item drawn, and
	 * `{ group }` every item drawn in that group, which as `'all'` does accepts none outdated. An
	 * item that cannot be answered (a proposal that no longer writes, a value the field's writer
	 * refuses) stands. `onReview` hears each answer, and neither the focus nor the caret moves;
	 * where the current change is answered, the next open one is current. ⌘Z takes the call
	 * back whole. Returns the ids answered.
	 */
	export function answerReview(
		ids: readonly string[] | 'all' | { group: string },
		action: 'accept' | 'dismiss'
	): string[] {
		if (!span.alive) return [];
		if (ids === 'all' || Array.isArray(ids)) return reviewing.answer(ids, action);
		const has = inGroup((ids as { group: string }).group);
		const stale = new Set(action === 'accept' ? drewOutdated : []);
		return reviewing.answer(
			reviewing.order.filter((id) => has(id) && !stale.has(id)),
			action
		);
	}

	/**
	 * Write every open item the editor draws into `target`, a copy of the document the host made,
	 * as answering them all with Accept would: a field's value through the typed writer, a place
	 * inside one as the field's whole value with that place changed, a card added or taken out,
	 * and each prose leaf's proposals from the plans it draws them from. Nothing is written to the
	 * document, and no hook, history or answer hears of it. Returns the way between places in the
	 * document and places in `target`, which holds only while neither changes.
	 */
	export function projectReview(target: Document): ReviewProjection {
		if (!span.alive) return NO_PROJECTION;
		const order = reviewing.order;
		if (!order.length) return NO_PROJECTION;
		const open = new Set(order);
		const byId = new Map(reviewing.items.map((item) => [item.id, item]));
		const written = new Set<string>();

		const texts = new Map<string, LeafProjection>();
		for (const [key, report] of reviewing.reports) {
			if (!report.ids.some((id) => open.has(id))) continue;
			const projected = leaves.prose(key)?.projectReview(target);
			if (!projected) continue;
			texts.set(key, projected);
			for (const id of projected.ids) written.add(id);
		}

		for (const [, field] of projectFields(order, byId)) {
			const at = field.isDocument ? undefined : cardIndexOf(field.cardId);
			if (at !== undefined && at < 0) continue;
			try {
				writeAt(quill, target, { card: at, field: field.name }, field.value);
				for (const id of field.ids) written.add(id);
			} catch {
				// A value the writer refuses is one its Accept could not write either.
			}
		}

		type Slot = { key: string } | { add: CardAdd };
		const adds = (lead: string): Slot[] =>
			(reviewing.cards.adds.get(lead) ?? []).filter((a) => open.has(a.id)).map((add) => ({ add }));
		const gone = new Set<string>();
		for (const [key, item] of reviewing.cards.removes)
			if (open.has(item.id)) {
				gone.add(key);
				written.add(item.id);
			}
		const wanted: Slot[] = [...adds('head')];
		for (const key of cardIds) {
			if (!gone.has(key)) wanted.push({ key });
			wanted.push(...adds(key));
		}
		wanted.push(...adds('end'));
		for (let i = cardIds.length - 1; i >= 0; i--) if (gone.has(cardIds[i])) target.removeCard(i);
		const slots: Slot[] = [];
		for (const slot of wanted) {
			if ('add' in slot && !placeCardIn(target, slot.add.add, slots.length)) continue;
			if ('add' in slot) written.add(slot.add.id);
			slots.push(slot);
		}
		const projected = new Map(slots.flatMap((slot, j) => ('key' in slot ? [[slot.key, j]] : [])));

		const field = (at: DocPath | Landing): DocPath => (typeof at === 'string' ? at : at.field);
		const moved = <T extends DocPath | Landing>(at: T, path: DocPath, pos?: number): T =>
			(typeof at === 'string'
				? path
				: { ...(at as Landing), field: path, ...(pos === undefined ? {} : { pos }) }) as T;
		const ids = order.filter((id) => written.has(id));
		return {
			ids,
			toProjection(at) {
				let path = field(at);
				const card = cardOfPath(path);
				if (card !== undefined && card < cardIds.length) {
					const j = projected.get(cardIds[card]);
					if (j === undefined) return undefined;
					path = pathOnCard(path, j);
				}
				const pos = typeof at === 'string' ? undefined : at.pos;
				const text = pos === undefined ? undefined : texts.get(proseKeyFor(field(at)) ?? '');
				return moved(at, path, text && pos !== undefined ? text.toProjection(pos) : pos);
			},
			toLive(at) {
				let path = field(at);
				const card = cardOfPath(path);
				if (card !== undefined) {
					const slot = slots[card];
					if (!slot) return undefined;
					if ('add' in slot) return { review: slot.add.id };
					path = pathOnCard(path, cardIndexOf(slot.key));
				}
				const pos = typeof at === 'string' ? undefined : at.pos;
				const text = pos === undefined ? undefined : texts.get(proseKeyFor(path) ?? '');
				const live = text && pos !== undefined ? text.toLive(pos) : pos;
				if (typeof live === 'object') return live;
				return moved(at, path, live);
			}
		};
	}
	/**
	 * The value each field holds with every open field item on it taken, by leaf key, in the
	 * page's order: a place inside a field found again in the value the items before it left, as
	 * each accept finds it.
	 */
	function projectFields(
		order: readonly string[],
		byId: ReadonlyMap<string, ReviewItem>
	): Map<
		string,
		{ cardId: string; isDocument: boolean; name: string; value: unknown; ids: string[] }
	> {
		const out = new Map<
			string,
			{ cardId: string; isDocument: boolean; name: string; value: unknown; ids: string[] }
		>();
		const fieldUndrawn = new Set(reviewing.fieldUndrawn.map((u) => u.id));
		const nested = (item: ReviewItem): item is FieldProposal =>
			onField(item) && !fieldUndrawn.has(item.id) && !addrForFieldPath(item.field);
		const left = new Set(order);
		for (const id of order) {
			const item = byId.get(id);
			left.delete(id);
			if (!item || !onField(item)) continue;
			const key = reviewed(item.field);
			if (!key?.field || typeof key.card === 'number') continue;
			const leaf = fieldKeyToString(key);
			const isDocument = key.card === undefined;
			const cardId = key.card ?? model.document.id;
			let held = out.get(leaf);
			if (!held) {
				const at = isDocument ? 0 : cardIndexOf(cardId);
				if (at < 0) continue;
				const value = fieldValue(cardId, isDocument, key.field);
				out.set(leaf, (held = { cardId, isDocument, name: key.field, value, ids: [] }));
			}
			if (addrForFieldPath(item.field)) held.value = reviewing.writes(item, held.value);
			else {
				const steps = leafTargetFor(item.field)?.steps;
				if (!steps) continue;
				// Each item before it on the field claims its member first, as the derive does.
				const claimed = new Set<string>();
				let found: readonly PathStep[] | undefined;
				for (const other of reviewing.items) {
					if (other !== item && !(left.has(other.id) && nested(other))) continue;
					const otherKey = reviewed((other as FieldProposal).field);
					const path =
						other === item ? steps : leafTargetFor((other as FieldProposal).field)?.steps;
					if (!otherKey || fieldKeyToString(otherKey) !== leaf || !path) continue;
					const located = locate(
						held.value,
						path,
						other as FieldProposal,
						claimed,
						reviewing.later(other.id)
					);
					if (other === item) {
						found = located.steps;
						break;
					}
				}
				if (!found) continue;
				held.value = putsIn(item as FieldProposal, found)
					? valueInserting(held.value, found, membersOf(item as FieldProposal))
					: valueWith(held.value, found, reviewing.writes(item, valueIn(held.value, found)));
			}
			held.ids.push(id);
		}
		return out;
	}
	/** Write `card` into `target` at `at`, with its `$id` where no card there holds that one,
	 *  as {@link placeCard} writes it into the document. */
	function placeCardIn(target: Document, card: CardAdd['add'], at: number): boolean {
		try {
			placeCardInto(target, card, at);
			return true;
		} catch {
			return false;
		}
	}

	/** Make the next or previous open item current, in document order and round from either
	 *  end, from the current item or the one last stepped to: the caret in it, or the focus in
	 *  the control drawing it, unless `focus` is false. With `group`, only that group's items
	 *  are stepped to. Resolves its id, `undefined` when none is drawn. */
	export function stepReview(
		dir: 1 | -1,
		opts: { focus?: boolean; group?: string } = {}
	): Promise<string | undefined> {
		return step(dir, opts.focus ?? true, opts.group);
	}

	function holds(cardId: CardId): boolean {
		if (cardIndexOf(cardId) >= 0) return true;
		missed(`no card ${cardId} in this session`);
		return false;
	}
	function missed(message: string, path?: DocPath): void {
		reportError(onError, { code: 'target-unknown', severity: 'dev', message, path });
	}

	/** What a `DocPath` resolves to in the mounted tree: a leaf key, and the steps from
	 *  that field to the leaf when the address names one inside it. */
	interface LeafTarget {
		key: string;
		steps?: PathStep[];
	}
	/** A resolved target with the handle the registry holds for it. */
	type Landed = LeafTarget & { control: FieldControl };

	/**
	 * Map a landing's `field` to a mounted target, by the `addrForFieldPath` route the
	 * diagnostics take.
	 *
	 * Two rungs, because the boundary mints addresses at a finer granularity than
	 * `Addr` can name: a `richtext[]` element surfaces as `document.keywords[0]`, a nested
	 * row's cell as `document.vectors[0].tours[2].title`. The second rung reads the steps
	 * past the field against the schema, rung by rung — an index under a declared
	 * array, a key under a declared object, variant or matrix — which is why the ladder
	 * is the editor's: the preview carries no schema, and
	 * truncating the address there is worse than guessing, since `pos` is an offset
	 * into the leaf's own content.
	 */
	function leafTargetFor(field: DocPath): LeafTarget | undefined {
		const direct = addrForFieldPath(field);
		if (direct) {
			const resolved = resolveCardKey(direct, cardIds);
			return resolved ? { key: fieldKeyToString(resolved) } : undefined;
		}
		const nested = nestedAddrForFieldPath(field);
		if (!nested) return undefined;
		const declared = declaredField(nested.field);
		if (!declared || !isContainer(controlKind(declared))) return undefined;
		if (!schemaAt(declared, nested.steps)) return undefined;
		const resolved = resolveCardKey(nested.field, cardIds);
		return resolved ? { key: fieldKeyToString(resolved), steps: nested.steps } : undefined;
	}

	/** The schema the field at `addr` declares, off the live card's kind: the guard the
	 *  nested rung stands on. Asked of `controlKind` and `schemaAt`, so what the ladder
	 *  tests is the control the tree mounted — the one holding a `focusPath` — and not a
	 *  second reading of the schema beside it. */
	function declaredField(addr: Addr): QuillFieldSchema | undefined {
		if (addr.field == null) return undefined;
		const kind = typeof addr.card === 'number' ? model.cards[addr.card]?.kind : undefined;
		const schema = schemaOf(quill);
		const card = addr.card == null ? schema.document : kind ? schema[kind] : undefined;
		return card?.fields?.[addr.field];
	}

	/** A file dropped anywhere in the editor is refused, or the browser opens it in place
	 *  of the page. Text drops carry no `Files` and pass. */
	function refuseFiles(e: DragEvent): void {
		if (!e.dataTransfer?.types.includes('Files')) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = 'none';
	}
</script>

<svelte:document
	onkeydowncapture={(e) => {
		onReviewKey(e);
		if (!e.defaultPrevented) onUndoKey(e);
	}}
	onpointermove={onPointerMove}
/>

<!-- The keydown is a control's, bubbled: the root resolves which description it raises.
     A file dragged over or dropped is refused here, after any control has seen it. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="qm-editor {className ?? ''}"
	{style}
	data-qm-root
	bind:this={rootEl}
	{@attach tooltips}
	{@attach focusModality}
	{@attach (root) => watchPresses(root.ownerDocument)}
	{@attach (root) => hearLanded(root, onLanded)}
	onkeydowncapture={onTyped}
	onbeforeinputcapture={onNativeUndo}
	oninputcapture={onEntry}
	onkeyup={tellHistory}
	onpastecapture={noteSpot}
	onpointerdowncapture={onPick}
	onmousedowncapture={onSecondPress}
	onfocusin={(e) => {
		onEnterCard(e);
		onArrive(e);
	}}
	onclickcapture={onEnterCard}
	onfocusout={onLeave}
	onkeydown={(e) => {
		onArrow(e);
		raiseGuidance(e);
	}}
	ondragover={refuseFiles}
	ondrop={refuseFiles}
>
	<!-- `document` and the document's tips, which are its margin note. -->
	<div class={['qm-primary', { 'qm-primary-last': bodyLast }]}>
		<Card
			bind:this={documentCard}
			card={model.document}
			{doc}
			{quill}
			isFirst={true}
			isLast={true}
			{kinds}
			ops={opsFor('document', true)}
			{enumDisallowed}
			onFocus={handleFocus}
			onCaretMove={handleCaret}
			onChange={proseChanged}
			{onError}
			{leaves}
			last={bodyLast}
		/>

		<!-- A fixed slot after `document`, ahead of the cards, so document-level guidance
		 reads as document-level and never displaces a field. Dismissal empties the
		 channel, so the card leaves for good. -->
		{#if model.tips.length}
			<TipsCard tips={model.tips} onDismiss={dismissTips} {onError} />
		{/if}
	</div>

	{@render cardsAdded('head')}
	<!-- A card and the seam over it are one slot, which is what a reorder moves: the rule that
	 starts a card is the same rule wherever the card lands, so it rides along rather than
	 being slid across. It is also the shape `animate:` asks for, being the keyed block's only
	 child. -->
	{#each model.cards as c, i (c.id)}
		{@const removal = reviewing.cards.removes.get(c.id)}
		<div
			class={['qm-card-slot', { 'qm-current': c.id === currentCard }]}
			bind:this={slotEls[i]}
			animate:reorder={arm.armed}
			in:slot
			out:slot
		>
			{@render seam(i)}
			<!-- A removal's mark wraps the whole card it would take out, so the answer card
			 stands under the card and not on it. A step lands the focus on it, out of the Tab
			 walk. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class={[
					'qm-review-card-remove qm-focus-ring',
					{ 'qm-review-on': !!removal, 'qm-review-lit': !!removal && reviewing.lit === removal.id }
				]}
				data-qm-review={removal?.id}
				tabindex={removal ? -1 : undefined}
				role={removal ? 'group' : undefined}
				aria-label={removal ? merged.reviewRemoveCard : undefined}
			>
				<Card
					bind:this={cardRefs[i]}
					card={titled(c)}
					{doc}
					{quill}
					isFirst={i === 0}
					isLast={i === model.cards.length - 1}
					{kinds}
					ops={opsFor(c.id, false)}
					{enumDisallowed}
					onFocus={handleFocus}
					onCaretMove={handleCaret}
					onChange={proseChanged}
					{onError}
					{leaves}
					tag={removal ? merged.reviewRemoveCard : undefined}
				/>
			</div>
			{@render cardsAdded(c.id)}
		</div>
	{/each}
	{@render cardsAdded('end')}
	{#if kinds.length}
		<div class="qm-add-card qm-add-card-bare"></div>
		{@render adds()}
	{/if}
	<ReviewCard
		bind:this={answerCard}
		id={reviewing.lit}
		root={rootEl}
		inset={reviewInset}
		hidden={typing}
		{asked}
		replaces={reviewReplaces}
		note={reviewing.lit === undefined
			? undefined
			: reviewing.items.find((i) => i.id === reviewing.lit)?.note}
		was={reviewing.lit === undefined ? undefined : reviewing.unshown.get(reviewing.lit)}
		onAnswer={answerCurrent}
	/>
	{#if barHost && drewOrder.length}
		<ReviewBar
			host={barHost}
			at={reviewAt}
			of={drewOrder.length}
			idle={drewOrder.every((id) => drewOutdated.includes(id))}
			note={reviewNote}
			onStep={(dir) => void step(dir, false)}
			onAll={(action) => answerReview('all', action)}
		/>
	{/if}
	<div class="qm-visually-hidden" role="status">{reviewPlace || ''}</div>
	<div class="qm-visually-hidden" role="status">{told}</div>
	<!-- Beside the review's region rather than in it or in the toast's: a status is read whole,
	 so a shared one would repeat what the other said. -->
	<div class="qm-visually-hidden qm-diag-live" role="status">{spoken}</div>
	<!-- The removal's undo. The region stands empty between offers so the notice it takes is
	 announced: a live region inserted along with its text is one a reader may not hear. -->
	<div class="qm-toast-slot" role="status">
		<UndoToast {notice} />
	</div>
</div>

<FormatPopover {getActiveLeaf} families={fontFamilies} {fontLabels} />

<!-- The cards proposed new after the card at `lead`, each a preview where it would stand: its
 kind's title, its own title or the words that name it, and the start of its body. -->
{#snippet cardsAdded(lead: string)}
	{@const adds = reviewing.cards.adds.get(lead)}
	{#if adds?.length}
		<div class="qm-review-head">
			{#each adds as item (item.id)}
				{@const preview = previewOf(item)}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class={[
						'qm-review-card-add qm-focus-ring',
						{ 'qm-review-lit': reviewing.lit === item.id }
					]}
					data-qm-review={item.id}
					tabindex="-1"
					role="group"
					aria-label={`${merged.reviewNewCard}, ${preview.name}`}
				>
					<div class="qm-review-card-add-head">
						<span class={['qm-review-card-add-title', { untitled: !preview.titled }]}
							>{preview.name}</span
						>
						<span class="qm-review-card-tag">{merged.reviewNewCard}</span>
					</div>
					{#if preview.fields.length}
						<dl class="qm-review-card-add-fields">
							{#each preview.fields as { label, value }, n (n)}
								<dt>{label}</dt>
								<dd>{value}</dd>
							{/each}
						</dl>
					{/if}
					{#if preview.text}<p class="qm-review-card-add-text">{preview.text}</p>{/if}
				</div>
			{/each}
		</div>
	{/if}
{/snippet}

<!-- The rule a card starts under, and on it the button that starts another there.

 With a mouse the button comes up as the pointer reaches the rule. Under a finger it stands where
 `/` and `#` cannot start one, below a card with no body to type them in, and only there is it a
 stop for Tab. It is gated on the schema declaring a card kind, there being nothing to seed
 otherwise. The rule is not, and nor is the card: a kind with no schema degrades to a
 recovery shell inside <Card> (retype + delete), so its content is neither dropped nor
 trapped. -->
{#snippet seam(atIndex: number)}
	{@const above = atIndex > 0 ? model.cards[atIndex - 1] : model.document}
	{@const bare = !!above?.hasBody}
	<div class={['qm-add-card', { 'qm-add-card-bare': bare }]}>
		{#if kinds.length === 1}
			<button
				type="button"
				class="qm-add-btn qm-add-affordance qm-tap-floor qm-focus-ring"
				tabindex={bare ? -1 : undefined}
				aria-label={merged.addCardHere}
				data-qm-tip={merged.addCardHere}
				onclick={() => addCard(atIndex, kinds[0], true)}><Icon name="plus" /></button
			>
		{:else if kinds.length}
			<!-- Multi-kind add: pick the kind, then seed + insert. A menu rather than a
			 disclosure: it floats out of the page, so raising it moves no card, and
			 it dismisses on pick, on Escape and on a click outside, none of which a
			 `<details>` does. The trigger is bits-ui's `<button>`, which is why the
			 rules below reach it through `:global`. -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger
					class="qm-add-btn qm-add-affordance qm-tap-floor qm-focus-ring"
					tabindex={bare ? -1 : undefined}
					aria-label={merged.addCardHere}
					data-qm-tip={merged.addCardHere}><Icon name="plus" /></DropdownMenu.Trigger
				>
				<DropdownMenu.Portal to={rootEl}>
					<DropdownMenu.Content
						aria-label={merged.cardKindsLabel}
						collisionBoundary={rootEl ?? []}
						strategy="absolute"
						sideOffset={spacePx(rootEl)}
						onCloseAutoFocus={(e) => {
							if (picked) e.preventDefault();
							picked = false;
						}}
					>
						<!-- Portalled out of the row but into the page's root, and carrying the
						     marker itself: floating is still a detached subtree to the
						     derivation, like FormatPopover and the enum listbox. The root is the
						     flip's boundary for the reason it is theirs: it is the box that clips
						     the surface where the consumer scrolls one. -->
						<div class="qm-menu-surface qm-kind-menu" data-qm-root>
							{#each kinds as k (k)}
								<DropdownMenu.Item class="qm-menu-item" onSelect={() => addPicked(atIndex, k)}
									>{kindTitle(schemaOf(quill)[k], k)}</DropdownMenu.Item
								>
							{/each}
						</div>
					</DropdownMenu.Content>
				</DropdownMenu.Portal>
			</DropdownMenu.Root>
		{/if}
	</div>
{/snippet}

<!-- Past the last card, one add for each kind the quill declares, named, since a reader looks
 for these rather than finds them by position. The tip says how one starts from the keyboard, where
 a document has a body to type it in. -->
{#snippet adds()}
	{@const typed = model.document.hasBody || offered.some((k) => k.body)}
	<div class="qm-add-kinds">
		{#each kinds as k (k)}
			{@const kind = kindTitle(schemaOf(quill)[k], k)}
			<button
				type="button"
				class="qm-add-kind qm-add-affordance qm-focus-ring"
				aria-label={merged.addCard(kind)}
				data-qm-tip={typed ? merged.addCardTyped : undefined}
				onmousedown={(e) => e.preventDefault()}
				onclick={() => addCard(model.cards.length, k, true)}>+ {kind}</button
			>
		{/each}
	</div>
{/snippet}

<style>
	/* Pinned to the foot of whatever scrolls the surface, its gap handed back, so an offer
	   raises a toast over the page without moving a card. A sticky box is only ever lifted to
	   its bar, never lowered to it, so the toast rests at the slot's foot and the slot
	   reaches the scroller's: zero tall on a page, and in a pane the room under the stack
	   that the pane's tail would otherwise be. */
	.qm-toast-slot {
		position: sticky;
		bottom: var(--_qm-space-3);
		z-index: 3;
		display: flex;
		flex: var(--tail-room, 0 0 0);
		justify-content: center;
		align-items: flex-end;
		margin-top: calc(-1 * var(--_qm-space-5));
		pointer-events: none;
	} /* An open dialog draws the offer itself. */
	:has(:global(dialog[open]:not([popover]))) > .qm-toast-slot {
		visibility: hidden;
	}

	/* A detached root, carrying `data-qm-root` for the derivation core/theme.css applies
	   to one — the baseline font and colour included, so nothing here restates them.

	   The whole page is the surface's own, tone and margins, so a bare `<div>` is a mounting
	   site and nothing is owed before the editor looks right. `border-box`, so a height from
	   the caller is the height this draws.

	   `:global(:where(…))` puts a promised class at zero rank, and both halves are
	   load-bearing: `:global` drops the scoping class, `:where` drops the rest
	   (INVARIANTS §Styling). The class is the surface's root wherever it mounts, so
	   leaving the component's scope costs nothing.

	   The margin at the page's head is `.qm-primary`'s, inside the scroller rather than a pad
	   on it, so a card's title is held against the pane's own edge. */
	:global(:where(.qm-editor)) {
		/* The frame every floating surface is placed in, so a pane that
		   scrolls carries them with the text. */
		position: relative;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		/* The width is the host's, never the document's. A mount standing in a column that
		   floors at what it holds — a flex or grid track with no minimum of its own — is
		   otherwise asked for the widest thing in the document, and a table is as wide as
		   its columns. The island holds its own end of that (`codec/prose.css` §"The table
		   island"); this is the boundary, so a construct a leaf gains later cannot reach
		   past it either. `inline-size`, not `size`: a surface is as tall as its cards, or
		   the pane's under `.qm-pane`. */
		contain: inline-size;
		gap: var(--_qm-space-5);
		padding-block-end: var(--_qm-space-5);
		/* The column is a body's reading measure, centred past it, so a field, a title and a
		   line of the body end together. A percentage of the mount, which is the root's own
		   width wherever the host sizes the box it mounts in rather than the root. */
		padding-inline: max(var(--_qm-space-5), calc((100% - var(--_qm-measure)) / 2));
		/* A card's rule runs to the page's edges, and stops there. */
		overflow-x: clip;
		background: var(--_qm-page);
		color: var(--_qm-ink);
	}
	/* Opt-in, and the four popovers are the reason: each resolves its portal target with
	   `closest('[data-qm-root]')`, which is this element, so an `overflow` here clips the
	   menu a leaf raised. Mounted in a page that scrolls, nothing clips; mounted in a
	   pane that does, the host says so and takes the clipping it would have had from its
	   own scrolling frame either way. The tail rides with the scroller because it is only
	   meaningful under one: dead space below the last card, so it can be read mid-pane
	   rather than against the bottom edge.

	   The height is what makes the rest of the rule mean anything, and it is the pane's
	   rather than a number of ours: `overflow` on a box that grows to its content never
	   has anything to scroll, so the stack would run past the pane and be clipped by
	   whatever the host frames it with. Taking the pane's height is the whole of what
	   `.qm-pane` claims (THEMING §"Drop it in"), and it resolves to `auto` on a mounting
	   site with no height of its own, which is the page form kept. The cards do not
	   shrink to fit: a flex item's automatic minimum floors each at its own height, so
	   the page overflows and scrolls rather than squashing.

	   It scrolls one way (INVARIANTS §"A pane scrolls down and never sideways").

	   A pane is where the host has already framed the surface, so the margins step in and the
	   width they give back goes to what is written. A focus scrolled to from below stops under
	   the title held at the top. */
	:global(:where(.qm-editor.qm-pane)) {
		height: 100%;
		overflow: hidden auto;
		overscroll-behavior: none auto;
		padding-inline: max(var(--_qm-space-4), calc((100% - var(--_qm-measure)) / 2));
		scroll-padding-block-start: calc(
			max(var(--_qm-tap-min), var(--_qm-text-title) * var(--_qm-leading-tight)) + var(--_qm-space-3)
		);
		/* The tail is the toast's slot, not padding: a sticky box stops at its scroller's
		   padding, and a slot ending above the pane's foot would hold its toast there. */
		padding-block-end: 0;
		--tail-room: 1 0 var(--_qm-tail);
		--title-hold: sticky;
	}
	/* The page's tone is handed down to a card's title, which rides over what scrolls under
	 it. `isolation` keeps that order inside the card, so nothing in one stands over a
	 surface the root floats. */
	.qm-primary,
	.qm-card-slot {
		isolation: isolate;
		background: inherit;
	}
	/* An open panel hangs over the card after its own, and under what the root floats. */
	:is(.qm-primary, .qm-card-slot):has(:global(.qm-island-panel:not([hidden]))),
	:global(:where(.qm-editor > [data-bits-floating-content-wrapper] > *)) {
		z-index: 1;
	}
	.qm-primary {
		padding-block-start: var(--_qm-space-5);
	}
	/* The pane's tail is the body's to click into, so the toast's slot takes none of it. */
	.qm-primary-last {
		display: flex;
		flex-direction: column;
		flex: 1 0 auto;
	}
	.qm-primary-last ~ .qm-toast-slot {
		flex: 0 0 0;
	}
	.qm-card-slot {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space-3);
	}
	/* A card proposed new and a card proposed taken out, in the review's one hue: a preview
	   where the new card would stand, the card's own ground under the tint, and a mark round
	   the whole of a card that would go, its values struck as a removed row's are. An edge
	   is dashed at rest and solid and a step heavier on the current one, so the one the
	   answer card is for is told from the open ones round it by more than strength. */
	.qm-review-card-remove {
		display: contents;
		background: inherit;
	}
	.qm-review-card-remove.qm-review-on {
		display: block;
		border-radius: var(--_qm-radius);
		outline: var(--_qm-border-width) dashed var(--_qm-review-line);
		outline-offset: var(--_qm-space-2);
	}
	.qm-review-card-remove.qm-review-lit {
		outline-style: solid;
		outline-width: var(--_qm-vertical-width);
	}
	.qm-review-head {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space-2);
	}
	.qm-review-card-add {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space);
		padding: var(--_qm-space-3);
		border-radius: var(--_qm-radius);
		background: linear-gradient(var(--_qm-review-tint), var(--_qm-review-tint)) var(--_qm-surface);
	}
	/* A control showing a value a proposal would write, which it cannot draw as words: the review
	   tint over the whole control and an edge in the review line, so the mark is not colour alone,
	   laid over it so it takes no room and moves nothing. It takes
	   the box's `::after` whole, over what the arrival wash or a tap floor set there. A member a
	   proposal takes out is struck where it stands. */
	:global([data-qm-proposed]),
	:global(.qm-review-added-box :is(.qm-toggle, .qm-tick)) {
		position: relative;
	}
	:global([data-qm-proposed])::after,
	:global(.qm-review-added-box :is(.qm-toggle, .qm-tick))::after {
		content: '';
		position: absolute;
		inset: 0;
		width: auto;
		height: auto;
		transform: none;
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-review-tint);
		outline: var(--_qm-border-width) dashed var(--_qm-review-line);
		outline-offset: calc(-1 * var(--_qm-border-width));
		opacity: 1;
		pointer-events: none;
		transition: background-color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	/* The current one's edge is solid and a step heavier, as a removed card's ring is. */
	:global([data-qm-proposed-lit])::after,
	:global(.qm-review-lit > .qm-review-added-box :is(.qm-toggle, .qm-tick))::after {
		background: var(--_qm-review-lit);
		outline-style: solid;
		outline-width: var(--_qm-vertical-width);
		outline-offset: calc(-1 * var(--_qm-vertical-width));
	}
	/* A switch and a tick say their state in a fill, which a tint over it blends with, so the
	   mark is a tinted band round them and leaves the fill as it is. */
	:global(:is(.qm-toggle, .qm-tick)[data-qm-proposed])::after,
	:global(.qm-review-added-box :is(.qm-toggle, .qm-tick))::after {
		inset: calc(-1 * var(--_qm-space));
		border: var(--_qm-space) solid var(--_qm-review-tint);
		border-radius: calc(var(--_qm-radius-inner) + var(--_qm-space));
		background: none;
	}
	:global(.qm-toggle[data-qm-proposed])::after,
	:global(.qm-review-added-box .qm-toggle)::after {
		border-radius: var(--_qm-radius-pill);
	}
	:global(:is(.qm-toggle, .qm-tick)[data-qm-proposed-lit])::after,
	:global(.qm-review-lit > .qm-review-added-box :is(.qm-toggle, .qm-tick))::after {
		border-color: var(--_qm-review-lit);
		background: none;
	}
	:global([data-qm-removes]) {
		text-decoration: line-through;
		text-decoration-color: var(--_qm-review-line);
	}
	/* A member a proposal would add, drawn as its own control holding the value: each box in it
	   under the tint, which a box's own fill keeps beneath, and the current one ringed. A switch
	   and a tick take the band a proposed one does. */
	:global(.qm-review-added-box) {
		display: contents;
		pointer-events: none;
	}
	/* What a record would add is read and not written, so a list in it offers no row. */
	:global(.qm-review-added-box .qm-add-below) {
		display: none;
	}
	:global(.qm-review-added-box :is(.qm-control-box, .qm-input)) {
		background-image: linear-gradient(var(--_qm-review-tint), var(--_qm-review-tint));
		outline: var(--_qm-border-width) dashed var(--_qm-review-line);
		outline-offset: calc(-1 * var(--_qm-border-width));
	}
	:global(.qm-review-lit > .qm-review-added-box :is(.qm-control-box, .qm-input)) {
		background-image: linear-gradient(var(--_qm-review-lit), var(--_qm-review-lit));
		outline-style: solid;
		outline-width: var(--_qm-vertical-width);
		outline-offset: calc(-1 * var(--_qm-vertical-width));
	}
	/* A row a proposal would take out: no tint, which only ever means "would come", but a ring
	   in the review line laid outside the row so it takes no room, its values struck and its
	   labels left alone. The current one's ring is a step stronger, as a removed card's. */
	:global([data-qm-removed]) {
		border-radius: var(--_qm-radius-inner);
		outline: var(--_qm-border-width) dashed var(--_qm-review-line);
	}
	:global([data-qm-removed-lit]) {
		outline-style: solid;
		outline-width: var(--_qm-vertical-width);
	}
	/* What a removed row or card holds is what the reader reads to answer it, so its words
	   step back to the label ink under the strike, as a struck word does in a paragraph
	   (`codec/prose.css`), and no further: the ring, the strike and the tag say removed. A
	   switch and a tick have no word to strike and keep their state as drawn. */
	:global(
		:is([data-qm-removed], .qm-review-card-remove.qm-review-on)
			:is(.qm-control-box:not(.qm-element-summary), .qm-input, .qm-prose, .qm-element-preview)
	) {
		color: var(--_qm-ink-label);
	}
	/* The strike falls on a value alone, never on the box holding it, which would carry it onto
	   an empty field's hint and a button's label: a strike drawn on a box reaches every word
	   in it. A date's segments are a value only once none of them is a hint. */
	:global(
		:is([data-qm-removed], .qm-review-card-remove.qm-review-on)
			:is(
				.qm-input:not(:placeholder-shown),
				.ProseMirror > :not(.qm-prose-placeholder),
				.qm-select:not([data-ghosted='']) .qm-select-shown,
				.qm-date:not(:has([data-ghosted='hint'])) .qm-date-segment,
				.qm-date-unread,
				.qm-element-preview
			)
	) {
		text-decoration: line-through;
		text-decoration-color: var(--_qm-review-line);
	}
	@media (forced-colors: active) {
		.qm-review-card-remove.qm-review-on,
		:global([data-qm-proposed])::after,
		:global([data-qm-removed]),
		:global(.qm-review-added-box :is(.qm-control-box, .qm-toggle, .qm-tick, .qm-input)) {
			outline-color: Highlight;
		}
	}
	.qm-review-card-add.qm-review-lit {
		background: linear-gradient(var(--_qm-review-lit), var(--_qm-review-lit)) var(--_qm-surface);
	}
	.qm-review-card-add-head {
		display: flex;
		align-items: baseline;
		gap: var(--_qm-space-2);
	}
	.qm-review-card-add-title {
		font-size: var(--_qm-text-title);
		font-weight: var(--_qm-weight-mid);
		&.untitled {
			font-weight: normal;
			color: var(--_qm-ink-label);
		}
	}
	.qm-review-card-tag {
		font-size: var(--_qm-text-label);
		font-weight: var(--_qm-weight-mid);
		color: var(--_qm-ink-label);
	}
	.qm-review-card-add-fields {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--_qm-space) var(--_qm-space-3);
		margin: 0;
		font-size: var(--_qm-text-label);
	}
	.qm-review-card-add-fields dt {
		color: var(--_qm-ink-label);
	}
	.qm-review-card-add-fields dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.qm-review-card-add-text {
		margin: 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	@media (forced-colors: active) {
		.qm-review-card-add {
			outline: var(--_qm-border-width) solid CanvasText;
		}
	}
	/* The rule runs to the page's edges, past the column, drawn as an outset of nothing so it
	 adds no width to scroll. A button on it that comes and goes with a pointer takes no room, so the
	 card under stands as far from every rule; one drawn at rest under a finger keeps its target's
	 height, the rule through its middle. */
	.qm-add-card {
		position: relative;
		display: flex;
		justify-content: center;
	}
	.qm-add-card::before {
		content: '';
		position: absolute;
		inset-inline: 0;
		inset-block-start: calc(50% - var(--_qm-border-width) / 2);
		height: var(--_qm-border-width);
		border-image: linear-gradient(var(--_qm-divider), var(--_qm-divider)) 0 fill / 0 / 0 100vw;
	}
	.qm-card-slot > .qm-add-card {
		margin-block-end: var(--_qm-space);
	}
	.qm-kind-menu {
		max-height: var(--bits-dropdown-menu-content-available-height);
		overflow-y: auto;
	}
	/* A round of the page set on the rule, edged as the rule is.

	 `:global`, because the multi-kind trigger is bits-ui's own element and a `class`
	 passed to a primitive is a plain string that never picks up the scoping hash:
	 the same seam the enum trigger is styled through. */
	.qm-add-card :global(.qm-add-btn) {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--_qm-space);
		box-sizing: border-box;
		width: calc(var(--_qm-space-5) + var(--_qm-space));
		height: calc(var(--_qm-space-5) + var(--_qm-space));
		align-self: center;
		padding: 0;
		border: var(--_qm-border-width) solid var(--_qm-divider);
		background: var(--_qm-page);
		transition:
			border-color var(--_qm-duration-fast) var(--_qm-ease-reverse),
			color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-add-card :global(.qm-add-btn svg) {
		width: var(--_qm-glyph-control);
		height: var(--_qm-glyph-control);
	}
	.qm-add-card :global(.qm-add-btn:hover),
	.qm-add-card :global(.qm-add-btn[data-state='open']) {
		border-color: var(--_qm-well-edge-active);
		color: var(--_qm-ink);
	}
	@media (hover: hover) {
		.qm-add-card::after {
			content: '';
			position: absolute;
			inset-inline: 0;
			inset-block: calc(50% - var(--_qm-space-3));
		}
		.qm-add-card :global(.qm-add-btn) {
			z-index: 1;
			position: absolute;
			inset-block-start: 50%;
			translate: 0 -50%;
		}
		.qm-add-card:not(:hover) :global(.qm-add-btn:not(:focus-visible, [data-state='open'])) {
			border-color: transparent;
			background: none;
			color: transparent;
		}
	}
	@media not (hover: hover) {
		.qm-add-card:not(.qm-add-card-bare) {
			min-height: var(--_qm-tap-min);
			margin-block-end: 0;
		}
		.qm-add-card-bare :global(.qm-add-btn) {
			display: none;
		}
	}
	/* No rule runs under these: a rule starts a card, and here there is none yet. */
	/* Words with no outline, their first on the column's edge, each as tall as a shut section's
	 pill or as a target where that is taller. */
	.qm-add-kinds {
		display: flex;
		flex-wrap: wrap;
		gap: var(--_qm-space-2) var(--_qm-space-3);
		margin-inline-start: calc(-1 * var(--_qm-space));
	}
	.qm-add-kind {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		min-height: max(var(--_qm-tap-min), calc(var(--_qm-space) * 7));
		padding: var(--_qm-space);
		border-radius: var(--_qm-radius-inner);
		font-size: var(--_qm-text-label);
		font-weight: var(--_qm-weight-mid);
		line-height: var(--_qm-leading-tight);
		text-align: start;
		overflow-wrap: anywhere;
	}
	@media (forced-colors: active) {
		.qm-add-card::before {
			border-image: none;
			background: CanvasText;
		}
	}
</style>
