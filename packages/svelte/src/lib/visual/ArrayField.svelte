<!--
 An `array` field → an add/remove repeater. Elements commit by value: every
 edit / add / remove / move rebuilds the whole array and hands it to the parent's typed
 `writer.set(field, wholeArray)` (arrays are not op-addressed). Element control
 by `items.type`: `richtext` / `text` → a prose element
 ({@link ProseValue}), `object` → a summary row that opens onto a subform, or a
 table's row where the array asks for one and the cells are short, a number, an enum, a
 boolean or a date → that type's own control, everything else → a text input. The add
 chip stands below the rows' box, on the box's own edge (INVARIANTS §"A box holds
 content, and the add stands below it"). Its words are a bare verb; its accessible name adds
 the label, for a reader who reaches the chip by Tab without passing the label. {@link Field} skips its own label for array controls and hands this component the label track with it. An array declaring
 `max:` disables the chip at the cap and draws the count beside it from the last
 quarter of the cap: a disabled button takes no focus, so a `title` reaches neither a
 screen reader nor a touch user, and the count is the carrier; short of the cap's last
 quarter it is a figure with nothing to warn of.

 An `object` element collapses: the row is its own summary, a box that opens onto
 {@link ObjectField}. Collapsed, the summary draws the words of the record's first
 one-line text cell, what tells one row from the next, open or closed, so opening a row
 leaves its name where it was; a record with none is titled `Item` and its 1-based number. The words are no part of the
 row's name, which keeps the number.
 Open, the summary keeps its triangle and its remove where they stood, and
 lets its box go: a line at the tap rung over the subform, so the one thing a press
 on it moves is the triangle. Each row opens and closes on its own: a
 press on a summary toggles that row, and opening one leaves every other where it
 stands, so a landing never folds the row the author was in. A list of one record
 draws it open, on mount and whenever a remove leaves one: its summary would only be
 a press in front of the one record there is. Opening is part of a landing rather than something the user does first:
 `focusPath` opens the row it is aimed at before it focuses, and hands the rest of the
 walk to that row's subform, which is how a row two closed boxes down is reached.

 The table (`layout: 'table'`) is the
 same row machine in another presentation: the same ids, the same splices, the same
 landing and the same cell keys, over rows that are always open, each cell the
 property's ordinary control on the track the header names ({@link ObjectField}
 `bare`), resting without its well (INVARIANTS §"A table's cell rests without its
 well"). A plain ↑/↓ a cell has no use for walks its column, and a paste of
 spreadsheet cells lands as cells (`onRowPaste`). Every row of it is open, yet it stands
 on the field's own edge with no vertical, the header and the rules being what say its
 cells are one figure. A table composes by
 position, so it recurses into nothing: `arrayLayout` declines it for a row holding a
 container or a block prose cell.

 The row's controls are inside the element: a slab over the end of the element's own
 box, taking its two end-side corners: the remove. Every element's drag handle hangs
 off its start edge instead, as a table grip does, once the list holds a second element
 to move it past; a lone element's handle is an empty track. So a row's box is the element's box, and an array's rows end where
 every other field's control does. On an object element that box is the summary rather
 than the open row: a destructive control belongs to the line it sits on, not to
 everything that line has unfolded. A table draws one handle, just outside its box beside the
 row the pointer or the focus is in: a drag moves the row and a press opens its menu
 (`core/linemenu.ts`), which adds a row on either side of it and removes it. So a table's rows
 draw no control of their own, and the handle stays put while the cells scroll. The line an
 empty table is typed in is no element and has none.

 Keys carry the list without the mouse. In a table Enter goes down the column, and from the
 last row to a new one. In a list Enter inserts a sibling below and takes the
 caret there, and short of a prose line's end splits the line there, as a bulleted list
 does, and on a blank line does nothing; a paste of several lines into a prose row opens a row per line; Backspace at a
 prose line's start joins it onto the line above and Delete at its end joins the next
 onto it, each one commit. A prose element whose `items` declares a `shape` holds lines of its own, so Enter breaks a line inside it and Alt+Enter inserts the sibling, and a paste stays in the element. Backspace on an empty element removes it and hands focus back up the list, Alt+↑/↓
 anywhere in a row of the list moves it, the nearest row answering and never
 the record around a nested one: the twin of the handle's drag. A move is one splice of the ids
 and of the values together, the mechanism insert and remove use, so an element keeps
 its id for life and no prose leaf inside it remounts; the open row stays open across
 its own move, and `animate:reorder` holds the moving row as it holds a card.

 A change to the rows (an insert, a remove, a split, a join, a paste over rows, a move)
 is one step of the document's history, a removal offered on the toast included.

 An empty list of lines and an empty table draw a standing row to type
 into, so a list's first line takes no press of the add chip first. The row is not an
 element and draws as one that is not there yet: a row's own box with no remove, holding
 the words `arrayStanding` where its control ghosts words and muted where it cannot. A
 table's stands under the header, so the box says what a row of it wants, and its cells
 hold their defaults as an added row's do. Nothing commits until it holds something, so the field
 stays where it was, absent or `[]`, and Enter and Backspace have nothing to act on.
 Its first non-empty edit or paste commits it as the list's first element, keeping its
 id, so the caret stays in the leaf it is typing into.

 An add after the last element, by the chip or by Enter, opens the same standing row
 there in a list of text or numbers and in a table, since a blank row prints: a line item
 of zeroes, a numbered heading over nothing. It commits once it holds something, stays
 until its remove dismisses it, and takes the focus back from a further add. A row put in between two
 others commits as it opens, its place being what was asked for, and so does a record.

 A scalar element's row is its type's control, and the row's keys are that control's:
 Enter and Backspace are a line's, so the remove is a tab stop here. A new row holds
 what the type holds empty: the blank for an enum or a date, `false` for a boolean. A
 number has no empty answer, so a
 number row emptied is a row removed, offered back on the toast. Enter in a number row
 holding a number moves on, as on a line: to the next row with its number selected, or
 from the last to the standing row.

 An unset array whose `default:` holds elements draws them as its rows, at the default
 rung (`data-default` on the rows' box), since they are what prints. The rows are the
 declared literal rather than resolve's form, which completes a record against `items`:
 every gesture — an edit in a row, Enter, a remove, a move, the add chip — commits the
 whole array with the change in it, and a take writes only what the author declared.
 Removing the last row commits `[]`, the empty answer.
-->
<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { keycap, wording } from './strings.js';
	import { answerDraft, isRestoring, saysRemoved } from './undo.svelte.js';

	// The surface's words, ambient from the editor root; the package's English
	// off-tree, so this component renders standalone too.
	const t = wording();
	const removed = saysRemoved();
	import { onDestroy, tick, untrack } from 'svelte';
	import type { Content, PathStep, QuillFieldSchema } from '@quillmark/wasm';
	import { emptyContent } from '../core/codec/index.js';
	import { createLifespan } from '../core/teardown.js';
	import {
		IdSeq,
		baseType,
		controlKind,
		firstShortText,
		declaredContent,
		fieldTitle,
		leafFlags,
		nearCap,
		pastedCell,
		pastedGrid,
		renderedBoolean,
		schemaAt,
		textCap,
		type ArrayLayout
	} from './structure.js';
	import {
		numberProposal,
		putsIn,
		membersOf,
		textsOf,
		type TextProposal,
		splitReview,
		valueIn,
		type DeepReview,
		type FieldProposal
	} from './review.js';
	import { review as reviewState } from './review.svelte.js';
	import { asContent } from '../core/codec/index.js';
	import ReviewRows from './ReviewRows.svelte';
	import { splitDeep, unrouted, type DeepDiagnostic } from './diagnostics.js';
	import { propertyDomIds } from './domid.js';
	import { stepsTo, type LandingBox, type Subform } from './leaves.js';
	import { landed } from '../core/landing.js';
	import { openLineMenu, type LineMenu } from '../core/linemenu.js';
	import { byPointer } from '../core/modality.js';
	import { reorder, reorderArm } from './motion.js';
	import { rowDrag } from './rowdrag.svelte.js';
	import Icon from './icons/Icon.svelte';
	import TextField from './TextField.svelte';
	import NumberField from './NumberField.svelte';
	import EnumField from './EnumField.svelte';
	import BooleanField from './BooleanField.svelte';
	import DateField from './DateField.svelte';
	import ImageField from './ImageField.svelte';
	import ObjectField from './ObjectField.svelte';
	import ProseValue from './ProseValue.svelte';
	import FieldLabel from './FieldLabel.svelte';
	import DiagnosticList from './DiagnosticList.svelte';
	import './controls.css';

	/** The disclosure glyph, at the size a panel header's own takes: one
	 *  disclosure figure per surface, so it is one glyph at one size. */
	const CHEVRON = 16;
	/** How many characters of a removed row's words name it. */
	const NAMED = 30;
	/** The keys that move a record or a table's row and remove it, as `aria-keyshortcuts`. */
	const ROW_KEYS = 'Alt+ArrowUp Alt+ArrowDown Meta+Backspace Control+Backspace';

	interface Props {
		value: unknown;
		/** The declared `default:`: the rows an unset array draws, which a gesture takes. */
		fallback?: unknown[];
		items: QuillFieldSchema | undefined;
		/** How the elements draw: the record list, or the table an `array<object>` of
		 * short cells asks for (`arrayLayout`). */
		layout?: ArrayLayout;
		/** The schema's `max:`, past which the add chip disables and Enter stops
		 * inserting; `undefined` is no cap. */
		max?: number;
		/** Accessible-name prefix for the element controls (`label` + 1-based index). */
		label?: string;
		/** Schema `description`: the label's help affordance. */
		description?: string;
		/** The label's own DOM id. An array is a group (N inputs, no single `for`
		 * target) so the label names the set and each element keeps its indexed
		 * `aria-label`. */
		labelId?: string;
		/** Where the description parks, for the group's `aria-describedby`. */
		descriptionId?: string;
		/** The field is blank and may stay so ({@link FieldLabel}). */
		blank?: boolean;
		/** The field's control id: the base an `object` element's subform derives its
		 * properties' own names from, one `-e-<element id>` segment down, so each open
		 * record's cells carry real `<label for>` pairs like every other control. */
		idBase?: string;
		/** The boundary's nested content read, rooted at this field: `path` is a
		 * `PathStep[]` from the field to the leaf, so `[i]` is element `i` and
		 * `[i, key]` a content cell of an `object` element's subform (`Field`,
		 * `reader.getContentAt`). The codec is the leaf's own declared type's. Asked
		 * only for a content-typed leaf: on any other the read is not content and
		 * throws. `undefined` for a leaf the stored value does not reach — a slot this
		 * control has spliced in and whose commit has yet to land, or was refused. */
		contentAt: (path: PathStep[]) => Content | undefined;
		/** `undefined` unsets the list, as an undo back to one never written does. */
		onCommit: (arr: unknown[] | undefined) => void;
		/** The diagnostics routed into this array, each with its steps still to walk: one
		 * naming a row draws under that row — under its head while it is collapsed, under
		 * the cell once it is open — and one naming no row draws at the list's foot. */
		diagnostics?: readonly DeepDiagnostic[];
		/** The review items naming a place inside this list, each with its steps still to
		 *  walk from it: a member's under its row, a record's cell handed to the open row
		 *  that draws it, and a member past the last at the list's foot (`ReviewRows`). */
		review?: readonly DeepReview[];
	}
	let {
		value,
		fallback,
		items,
		layout = 'list',
		max,
		label,
		description,
		labelId,
		descriptionId,
		blank = false,
		idBase,
		contentAt,
		onCommit,
		diagnostics,
		review
	}: Props = $props();

	// The element control is the item schema's own, with no departure: a content-typed
	// element mounts the prose leaf its scalar field mounts, reading through
	// `contentAt` whatever the element rests as. An array declaring no `items`
	// has text elements.
	const control = $derived(items ? controlKind(items) : 'text');
	/** A prose element whose `items` declares a `shape`: its own lines, which Enter breaks and
	 *  Alt+Enter leaves for a sibling. */
	const multiline = $derived(control === 'prose' && !leafFlags(items).inline);
	const table = $derived(layout === 'table' && control === 'object');
	/** A list of text or figures stands as one box, its rows parted by the edge they share. */
	const joined = $derived(control === 'prose' || control === 'number');
	const columns = $derived(Object.entries(items?.properties ?? {}));
	/** A column's track. A cell that fills its width takes a share of what the field has
	 *  spare, a control of one width (an enum, a date, a number) rests at its content,
	 *  and a switch at its mark; every track's base is what its cells cannot shrink
	 *  below, so a field too narrow for the floors scrolls sideways. */
	const tracks = $derived(
		columns
			.map(([, sub]) => {
				const kind = controlKind(sub);
				if (kind === 'boolean') return 'auto';
				if (kind === 'prose' || kind === 'text') return 'minmax(min-content, 1fr)';
				return 'minmax(min-content, max-content)';
			})
			.join(' ')
	);
	const defaulted = $derived(value == null && (fallback?.length ?? 0) > 0);
	// A bare value is the one-element list the render floor wraps it into (quillmark/INVARIANTS
	// §"Coercion is the type predicate"), and the reader answers no element of it.
	const bare = $derived(value != null && !Array.isArray(value));
	const arr = $derived(rowsOf(value));
	function rowsOf(v: unknown): unknown[] {
		if (v == null) return fallback ?? [];
		return Array.isArray(v) ? v : [v];
	}
	/** The rows' content read: the boundary's, or, while the rows are the default or a
	 *  bare value, the literal's own leaf at the codec its declared type names. */
	function readAt(path: PathStep[]): Content | undefined {
		if (!defaulted && !bare) return contentAt(path);
		const leaf = schemaAt({ type: 'array', items }, path);
		let v: unknown = arr;
		for (const step of path) v = (v as Record<string | number, unknown> | undefined)?.[step];
		return leaf ? declaredContent(v, baseType(leaf) === 'richtext') : undefined;
	}
	const atCap = $derived(max != null && arr.length >= max);
	/** The count draws once the cap is a quarter or less away, and always at it. */
	const counted = $derived(max != null && nearCap(arr.length, max));
	const routed = $derived(splitDeep(diagnostics));
	const foot = $derived(
		unrouted(routed, (step) => typeof step === 'number' && step >= 0 && step < arr.length)
	);
	const reviewed = $derived(splitReview(review));
	/** An item on a row that adds members in front of it, which the row does not draw. Its
	 *  steps are past the row's, which is a member's index. */
	const inserting = (e: DeepReview): boolean => !e.steps.length && putsIn(e.item, [0]);
	/** A row's review items: the member's own, and those inside it. */
	const rowReview = (k: number): DeepReview[] =>
		k < arr.length ? (reviewed.below.get(k) ?? []).filter((e) => !inserting(e)) : [];
	/** The members a review would put in front of row `k`, each with the item that adds it. */
	const insertedAt = (k: number): { item: FieldProposal; after: unknown }[] =>
		k < arr.length
			? (reviewed.below.get(k) ?? [])
					.filter(inserting)
					.flatMap(({ item }) => membersOf(item).map((after) => ({ item, after })))
			: [];
	const ownReview = (k: number): DeepReview[] => rowReview(k).filter((e) => !e.steps.length);
	/** A row's own removal: the proposal that takes the member out, drawn on the whole row. */
	const removal = (k: number): FieldProposal | undefined =>
		ownReview(k).find((e) => e.item.after === undefined)?.item;
	/** A row's items its controls mark, less its removal, which the row draws. */
	const rowKept = (k: number): DeepReview[] => {
		const gone = removal(k);
		return gone ? rowReview(k).filter((e) => e.item !== gone) : rowReview(k);
	};
	const innerReview = (k: number): DeepReview[] => rowReview(k).filter((e) => e.steps.length);
	/** A scalar row's own proposal, which the row draws in place: a line of text as a word diff
	 *  over the row, any other value as the value it would hold. A removal stays a mark. */
	const rowOwn = (k: number): FieldProposal | undefined =>
		scalar || control === 'prose'
			? ownReview(k).find((e) => e.item.after !== undefined)?.item
			: undefined;
	const rowText = (k: number): TextProposal[] | undefined =>
		control === 'prose'
			? textsOf(
					ownReview(k)
						.filter((e) => e.item.after !== undefined)
						.map((e) => e.item)
				)
			: undefined;
	const rowNumber = (k: number): { id: string; after: string } | undefined =>
		control === 'number' ? numberProposal(rowOwn(k)) : undefined;
	const rowWorded = (k: number): { id: string } | undefined => rowText(k)?.[0] ?? rowNumber(k);
	const rowShown = (k: number): unknown => {
		const own = rowWorded(k) ? undefined : rowOwn(k);
		return own ? own.after : arr[k];
	};
	/** A commit on a row that shows one value answers the proposal on it: the proposed value
	 *  accepts it, any other dismisses it. */
	const commitRow = (k: number, v: unknown): void => {
		const own = rowWorded(k) ? undefined : rowOwn(k);
		if (own && reviewing.answerWith(own.id, v)) return;
		commitElement(k, v);
	};
	/** A row's marks: its proposals less the one its control draws as words. */
	const rowMarks = (k: number): DeepReview[] => {
		const drawn = new Set([...(rowText(k) ?? []), rowNumber(k)].map((p) => p?.id));
		return rowKept(k).filter((e) => !drawn.has(e.item.id));
	};
	/** What a row taken out carries: its item's id and the current one lit, so the row is where
	 *  the answer card stands. */
	const removedRow = (k: number) => {
		const gone = removal(k);
		return gone
			? {
					'data-qm-review': gone.id,
					'data-qm-removed': '',
					'data-qm-removed-lit': reviewing.lit === gone.id ? '' : undefined
				}
			: {};
	};
	/** What has no row to draw under: a member past the last, and a place no row holds. A
	 *  table's rows are cells alone, so a member's own item is drawn here too, by its number. */
	const footAll = $derived([
		...reviewed.here,
		...[...reviewed.below].flatMap(([step, list]) => {
			const held = typeof step === 'number' && step >= 0 && step < arr.length;
			return list
				.filter(
					(e) => !held || (table && !inserting(e) && !e.steps.length && e.item.after !== undefined)
				)
				.map((e) => ({ steps: [step, ...e.steps], item: e.item }));
		})
	]);
	/** Members past the last, drawn as preview rows where they would stand. */
	const added = $derived(
		footAll.filter(
			(e) =>
				e.steps.length === 1 &&
				typeof e.steps[0] === 'number' &&
				e.steps[0] >= arr.length &&
				!('ahead' in e.item) &&
				e.item.after !== undefined
		)
	);
	const reviewFoot = $derived(footAll.filter((e) => !added.includes(e)));
	const reviewing = reviewState();

	// Parallel stable ids, one per element, kept in lockstep with the data below.
	// Seeded eagerly so a non-empty array renders its rows on the first pass:
	// an effect-only seed mounts every element editor in a second render.
	const seq = new IdSeq();
	// svelte-ignore state_referenced_locally
	let ids = $state<string[]>(seq.take(rowsOf(value).length));
	// The standing row's id, taken at its first commit and replaced: the row it
	// becomes keeps the id, so its leaf never remounts under the keystroke.
	let standingId = $state(seq.next());
	// A boolean row is never empty, so a list of them has no row that is not one yet.
	const standing = $derived(
		(table || control !== 'object') &&
			control !== 'boolean' &&
			arr.length === 0 &&
			(max == null || max > 0)
	);
	/** What the standing row ghosts: that the list may stay empty, else what typing there does. */
	const standingWords = $derived(
		blank && !ids.length ? t.strings.optionalGhost : t.strings.arrayStanding
	);
	/** Whether the standing row is drawn: a gesture lands on it, which holds no element yet. */
	const onStanding = $derived(standing && ids.length === 0 && !added.length);
	/** The standing row an add opens after the last element (see the header). */
	let adding = $state(false);
	/** Whether an element can be told from a blank one, so an add waits on the standing row: a
	 *  record commits as it opens, and the pick of a choice is its own first press. */
	const waits = $derived(table || joined || control === 'text');
	const pending = $derived(adding && waits && !onStanding && !atCap);
	const rowIds = $derived(onStanding ? [standingId] : pending ? [...ids, standingId] : ids);
	/** Whether the rows draw nothing: no row, standing or held, and no member a review adds. */
	const rowless = $derived(rowIds.length === 0 && !added.length);
	/** Whether the element's keys are its control's own, the row wiring none. */
	const scalar = $derived(
		control === 'number' || control === 'enum' || control === 'boolean' || control === 'date'
	);
	// ── The rows an undo puts back ──────────────────────────────────────────────
	// The document's history hands the list its values and no rows, so the list remembers the
	// ids it drew each reshaped state under: a state that comes back takes its rows back too,
	// and no row draws its neighbour.
	const drewAs = new Map<string, string[]>();
	const REMEMBERED = 100;
	function remember(values: unknown[], rows: string[]): void {
		drewAs.set(JSON.stringify(values), rows);
		if (drewAs.size > REMEMBERED) drewAs.delete(drewAs.keys().next().value!);
	}
	/** Remember the rows either side of a reshape, the later as the store hands them back. */
	function reshaped(values: unknown[], rows: string[]): void {
		remember(values, rows);
		const now = ids.slice();
		void (async () => {
			if (await span.resumes(tick())) if (ids.join() === now.join()) remember(arr, now);
		})();
	}

	// Another writer's insert or removal, which moves the count and tells this list nothing: the
	// rows alike at each end keep their ids, so the caret stays in the row it is in. Order is
	// maintained by the mutators, not here. `pre`, so no row draws its neighbour's value first.
	// svelte-ignore state_referenced_locally
	let drew = rowsOf(value);
	$effect.pre(() => {
		const now = arr;
		const was = drew;
		drew = now;
		const n = now.length;
		const held = ids;
		const known = now === was || !isRestoring() ? undefined : drewAs.get(JSON.stringify(now));
		if (known && known.length === n) {
			for (const id of held) if (!known.includes(id)) drop(id);
			ids = known.slice();
			return;
		}
		if (held.length === n) return;
		const alike = (i: number, j: number): boolean =>
			i >= 0 && i < was.length && JSON.stringify(was[i]) === JSON.stringify(now[j]);
		const least = Math.min(held.length, n);
		let head = 0;
		let tail = 0;
		if (was.length === held.length) {
			while (head < least && alike(head, head)) head++;
			while (tail < least - head && alike(was.length - 1 - tail, n - 1 - tail)) tail++;
		} else head = least;
		const kept = least - tail;
		const next = [
			...held.slice(0, kept),
			...seq.take(n - kept - tail),
			...held.slice(held.length - tail)
		];
		for (const id of held) if (!next.includes(id)) drop(id);
		ids = next;
	});

	// The focus targets, keyed by element ID rather than index: an index goes stale on
	// the splice that focus is chasing. An element control exposes `focus()` because a
	// text element and a prose element disagree on what focusing is: the difference
	// is stated on `ProseValue.focus`, which owns it.
	//
	// Every path that drops an id deletes its entry: `bind:this` teardown nulls the
	// value on unmount and leaves the key, so a card that outlives its elements
	// accumulates one dead key per element ever created.
	//
	// `$state` for the binding's sake, not this component's: nothing here reads `els`
	// reactively (every read is inside an event handler or a post-flush focus hop), but
	// `bind:this` into a property of a plain object is a write Svelte cannot track, and
	// it says so once per element per render. Thirteen lines on one memo's first paint,
	// in the console a consumer is reading to find its own defects. Same shape
	// {@link Card} keeps its header/panel refs in.
	const els: Record<
		string,
		| {
				focus: () => void;
				setCaret?: (pos: number) => void;
				caret?: () => number | undefined;
				current?: () => Content | undefined;
				appended?: (tail: Content) => { content: Content; caret: number } | undefined;
		  }
		| undefined
	> = $state({});
	/** Focus row `id`'s control: through its handle where it exports one, else the first
	 *  control the row's markup holds, its remove aside. */
	function focusRow(id: string): void {
		if (table) return cellEls[id]?.focus();
		const el = els[id];
		if (el) return el.focus();
		[...(rowEls[id]?.querySelectorAll<HTMLElement>('input, button') ?? [])]
			.find((n) => !n.classList.contains('qm-remove'))
			?.focus();
	}
	// The rows' own boxes, on the same key and dropped on the same paths: what an
	// element landing blooms in ({@link focusPath}), and what an object row's
	// summary is found through. A row is a box whatever its element type, so the two
	// element shapes register alike.
	const rowEls: Record<string, HTMLElement | undefined> = $state({});
	// A table row's cells, on the same key: the subform a landing and the column-keeping
	// Enter hop reach into. Every table row is open, so there is one per row where the
	// list holds one per open row.
	const cellEls: Record<string, Subform | undefined> = $state({});
	let addEl: HTMLButtonElement | undefined = $state();
	let rowsEl: HTMLElement | undefined = $state();
	function drop(id: string): void {
		delete els[id];
		delete rowEls[id];
		delete cellEls[id];
		delete objEls[id];
		open.delete(id);
	}

	// ── Object elements: each row open on its own ────────────────────────────────
	const open = new SvelteSet<string>();
	// An open row's subform, on the row's id: the landing below walks into it.
	const objEls: Record<string, Subform | undefined> = $state({});

	/** A row's accessible name: its place in the list, then what it shows of its record. */
	function elementName(k: number): string {
		const place =
			label != null ? t.strings.elementUntitled(label, k + 1) : t.strings.elementItem(k + 1);
		return [place, preview(k)].filter(Boolean).join(', ');
	}
	/** What a collapsed row shows of its record: the cell a card's title reads. */
	const preview = (k: number): string | undefined =>
		firstShortText(items?.properties, (arr[k] ?? {}) as Record<string, unknown>);
	// A list of one record opens it where the record has nothing to show collapsed: one that
	// names itself rests as its row, as each of several does, and leaves its lines to what
	// follows the list. Keyed on the count moving, so a press that closes the one row holds
	// until the count moves again; `pre`, so a mount draws it open.
	let seenCount = -1;
	$effect.pre(() => {
		const n = ids.length;
		if (n === seenCount) return;
		seenCount = n;
		if (n === 1 && control === 'object' && !table) {
			const only = ids[0];
			untrack(() => {
				if (!preview(0)) open.add(only);
			});
		}
	});
	/** The label of the record's cell `key`. */
	function cellTitle(key: PathStep | undefined): string | undefined {
		const sub = typeof key === 'string' ? items?.properties?.[key] : undefined;
		return sub && fieldTitle(key as string, sub);
	}
	function toggleRow(id: string): void {
		if (open.has(id)) open.delete(id);
		else open.add(id);
	}
	/** The records a review would add that stand open, by their items. */
	const openAdded = new SvelteSet<string>();
	function toggleAdded(id: string): void {
		if (openAdded.has(id)) openAdded.delete(id);
		else openAdded.add(id);
	}
	const rowName = (k: number): string | undefined =>
		label != null ? `${label} ${k + 1}` : undefined;
	/** What a removal calls the row it took: its own first words, cut to what a toast holds on
	 *  a line, else its place. */
	function removedName(k: number): string {
		const words = [
			...((control === 'object'
				? preview(k)
				: firstShortText({ row: items ?? { type: 'text' } }, { row: arr[k] })) ?? '')
		];
		if (!words.length) return t.strings.elementItem(k + 1);
		const cut =
			words.length > NAMED
				? [
						...words
							.slice(0, NAMED - 1)
							.join('')
							.trimEnd(),
						'…'
					]
				: words;
		return t.strings.undoQuoted(cut.join(''));
	}
	/** A row control's name: its action, and the row, where the row has a name. */
	const rowAction = (action: string, k: number): string => {
		const row = rowName(k);
		return row != null ? t.strings.arrayRowAction(action, row) : action;
	};
	// The count's id, for the chip it describes: off the field's id space where there is
	// one, else this instance's own.
	const uid = $props.id();
	const countId = $derived(`${idBase ?? `qm-${uid}`}-count`);

	// The awaited flush below is the only work that outlives a gesture here, so the
	// span carries the reorder's frame and nothing else: it is the liveness
	// `focusAfterFlush` asks for.
	const span = createLifespan();
	const arm = reorderArm();
	span.onEnd(arm.cancel);
	onDestroy(() => span.end());

	function emptyElement(): unknown {
		if (control === 'prose') return emptyContent();
		if (control === 'object') return {};
		if (control === 'boolean') return false;
		return '';
	}

	/** The standing row becomes an element, the list's first or its last, keeping its id. */
	function claimStanding(): void {
		ids = [...ids, standingId];
		standingId = seq.next();
		adding = false;
	}
	/** An empty list's landing: the standing row where one is drawn, else the add chip. A finger
	 *  that pressed the last row's remove lands on the row and in no text of it, which would
	 *  raise the keyboard. */
	function focusEmpty(fromRemove = false): void {
		if (!onStanding) addEl?.focus();
		else if (fromRemove && globalThis.matchMedia?.('(pointer: coarse)').matches)
			rowEls[standingId]?.focus({ preventScroll: true });
		else focusRow(standingId);
	}
	/** Splice `value` in at `at` under a fresh id and commit it. Every reshape withdraws
	 *  the editor's standing undo offer: a restore reinserts at the index its removal left,
	 *  which a reshape moves (`undo.svelte.ts`). */
	function insertAt(at: number, value: unknown): string {
		const [was, drewn] = [arr, ids.slice()];
		const id = seq.next();
		ids = [...ids.slice(0, at), id, ...ids.slice(at)];
		const next = arr.slice();
		next.splice(at, 0, value);
		onCommit(next);
		reshaped(was, drewn);
		return id;
	}

	function commitElement(k: number, next: unknown): void {
		if (onStanding || (pending && k === ids.length)) {
			if (table ? rowBlank(next as Record<string, unknown>) : cellBlank(next)) return;
			claimStanding();
		} else if (next === undefined && control === 'number') {
			// The focus follows only where the row still held it: a change on leaving is
			// a focus already on its way elsewhere.
			const held = !!rowEls[ids[k]]?.contains(document.activeElement);
			return remove(k, { offer: true, land: held });
		}
		const copy = arr.slice();
		// A cleared element control commits `undefined` (the unset rung), but an
		// array slot is positional: an array defaults as a whole (`[]`), no
		// per-element `default:` to fall back to. Keep the slot as the type's empty
		// element, not an array hole.
		copy[k] = next === undefined ? emptyElement() : next;
		onCommit(copy);
	}
	/** Insert an empty element after `k` (`-1` prepends) and take focus to it: into
	 *  `column` where the gesture came from a table cell, so Enter keeps its column. A
	 *  no-op at the cap: no editor gesture commits an element past `max:`. */
	function insertAfter(k: number, column?: string): void {
		if (atCap) return;
		if (waits && k === ids.length - 1) return stand(column);
		const id = insertAt(k + 1, emptyElement());
		// A row added is a row to fill in, so an object element arrives open: landing on
		// a collapsed empty summary would make adding one a two-press gesture.
		if (control === 'object' && !table) open.add(id);
		void focusAfterFlush(id, column);
	}
	/** Element `k` as `row` and `below` as new elements after it, one commit: a paste or
	 *  a drop of several lines into a row, each line past the first a row as Enter would
	 *  open it. The caret ends where the lines do, at `caret` in the last. */
	function spill(k: number, row: Content, below: Content[], caret: number): void {
		const [was, drewn] = [arr, ids.slice()];
		if (onStanding) claimStanding();
		else if (k === ids.length) claimStanding();
		const at = k + 1;
		const fresh = seq.take(below.length);
		ids = [...ids.slice(0, at), ...fresh, ...ids.slice(at)];
		const next = arr.slice();
		next[k] = row;
		next.splice(at, 0, ...below);
		onCommit(next);
		reshaped(was, drewn);
		void (async () => {
			if (!(await span.resumes(tick()))) return;
			els[fresh.at(-1)!]?.setCaret?.(caret);
		})();
	}
	/** Element `upper + 1` joined onto the end of element `upper`, one commit, the caret
	 *  landing between the two: Backspace at a prose line's start, Delete at its end.
	 *  Whether it joined: not past either end of the list, nor where a leaf is held or
	 *  the joined line would pass the cap. */
	function join(upper: number): boolean {
		if (upper < 0 || upper + 1 >= ids.length) return false;
		const tail = els[ids[upper + 1]]?.current?.();
		const joined = tail && els[ids[upper]]?.appended?.(tail);
		if (!joined) return false;
		const [was, drewn] = [arr, ids.slice()];
		const [kept, gone] = [ids[upper], ids[upper + 1]];
		ids = ids.filter((_, i) => i !== upper + 1);
		drop(gone);
		const next = arr.slice();
		next.splice(upper, 2, joined.content);
		onCommit(next);
		reshaped(was, drewn);
		void (async () => {
			if (!(await span.resumes(tick()))) return;
			els[kept]?.setCaret?.(joined.caret);
		})();
		return true;
	}
	/** Enter in a number row once it holds a number moves on, as Enter on a line does:
	 *  to the row below with its number selected, or after the last to the standing row. */
	function numberEntered(k: number): void {
		if (k >= ids.length - 1) return add();
		focusRow(ids[k + 1]);
		rowEls[ids[k + 1]]?.querySelector('input')?.select();
	}
	/** Enter in a table's cell goes down its column, and past the last row to a new one. */
	function cellEntered(k: number, column: string): void {
		if (k < rowIds.length - 1) return void cellEls[rowIds[k + 1]]?.focusPath([column]);
		// Nothing follows a row that is not an element yet.
		if (k < ids.length) insertAfter(k, column);
	}
	function add(): void {
		insertAfter(ids.length - 1);
	}
	/** Open the standing row after the last element and take the focus to it. */
	function stand(column?: string): void {
		adding = true;
		void focusAfterFlush(standingId, column);
	}
	// Undo from the waiting row takes the row back first, being the last thing asked for.
	$effect(() => {
		const row = pending ? rowEls[standingId] : undefined;
		return (
			row &&
			answerDraft(
				row,
				() => true,
				() => remove(ids.length)
			)
		);
	});
	/** Remove element `k`. Focus lands on what took its place: the row below, the one above
	 *  once the last has gone, and the add affordance once none is left. Clicking the remove
	 *  needs this as much as the key does: the button under the pointer is part of what it
	 *  destroys. `fromRemove`, a remove was pressed, lands on that row's remove, or on a table's
	 *  row itself, so the pointer, the focus and the next press name one row. `above` is Backspace on an empty
	 *  element, which goes back up the list as joining two lines does, in a table keeping its
	 *  `column`. A removal the user asked for by name, the remove's press, the menu's or its key, is
	 *  offered back on the editor's toast (`undo.svelte.ts`); Backspace on an empty element
	 *  takes nothing worth offering. `land` off leaves the focus where it is. The standing row
	 *  after the last element is none: removing it dismisses it and writes nothing. */
	function remove(
		k: number,
		{
			column,
			fromRemove = false,
			above = false,
			offer = false,
			land = true
		}: {
			column?: string;
			fromRemove?: boolean;
			above?: boolean;
			offer?: boolean;
			land?: boolean;
		} = {}
	): void {
		if (k >= ids.length) {
			adding = false;
			void focusAfterFlush(above ? ids.at(-1) : undefined, column);
			return;
		}
		// Safari focuses no button it clicks, and an undo puts the caret where the focus was.
		if (fromRemove) focusRemove(ids[k]);
		const [was, drewn] = [arr, ids.slice()];
		const dropped = ids[k];
		const name = removedName(k);
		const next = ids.filter((_, i) => i !== k);
		ids = next;
		drop(dropped);
		const values = arr.filter((_, i) => i !== k);
		onCommit(values);
		reshaped(was, drewn);
		if (offer) removed(t.strings.undoRemoved(name));
		if (!land) return;
		const to = next[above ? Math.max(k - 1, 0) : Math.min(k, next.length - 1)];
		void (async () => {
			await focusAfterFlush(to, column, fromRemove);
			if (span.alive) landed(document.activeElement);
		})();
	}
	/** The remove key of a row whose remove is out of the tab order: a record's, on its
	 *  summary, and a table row's, in whichever cell the focus is, caught on the way down since
	 *  a cell's text claims the key at its start to do nothing with it. */
	function onRemoveKey(e: KeyboardEvent, k: number, column?: string): void {
		if (e.key !== 'Backspace' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
		if (e.repeat || e.defaultPrevented || e.isComposing) return;
		if (onStanding || (table && !caretAtStart(e.target as HTMLElement))) return;
		e.preventDefault();
		e.stopPropagation();
		remove(k, { column, offer: true });
	}
	/** Whether ⌘/Ctrl+Backspace has no text to take in the control at `target`, where the
	 *  same chord deletes a word or a line: nothing stands before the caret, or the control
	 *  holds none. */
	function caretAtStart(target: HTMLElement): boolean {
		if (target instanceof HTMLInputElement && target.type === 'text')
			return !target.value || (target.selectionStart === 0 && target.selectionEnd === 0);
		const leaf = target.closest<HTMLElement>('.ProseMirror');
		const sel = leaf?.ownerDocument.getSelection();
		if (!leaf?.textContent || !sel?.rangeCount) return true;
		if (!sel.isCollapsed) return false;
		const before = sel.getRangeAt(0).cloneRange();
		before.setStart(leaf, 0);
		return !before.toString() && !before.cloneContents().querySelector('[contenteditable]');
	}
	/**
	 * Move element `k` to slot `to`: one splice of the ids and of the values together, so
	 * the element keeps its id and everything mounted under it. A no-op outside the list.
	 * The control that held the focus rides with the row, so it is focused again once the
	 * flush has moved it: a node moved in the DOM is a node the browser blurred.
	 */
	function move(k: number, to: number, trip = true): void {
		if (to === k || to < 0 || to >= ids.length) return;
		const [was, drewn] = [arr, ids.slice()];
		const pressed = document.activeElement;
		if (trip) arm.arm();
		const nextIds = ids.slice();
		const [id] = nextIds.splice(k, 1);
		nextIds.splice(to, 0, id);
		ids = nextIds;
		const next = arr.slice();
		const [v] = next.splice(k, 1);
		next.splice(to, 0, v);
		onCommit(next);
		reshaped(was, drewn);
		void (async () => {
			if (!(await span.resumes(tick()))) return;
			if (pressed instanceof HTMLElement && pressed.isConnected && rowEls[id]?.contains(pressed)) {
				// A focus that never left reports nothing, and the row it names has moved.
				if (pressed.matches('.qm-remove') || pressed === rowEls[id]) pressed.blur();
				pressed.focus();
			}
		})();
	}
	/** Take the caret: the first element, or the add affordance when the list is empty;
	 * which is then the only thing there is to land on, and the next thing the user
	 * wants anyway. Reached by a label click and by the editor's landing verbs, which
	 * ask one function so they cannot disagree (`Field`, `leaves.ts`). */
	export function focus(): void {
		if (ids.length === 0) return focusEmpty();
		if (table) return void cellEls[ids[0]]?.focus();
		if (control === 'object') return focusObjectRow(ids[0]);
		focusRow(ids[0]);
	}
	/** An object row's landing: inside the subform when that row is the open one, on
	 *  the row's own summary otherwise — a collapsed row's control is its summary. */
	function focusObjectRow(id: string): void {
		const sub = objEls[id];
		if (open.has(id) && sub) return sub.focus();
		rowEls[id]?.querySelector<HTMLElement>('.qm-element-summary')?.focus();
	}
	/** The box an arrival wash blooms in (`leaves.ts`, `core/bloom.ts`): the elements,
	 * not the header above them. This component owns the field's label, so the wrapper
	 * `Field` blooms every other control inside would wash the label here too. Empty,
	 * the box is `display: none` and the landing is answered by the focus the add
	 * affordance takes. */
	export function washBox(): HTMLElement | undefined {
		return rowsEl;
	}
	/**
	 * Land at `steps`: element `steps[0]`, and the rest of the walk inside its subform,
	 * at UTF-16 offset `pos` where the leaf the walk ends in can take one ({@link
	 * FieldControl.focusPath}). The index resolves to the element's session id here, at
	 * the call, never carried as one — an index is stale the moment anything above it
	 * splices. Past the live list it falls back to {@link focus}: the field is right and
	 * the row is gone, which is a landing off a compile the document has moved past.
	 *
	 * A collapsed row holds no control for a caret to land in, so opening it is part of
	 * the landing rather than something the user does first, and the subform it opens
	 * exists one flush later: that arm answers after the flush, with the rest of the
	 * walk handed to the subform then. An absent `pos` is the placement rung, exactly as
	 * on `Landing`; a row that takes no offset gets the bare focus.
	 *
	 * The row's box comes back with the landing, or the innermost row a deeper walk
	 * opened: the arrival wash is the address's own granularity. A fallback to the field
	 * answers `undefined`, which is the field's box again (`leaves.ts`).
	 */
	export function focusPath(steps: readonly PathStep[], pos?: number): LandingBox {
		const [k, ...rest] = steps;
		const id = typeof k === 'number' ? ids[k] : undefined;
		if (id === undefined) {
			focus();
			return undefined;
		}
		if (table) {
			const cells = cellEls[id];
			if (rest.length && cells) void cells.focusPath(rest, pos);
			else cells?.focus();
			return rowEls[id];
		}
		if (control === 'object') {
			open.add(id);
			return (async () => {
				if (!(await span.resumes(tick()))) return undefined;
				const sub = objEls[id];
				if (rest.length && sub) return (await sub.focusPath(rest, pos)) ?? rowEls[id];
				focusObjectRow(id);
				return rowEls[id];
			})();
		}
		const el = els[id];
		if (pos != null && el?.setCaret) el.setCaret(pos);
		else focusRow(id);
		return rowEls[id];
	}
	/** Open the row `steps[0]` names where the walk goes on inside it, and the rows under it
	 *  the rest names ({@link FieldControl.openPath}). A row's own address is drawn on its
	 *  head, so it opens nothing. */
	export async function openPath(steps: readonly PathStep[]): Promise<void> {
		const [k, ...rest] = steps;
		const id = typeof k === 'number' ? ids[k] : undefined;
		if (id === undefined || !rest.length) return;
		if (table) return cellEls[id]?.openPath(rest);
		if (control !== 'object') return;
		open.add(id);
		if (!(await span.resumes(tick()))) return;
		await objEls[id]?.openPath(rest);
	}
	/** Focus row `id`'s remove, or a table's row, whose menu removes it: neither raises a
	 *  phone's keyboard. Without the focus scroll, which would take a wide table back to its
	 *  start. */
	function focusRemove(id: string): void {
		const row = rowEls[id];
		(table ? row : row?.querySelector<HTMLElement>('.qm-remove'))?.focus({ preventScroll: true });
	}
	/** Focus element `id` after the flush, never in the same tick: a mutation commits
	 * the array by value, so the parent re-derives and the row does not exist until
	 * then. `undefined` is the empty list: the add affordance. `column` is a table
	 * cell to land in rather than the row's first, and `fromRemove` the row's remove.
	 *
	 * The commit that schedules this can also remove the card holding the field, which
	 * unmounts this component inside the window (core/teardown.ts). */
	async function focusAfterFlush(
		id: string | undefined,
		column?: string,
		fromRemove = false
	): Promise<void> {
		if (!(await span.resumes(tick()))) return;
		if (id === undefined) return focusEmpty(fromRemove);
		// A pressed remove lands on a neighbour's rather than in its text, which would raise a
		// phone's keyboard.
		if (fromRemove) return focusRemove(id);
		if (table) {
			const cells = cellEls[id];
			if (column && cells) void cells.focusPath([column]);
			else cells?.focus();
			return;
		}
		if (control === 'object') return focusObjectRow(id);
		focusRow(id);
	}
	/** Whether a cell's committed value is at its blank: unset, the empty string, or a
	 *  `Content` with no characters. A boolean or a number is never blank. */
	function cellBlank(v: unknown): boolean {
		if (v === undefined || v === '') return true;
		return typeof v === 'object' && v !== null && 'text' in v && (v as Content).text === '';
	}
	/** Whether a table's row holds no answer: every cell is at its blank, and none of those a
	 *  blank written over a default, which is one. */
	function rowBlank(row: Record<string, unknown> | undefined): boolean {
		return Object.entries(row ?? {}).every(
			([key, v]) => v === undefined || (cellBlank(v) && items?.properties?.[key]?.default == null)
		);
	}
	/** Whether element `k` reads empty to the user. A text element's input is the truth,
	 * being the control the keystroke lands in. A prose element commits every edit, so
	 * the committed `Content` is; an authored string, the transport-door rest, is empty
	 * when it has no characters. A table's row is empty when the cell under the caret is
	 * and so is every cell beside it, read off the row: a cell showing only its schema
	 * default holds nothing written, as in a row just added. The caret's cell is read off
	 * its control, which a default the cell holds unwritten leaves full while the
	 * committed row has no key. */
	function elementEmpty(k: number, target: EventTarget | null, column?: string): boolean {
		if (control === 'prose') {
			const el = arr[k];
			if (typeof el === 'string') return el.length === 0;
			return !(el as Content | undefined)?.text;
		}
		if (table) {
			const row = (arr[k] ?? {}) as Record<string, unknown>;
			const under =
				target instanceof HTMLInputElement
					? !target.value
					: !target || !(target as HTMLElement).textContent;
			const beside = Object.entries(row).every(([c, v]) => c === column || cellBlank(v));
			return under && beside;
		}
		return target instanceof HTMLInputElement && !target.value;
	}
	/**
	 * The element keyboard contract. Both keys ride the element control's own keydown
	 * (the input's, or the PM view's through `handleDOMEvents`) since neither
	 * surface is a place a keymap of this component's could sit. A collapsed `object`
	 * element wires neither: its row is a summary button, whose Enter is the
	 * disclosure's. A table's cell wires both through the subform ({@link ObjectField}
	 * `onCellKey`).
	 *
	 * Riding the control is what decides which cells answer: a text cell and a prose
	 * cell leave both keys free, where a select opens its list on Enter, a switch
	 * toggles on it and a date segment edits on Backspace. So a table's row keys answer
	 * from its text and prose columns, and Enter from its numbers too (`onCellEnter`).
	 */
	function onElementKey(e: KeyboardEvent, k: number, column?: string): void {
		if (e.isComposing) return;
		if (onStanding) {
			// No element to insert after or remove: a line is typed first.
			if (e.key === 'Enter' || e.key === 'Backspace') e.preventDefault();
			return;
		}
		if (e.key === 'Enter') {
			if (e.ctrlKey || e.metaKey) return;
			if (multiline && (!e.altKey || e.defaultPrevented)) return;
			e.preventDefault();
			if (column) return cellEntered(k, column);
			// Nothing follows a line that holds nothing: a second blank one prints as another gap.
			if (k === ids.length || elementEmpty(k, e.target)) return;
			insertAfter(k);
		} else if (e.key === 'Backspace' && !e.repeat && elementEmpty(k, e.target, column)) {
			// Destructive with nothing to undo it, so it takes a deliberate press:
			// `repeat` is a held key running on past the character it just cleared, and
			// the emptiness test reads the state before this keystroke applies; so the
			// press that empties an element never also removes it.
			e.preventDefault();
			remove(k, { column, above: true });
		}
	}
	/** The reorder's key, on the row so it answers from the summary, from any cell the
	 *  row holds and from its remove: Alt+↑/↓, the table island's own binding. The nearest
	 *  row answers, so a key in a nested list's row moves that row and never the record
	 *  around it. A control that takes the chord keeps it: a listbox opens on it and a
	 *  date segment steps, and their rows move from the remove. The standing row is no
	 *  element and moves nowhere, though a table's plain ↑/↓ walks through it. A held drag owns the row until its release. */
	function onRowKey(e: KeyboardEvent, k: number): void {
		if (onStanding) return;
		if (e.shiftKey || e.ctrlKey || e.metaKey || e.isComposing || drag.held()) return;
		if (!e.altKey && !table) return;
		// A cell that took the key — a select opening, a date segment stepping, a prose
		// leaf joining — owns it.
		if (e.defaultPrevented) return;
		if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
		const nearest = e.target instanceof Element ? e.target.closest('.qm-array-row') : null;
		if (nearest !== e.currentTarget) return;
		const dir = e.key === 'ArrowUp' ? -1 : 1;
		if (k + dir < 0 || k + dir >= rowIds.length) return;
		if (e.altKey) {
			if (Math.max(k, k + dir) >= ids.length) return;
			e.preventDefault();
			move(k, k + dir);
			return;
		}
		const column = cellOf(e.target);
		if (!column || !caretAtEdge(e.target as HTMLElement, dir)) return;
		e.preventDefault();
		void cellEls[rowIds[k + dir]]?.focusPath([column]);
	}
	/** The column a table row's event came from: the property its cell draws. */
	const cellOf = (target: EventTarget | null): string | undefined =>
		target instanceof Element
			? (target.closest<HTMLElement>('[data-qm-prop]')?.dataset.qmProp ?? undefined)
			: undefined;
	/** Whether a plain ↑/↓ in a table cell has nowhere left to go inside it, so it walks the
	 *  column: always in a one-line input or on a button, and in a prose cell once the caret
	 *  stands on its first or its last drawn line, a selection being the leaf's to move. */
	function caretAtEdge(target: HTMLElement, dir: number): boolean {
		const leaf = target.closest<HTMLElement>('[contenteditable]');
		if (!leaf) return true;
		const sel = leaf.ownerDocument.getSelection();
		if (!sel?.rangeCount) return true;
		if (!sel.isCollapsed) return false;
		// A caret at a soft wrap answers with a rect on each of the two lines it stands between.
		const rects = sel.getRangeAt(0).getClientRects?.() ?? [];
		const caret = rects[dir < 0 ? 0 : rects.length - 1];
		if (!caret) return true;
		const box = leaf.getBoundingClientRect();
		return dir < 0 ? caret.top - box.top < caret.height : box.bottom - caret.bottom < caret.height;
	}
	/** A paste of spreadsheet cells into a table cell lands as cells: across the columns
	 *  from the one it was pasted in and down the rows from this one, a row past the last
	 *  added up to the cap, one commit and one step of the list's. Caught on the way down,
	 *  before the cell's own paste reads it as one line. */
	function onRowPaste(e: ClipboardEvent, k: number): void {
		const data = e.clipboardData;
		const column = cellOf(e.target);
		const from = columns.findIndex(([key]) => key === column);
		const grid = data && pastedGrid(data.getData('text/plain'), data.getData('text/html'));
		if (!grid || !column || from < 0) return;
		e.preventDefault();
		e.stopPropagation();
		const [was, drewn] = [arr, ids.slice()];
		if (k === ids.length) claimStanding();
		const next = arr.slice();
		const room = max == null ? grid.length : Math.min(grid.length, max - k);
		for (let r = 0; r < room; r++) {
			const row = { ...((next[k + r] ?? {}) as Record<string, unknown>) };
			grid[r].forEach((raw, c) => {
				const col = columns[from + c];
				if (!col) return;
				const cell = pastedCell(col[1], raw);
				if (!cell) return;
				if (cell.value === undefined) delete row[col[0]];
				else row[col[0]] = cell.value;
			});
			next[k + r] = row;
		}
		if (next.length > ids.length) ids = [...ids, ...seq.take(next.length - ids.length)];
		onCommit(next);
		reshaped(was, drewn);
		void focusAfterFlush(ids[k], column);
	}

	/** Give a press on row `k`'s handle, one that dragged nothing, to what it stands over. */
	function pressUnder(e: MouseEvent, k: number): void {
		const row = rowEls[ids[k]];
		if (drag.travelled() || !row) return;
		const grip = e.currentTarget as HTMLElement;
		const under = document
			.elementsFromPoint(e.clientX, e.clientY)
			.find((n) => n !== row && row.contains(n) && !grip.contains(n));
		const button = under?.closest('button');
		if (button) {
			// A picker opens on a finger's `pointerup` and takes a click for the focus alone.
			if (button.matches('.qm-select'))
				button.dispatchEvent(
					new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })
				);
			else button.click();
		} else if (under) void focusPath([k, ...stepsTo(under, row)], 0);
	}
	const drag = rowDrag({
		count: () => ids.length,
		box: (i) => rowEls[ids[i]]?.getBoundingClientRect(),
		carry(k, by) {
			const row = rowEls[ids[k]];
			for (const el of [row, table ? handleEl : undefined])
				if (el) el.style.translate = by ? `0 ${by}px` : '';
		},
		move: (k, to, touch) => {
			const id = ids[k];
			// A finger has carried the row there, so it makes no trip of its own; and a focus
			// would raise the keyboard over the list just put in order.
			move(k, to, !touch);
			if (touch) return;
			// The row takes the focus, its summary or else its first control, so the keys
			// that move it or take the move back act on the row the pointer just moved.
			void (async () => {
				if (!(await span.resumes(tick()))) return;
				const row = rowEls[id];
				if (!row || row.contains(document.activeElement)) return;
				const summary = row.querySelector<HTMLElement>('.qm-element-summary');
				if (summary) summary.focus({ preventScroll: true });
				else if (table) cellEls[id]?.focus();
				else focusRow(id);
			})();
		}
	});
	onDestroy(drag.release);

	// ── A table's one handle ────────────────────────────────────────────────────
	/** The row the pointer is on, the one the focus is in, and the one whose menu is up. */
	let hovered = $state<string | undefined>();
	let focused = $state<string | undefined>();
	let menuRow = $state<string | undefined>();
	let menu: LineMenu | undefined;
	let tileEl: HTMLElement | undefined = $state();
	let handleEl: HTMLElement | undefined = $state();
	let handleTop = $state(0);
	/** The row the handle stands beside: a drag's and a menu's over the pointer's, and that
	 *  over the focus's. */
	const handled = $derived.by(() => {
		if (!table || onStanding) return -1;
		const dragged = rowIds.findIndex((_, k) => drag.lifted(k));
		if (dragged >= 0) return dragged;
		return rowIds.indexOf(menuRow ?? hovered ?? focused ?? '');
	});
	const rowOf = (e: Event): string | undefined => {
		const row = e.target instanceof Element ? e.target.closest('.qm-array-row') : null;
		return rowIds.find((id) => rowEls[id] === row);
	};
	function onTableOver(e: PointerEvent): void {
		// A finger's tap leaves no pointer behind; the row it lands in takes the focus.
		if (e.pointerType !== 'touch') hovered = rowOf(e) ?? hovered;
	}
	function onTableFocus(e: FocusEvent): void {
		const id = rowOf(e);
		// A row a press left the focus on brings nothing up (INVARIANTS §"A row is lit for what
		// is true of it now").
		const quiet =
			!!id &&
			e.target === rowEls[id] &&
			byPointer(tileEl?.closest<HTMLElement>('[data-qm-root]') ?? undefined);
		focused = quiet ? undefined : id;
	}
	/** A switch or a picker takes no focus from a tap in Safari, so the tap names its row, until
	 *  one lands outside the table. */
	function onTableClick(e: MouseEvent): void {
		focused = rowOf(e) ?? focused;
	}
	$effect(() => {
		if (focused === undefined) return;
		const leave = (e: PointerEvent) => {
			if (e.target instanceof Node && tileEl?.contains(e.target)) return;
			if (!menu && !tileEl?.contains(document.activeElement)) focused = undefined;
		};
		document.addEventListener('pointerdown', leave, true);
		return () => document.removeEventListener('pointerdown', leave, true);
	});
	$effect(() => {
		const row = handled < 0 ? undefined : rowEls[rowIds[handled]];
		if (!row || !tileEl) return;
		const tile = tileEl;
		const place = () =>
			(handleTop = row.getBoundingClientRect().top - tile.getBoundingClientRect().top);
		// The carry is the row's own and the handle's, so the place is read without it.
		if (!row.style.translate) place();
		const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
		observer?.observe(tile);
		return () => observer?.disconnect();
	});
	/** Open row `k`'s menu, or shut it. The row waiting to be typed in has only its removal. */
	function pressHandle(k: number): void {
		if (drag.travelled()) return;
		if (menu) return menu.close();
		const id = rowIds[k];
		const row = rowEls[id];
		if (!handleEl || !row) return;
		menuRow = id;
		menu = openLineMenu({
			trigger: handleEl,
			label: rowName(k) ?? '',
			beside: () => {
				const { left, right } = (rowsEl ?? row).getBoundingClientRect();
				const { top, bottom } = row.getBoundingClientRect();
				return { left, right, top, bottom };
			},
			items: [
				...(k < ids.length && !atCap
					? [
							{ label: t.strings.tableAddAbove, run: () => insertAfter(k - 1) },
							{ label: t.strings.tableAddBelow, run: () => insertAfter(k) }
						]
					: []),
				{
					label: t.strings.tableDeleteLine,
					run: () => remove(k, { fromRemove: k < ids.length, offer: true })
				}
			],
			closed: () => {
				menu = undefined;
				menuRow = undefined;
			}
		});
	}
	onDestroy(() => menu?.close());

	/** Whether cells stand past the table scroller's end edge and past its start edge: what the
	 *  fade at each draws on. */
	let tableOverflow = $state(false);
	let tableScrolled = $state(false);
	/** Whether the columns are wider than the box, less the track their arrow stands in. */
	let tableWide = $state(false);
	let scrollerEl: HTMLElement | undefined = $state();
	/** Scroll the table on by what it shows of its cells, or from its far end back to its start.
	 *  The button takes no focus: the browser would scroll to its unpinned place at the row's end
	 *  ahead of the press, and Tab brings each cell into view by itself. */
	function scrollTable(e: MouseEvent): void {
		if (!scrollerEl) return;
		const slab = (e.currentTarget as HTMLElement).offsetWidth;
		const on = tableOverflow ? scrollerEl.clientWidth - 2 * slab : -scrollerEl.scrollWidth;
		const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		scrollerEl.scrollBy({
			left: getComputedStyle(scrollerEl).direction === 'rtl' ? -on : on,
			behavior: reduce ? 'auto' : 'smooth'
		});
	}
	/** The head row spans every track, so its box is the content width a new row or a
	 *  longer cell changes. */
	function trackOverflow(el: HTMLElement): () => void {
		const measure = () => {
			const end = el.querySelector<HTMLElement>('.qm-array-table-head-end')?.offsetWidth ?? 0;
			tableWide = el.scrollWidth - end - el.clientWidth > 1;
			tableOverflow = el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft) > 1;
			tableScrolled = Math.abs(el.scrollLeft) > 1;
		};
		measure();
		el.addEventListener('scroll', measure, { passive: true });
		const observer =
			typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
		observer?.observe(el);
		if (el.firstElementChild) observer?.observe(el.firstElementChild);
		return () => {
			el.removeEventListener('scroll', measure);
			observer?.disconnect();
		};
	}
</script>

<div
	class={['qm-array', { empty: ids.length === 0 }]}
	role="group"
	aria-labelledby={label != null ? labelId : undefined}
	aria-describedby={description ? descriptionId : undefined}
>
	<div class="qm-array-header">
		{#if label != null}
			<FieldLabel {label} id={labelId} {descriptionId} onActivate={focus} {description} />
		{:else}
			<span></span>
		{/if}
	</div>
	<!-- One box: the rows, the add standing below it. An empty list's one line to
	     type in is a field like any other and draws its own, a table's standing under its header
	     in the box the rows will take, and where there is none to type in
	     the add stands on the page, a box being where a value goes. -->
	<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
	<div
		class={['qm-array-tile', { 'qm-tile': !rowless && (table || !onStanding) }]}
		bind:this={tileEl}
		onpointerover={table ? onTableOver : undefined}
		onpointerleave={table ? () => (hovered = undefined) : undefined}
		onfocusin={table ? onTableFocus : undefined}
		onclick={table ? onTableClick : undefined}
		onfocusout={table ? () => (focused = undefined) : undefined}
	>
		<!-- Three lists, one per row shape, because `animate:` is granted only to a keyed
	     each block's one child: a branch inside the block would stand between them. -->
		{#if table}
			<div
				class={['qm-array-rows qm-array-table qm-wash', { empty: rowless }]}
				data-default={defaulted ? '' : undefined}
				bind:this={rowsEl}
			>
				<div
					class="qm-array-table-scroller"
					data-overflow={tableOverflow ? '' : undefined}
					data-scrolled={tableScrolled ? '' : undefined}
					style:--table-cols={columns.length}
					style:--table-tracks={tracks}
					style:--table-end={tableWide ? 'var(--_qm-tap-min)' : '0px'}
					bind:this={scrollerEl}
					{@attach trackOverflow}
				>
					<!-- The header names the columns, so a cell carries no label of its own: its
				     accessible name is the row's and the column's composed (`ObjectField`). The
				     guidance affordance rides the header, being the column's rather than any
				     one cell's. -->
					<div class="qm-array-table-head">
						<span class="qm-array-table-head-start"></span>
						{#each columns as [key, sub] (key)}
							<div
								class={[
									'qm-array-table-col',
									{
										mark: controlKind(sub) === 'boolean',
										figure: controlKind(sub) === 'number',
										prose: controlKind(sub) === 'prose'
									}
								]}
							>
								<FieldLabel
									label={fieldTitle(key, sub)}
									descriptionId={idBase != null
										? propertyDomIds(idBase, key).description
										: undefined}
									description={sub.description}
								/>
							</div>
						{/each}
						{#if tableWide}
							<span class="qm-array-table-head-end">
								<button
									type="button"
									class={[
										'qm-icon-btn qm-focus-ring qm-tap-floor qm-table-more',
										{ back: !tableOverflow }
									]}
									aria-label={tableOverflow ? t.strings.tableMore : t.strings.tableBack}
									tabindex="-1"
									onmousedown={(e) => e.preventDefault()}
									onclick={scrollTable}><Icon name="arrow-right" size={CHEVRON} /></button
								>
							</span>
						{/if}
					</div>
					{#each rowIds as id, k (id)}
						{#each insertedAt(k) as { item, after }, n (`${item.id}:${n}`)}{@render addedRow(
								item,
								after,
								k
							)}{/each}
						<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_tabindex -->
						<div
							class={[
								'qm-array-row qm-array-table-row qm-wash',
								{
									standing: id === standingId,
									held: id === menuRow,
									lifted: drag.lifted(k),
									carried: drag.carried(k)
								}
							]}
							data-drop={drag.dropSide(k)}
							tabindex="-1"
							aria-keyshortcuts={onStanding ? undefined : ROW_KEYS}
							data-qm-index={k}
							bind:this={rowEls[id]}
							onkeydowncapture={(e) => onRemoveKey(e, k, cellOf(e.target))}
							onkeydown={(e) => onRowKey(e, k)}
							onpastecapture={(e) => onRowPaste(e, k)}
							{...removedRow(k)}
						>
							<span class="qm-array-table-row-start"></span>
							<ObjectField
								bare
								bind:this={cellEls[id]}
								{idBase}
								value={(arr[k] ?? {}) as Record<string, unknown>}
								properties={items?.properties}
								label={rowName(k)}
								contentAt={(path) => readAt([k, ...path])}
								onCommit={(obj) => {
									// An entry not yet written settles as its removed row leaves the page.
									if (rowIds.includes(id)) commitElement(k, obj);
								}}
								onCellKey={(e, column) => onElementKey(e, k, column)}
								onCellEnter={(column) => cellEntered(k, column)}
								diagnostics={routed.below.get(k)}
								review={innerReview(k)}
							/>
							{#if tableWide}<span class="qm-array-table-row-end"></span>{/if}
						</div>
					{/each}
					{#each added as { item }, n (item.id)}{@render addedRow(
							item,
							item.after,
							arr.length + n
						)}{/each}
				</div>
			</div>
			{#if handled >= 0}
				<!-- Out of the tab order: the row's keys move it and remove it from any cell. -->
				<button
					type="button"
					class={['qm-table-handle', { lifted: drag.lifted(handled), open: menuRow !== undefined }]}
					tabindex="-1"
					aria-haspopup="true"
					aria-label={rowAction(t.strings.arrayRowMenu, handled)}
					data-qm-tip={ids.length > 1 && handled < ids.length ? t.strings.arrayMove : undefined}
					data-qm-tip-keys={ids.length > 1 && handled < ids.length ? keycap('Alt-↑/↓') : undefined}
					style:inset-block-start={`${handleTop}px`}
					bind:this={handleEl}
					onmousedown={(e) => e.preventDefault()}
					onpointerdown={(e) => {
						if (ids.length > 1 && handled < ids.length) drag.down(e, handled);
					}}
					onpointermove={(e) => {
						drag.move(e);
						if (drag.lifted(handled)) menu?.close();
					}}
					onpointerup={drag.up}
					onpointercancel={drag.up}
					onlostpointercapture={drag.up}
					onclick={() => pressHandle(handled)}><Icon name="grip-vertical" /></button
				>
			{/if}
		{:else if control === 'object'}
			<div
				class={['qm-array-rows qm-wash', { empty: rowless }]}
				data-default={defaulted ? '' : undefined}
				style:--chevron={`${CHEVRON}px`}
				bind:this={rowsEl}
			>
				<!-- A row animates its moves, so it is its keyed block's only child, and a member a review
			     puts in front of it is drawn after the rows and set in place by its flex order. -->
				{#each ids as id, k (id)}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<!-- The handler catches a key from the controls inside the row and adds no
				     interaction of the row's own: the row is no tab stop. -->
					<div
						class={[
							'qm-array-row qm-element qm-wash',
							{ open: open.has(id), lifted: drag.lifted(k), carried: drag.carried(k) }
						]}
						style:order={2 * k + 1}
						data-drop={drag.dropSide(k)}
						data-qm-index={k}
						bind:this={rowEls[id]}
						animate:reorder={arm.armed}
						onkeydown={(e) => onRowKey(e, k)}
						{...removedRow(k)}
					>
						<!-- The head is the row in collapsed form, and it is a box: the element IS
					     a value, the way the enum trigger is, and the slab's grammar (the box's
					     end-side corners) needs corners to take. So a list of records measures
					     like a list of inputs whatever the element type. -->
						<div class="qm-element-head">
							{@render handle(k)}
							<button
								type="button"
								class="qm-control-box qm-focus-ring qm-element-summary"
								aria-expanded={open.has(id)}
								aria-label={elementName(k)}
								aria-keyshortcuts={ROW_KEYS}
								onclick={() => toggleRow(id)}
								onkeydown={(e) => onRemoveKey(e, k)}
							>
								<!-- Leading, and it rotates: trailing is the figure for pushing a new
							     screen, where this unfolds in place. Same glyph, same rotation and
							     same rung as a panel header's, so the surface has one disclosure. -->
								<Icon name="chevron-right" class="qm-disclosure" size={CHEVRON} />
								{#if preview(k)}
									<span class="qm-element-preview">{preview(k)}</span>
								{:else}
									<span class="qm-element-title">{t.strings.elementItem(k + 1)}</span>
								{/if}
								{#if removal(k)}
									<span class="qm-review-tag">{t.strings.reviewRemoveCard}</span>
								{/if}
							</button>
							<div class="qm-row-actions">
								{@render removeButton(k)}
							</div>
						</div>
						{#if open.has(id)}
							<ObjectField
								bind:this={objEls[id]}
								value={(arr[k] ?? {}) as Record<string, unknown>}
								properties={items?.properties}
								label={rowName(k)}
								idBase={idBase != null ? `${idBase}-e-${id}` : undefined}
								contentAt={(path) => readAt([k, ...path])}
								onCommit={(obj) => commitElement(k, obj)}
								diagnostics={routed.below.get(k)}
								review={innerReview(k)}
							/>
							<ReviewRows entries={ownReview(k).filter((e) => e.item !== removal(k))} member />
						{:else}
							<!-- A collapsed row draws no cell, so what its cells would have said is said
						     under the head, where the row can be seen, each after its cell's label. -->
							{@const hidden = routed.below.get(k)}
							<DiagnosticList
								diagnostics={hidden?.map((d) => d.diagnostic)}
								cellOf={(i) => cellTitle(hidden?.[i]?.steps[0])}
							/>
							<ReviewRows entries={rowKept(k)} member />
						{/if}
					</div>
				{/each}
				{#each ids as _, k (k)}{#each insertedAt(k) as { item, after }, n (`${item.id}:${n}`)}{@render addedRow(
							item,
							after,
							k,
							2 * k
						)}{/each}{/each}
				{#each added as { item }, n (item.id)}{@render addedRow(
						item,
						item.after,
						arr.length + n,
						2 * arr.length + 1
					)}{/each}
			</div>
		{:else}
			<div
				class={['qm-array-rows qm-wash', { empty: rowless, joined }]}
				data-default={defaulted ? '' : undefined}
				bind:this={rowsEl}
			>
				{#each rowIds as id, k (id)}
					{#each insertedAt(k) as { item, after }, n (`${item.id}:${n}`)}{@render addedRow(
							item,
							after,
							k
						)}{/each}
					<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_tabindex -->
					<div
						class={[
							'qm-array-row qm-wash',
							{ standing: id === standingId, lifted: drag.lifted(k), carried: drag.carried(k) }
						]}
						data-drop={drag.dropSide(k)}
						tabindex={onStanding ? -1 : undefined}
						data-qm-index={k}
						{...removedRow(k)}
						bind:this={rowEls[id]}
						onkeydown={(e) => onRowKey(e, k)}
					>
						{#if id !== standingId}{@render handle(k)}{/if}
						{#if control === 'prose'}
							<ProseValue
								bind:this={els[id]}
								content={() => readAt([k])}
								value={arr[k]}
								proposed={rowText(k)}
								plaintext={leafFlags(items).plaintext}
								block={multiline}
								paragraphs={leafFlags(items).paragraphs}
								cap={textCap(items)}
								label={rowName(k)}
								placeholder={id === standingId ? standingWords : undefined}
								onChange={(rt) => commitElement(k, rt)}
								lines={multiline
									? undefined
									: {
											room: () => (max == null ? Infinity : max - Math.max(arr.length, k + 1)),
											onLines: (rt, below, caret) => spill(k, rt, below, caret),
											onJoin: (dir) => join(dir < 0 ? k - 1 : k)
										}}
								onKey={(e) => onElementKey(e, k)}
							/>
						{:else if control === 'number'}
							<NumberField
								value={rowShown(k) as number | undefined}
								proposed={rowNumber(k)}
								integer={items != null && baseType(items) === 'integer'}
								placeholder={id === standingId ? standingWords : undefined}
								label={rowName(k)}
								onCommit={(v) => commitElement(k, v)}
								onEnter={(blank) => !blank && numberEntered(k)}
							/>
						{:else if control === 'enum'}
							<!-- The blank is an element's empty answer, drawn as an unanswered one. -->
							<EnumField
								value={(rowShown(k) as string | undefined) || undefined}
								values={items?.values ?? []}
								blankTitle={items?.ui?.blank_title}
								blank={blank && id === standingId}
								label={rowName(k)}
								onCommit={(v) => commitRow(k, v)}
								proposing={!!rowOwn(k)}
							/>
						{:else if control === 'boolean'}
							<BooleanField
								value={renderedBoolean(rowShown(k))}
								label={rowName(k)}
								onCommit={(v) => commitRow(k, v)}
							/>
						{:else if control === 'date'}
							<DateField
								bind:this={els[id]}
								value={(rowShown(k) as string | undefined) || undefined}
								datetime={items != null && baseType(items) === 'datetime'}
								label={rowName(k)}
								onCommit={(v) => commitRow(k, v)}
							/>
						{:else if control === 'image'}
							<ImageField value={rowShown(k)} onCommit={(v) => commitRow(k, v)} />
						{:else}
							<TextField
								bind:this={els[id]}
								value={String(rowShown(k) ?? '')}
								placeholder={id === standingId ? standingWords : undefined}
								label={rowName(k)}
								onCommit={(v) => commitElement(k, v)}
								onKey={(e) => onElementKey(e, k)}
							/>
						{/if}
						{#if id !== standingId || pending}
							<div class="qm-row-actions">
								{@render removeButton(k, scalar)}
							</div>
						{/if}
						<DiagnosticList diagnostics={routed.below.get(k)?.map((d) => d.diagnostic)} />
						<ReviewRows entries={rowMarks(k)} member />
					</div>
				{/each}
				{#each added as { item }, n (item.id)}{@render addedRow(
						item,
						item.after,
						arr.length + n
					)}{/each}
			</div>
		{/if}
	</div>
	{#if !onStanding}
		<!-- The cap is drawn, not parked in a `title`: a disabled chip takes no focus and
		     announces nothing, and disabled is a promise that there is a state in which
		     you could, so the count says which state. -->
		<div class="qm-add-below">
			<button
				type="button"
				class="qm-add-el qm-chip qm-focus-ring qm-tap-floor"
				bind:this={addEl}
				aria-label={t.strings.arrayAddTo(label ?? '')}
				aria-describedby={counted ? countId : undefined}
				disabled={atCap}
				onclick={add}>+ {t.strings.arrayAdd}</button
			>
			{#if max != null && counted}
				<span class="qm-array-count" id={countId}>{t.strings.arrayCount(arr.length, max)}</span>
			{/if}
		</div>
	{/if}
	<DiagnosticList diagnostics={foot} />
	<ReviewRows entries={reviewFoot} member />
</div>

<!-- A member the review would add, drawn where it would stand as the row's own control holding
     the value, tinted and inert: a table's as a row of its cells under the same headers. A record
     list's is its summary, which opens as any row's does onto the record it would add, read and
     not written: what Accept takes is all there to read first. The row, not the control, hears
     the pointer and carries the item, so a press on it names the item and the answer card
     stands on it. -->
{#snippet addedRow(item: FieldProposal, after: unknown, k: number, order?: number)}
	{@const record = control === 'object' && !table}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class={[
			'qm-array-row qm-review-added qm-focus-ring',
			{
				'qm-array-table-row': table,
				'qm-element': record,
				open: record && openAdded.has(item.id),
				'qm-review-lit': reviewing.lit === item.id
			}
		]}
		style:order
		data-qm-review={item.id}
		tabindex="-1"
		role="group"
		aria-label={t.strings.reviewNewItem}
	>
		{#if record}
			{@const shown = firstShortText(items?.properties, (after ?? {}) as Record<string, unknown>)}
			<div class="qm-review-added-box pressed">
				<div class="qm-element-head">
					<span class="qm-row-handle" aria-hidden="true"></span>
					<button
						type="button"
						class="qm-control-box qm-focus-ring qm-element-summary"
						aria-expanded={openAdded.has(item.id)}
						onclick={() => toggleAdded(item.id)}
					>
						<Icon name="chevron-right" class="qm-disclosure" size={CHEVRON} />
						{#if shown}
							<span class="qm-element-preview">{shown}</span>
						{:else}
							<span class="qm-element-title">{t.strings.elementItem(k + 1)}</span>
						{/if}
					</button>
				</div>
			</div>
		{/if}
		<div class="qm-review-added-box" inert>
			{#if record}
				{#if openAdded.has(item.id)}
					<ObjectField
						value={(after ?? {}) as Record<string, unknown>}
						properties={items?.properties}
						label={rowName(k)}
						contentAt={(path) => asContent(valueIn(after, path))}
						onCommit={() => {}}
					/>
				{/if}
			{:else if table}
				<ObjectField
					bare
					value={(after ?? {}) as Record<string, unknown>}
					properties={items?.properties}
					label={rowName(k)}
					contentAt={(path) => asContent(valueIn(after, path))}
					onCommit={() => {}}
				/>
			{:else if control === 'prose'}
				<ProseValue
					content={() => asContent(after)}
					value={after}
					plaintext={leafFlags(items).plaintext}
					block={multiline}
					paragraphs={leafFlags(items).paragraphs}
					label={rowName(k)}
					onChange={() => {}}
				/>
			{:else if control === 'number'}
				<NumberField
					value={after as number | undefined}
					integer={items != null && baseType(items) === 'integer'}
					label={rowName(k)}
					onCommit={() => {}}
				/>
			{:else if control === 'enum'}
				<EnumField
					value={(after as string | undefined) || undefined}
					values={items?.values ?? []}
					blankTitle={items?.ui?.blank_title}
					label={rowName(k)}
					onCommit={() => {}}
				/>
			{:else if control === 'boolean'}
				<BooleanField value={renderedBoolean(after)} label={rowName(k)} onCommit={() => {}} />
			{:else if control === 'date'}
				<DateField
					value={(after as string | undefined) || undefined}
					datetime={items != null && baseType(items) === 'datetime'}
					label={rowName(k)}
					onCommit={() => {}}
				/>
			{:else}
				<TextField value={String(after ?? '')} label={rowName(k)} onCommit={() => {}} />
			{/if}
		</div>
	</div>
{/snippet}

<!-- The remove, one button wherever a row ends: a scalar row's slab, a record row's
     slab after its reorder pair; a table's row is removed from its handle's menu. Out of the
     tab order where the row has a key that removes it: Backspace on an emptied line and
     ⌘/Ctrl+Backspace on a record's summary. A scalar element has none, so its remove stays a
     stop. -->
{#snippet removeButton(k: number, stop = false)}
	<button
		type="button"
		class="qm-icon-btn qm-row-btn qm-remove qm-focus-ring"
		data-qm-tip={t.strings.arrayRemove}
		aria-label={rowAction(t.strings.arrayRemove, k)}
		aria-keyshortcuts={control === 'object' ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}
		tabindex={stop ? undefined : -1}
		onclick={() => remove(k, { fromRemove: true, offer: true })}><Icon name="x" /></button
	>
{/snippet}

<!-- A line's or a record's drag handle, hung off the row's start edge.
     Pointer-only and out of the accessibility tree: a press on it moves nothing, so a button
     there would be one a screen reader activates to no effect. It stands over the row's own
     start, so a press on it is a press on what is there. Its twin is Alt+↑/↓ from anywhere
     in the row, which a record's summary announces, as a line's remove does for its own row. -->
{#snippet handle(k: number)}
	{#if ids.length < 2 || k >= ids.length}
		<span class="qm-row-handle" aria-hidden="true"></span>
	{:else}
		<span
			class="qm-row-handle"
			aria-hidden="true"
			data-qm-tip={t.strings.arrayMove}
			data-qm-tip-keys={keycap('Alt-↑/↓')}
			onpointerdown={(e) => drag.down(e, k)}
			onpointermove={drag.move}
			onpointerup={drag.up}
			onpointercancel={drag.up}
			onlostpointercapture={drag.up}
			onclick={(e) => pressUnder(e, k)}
			><span class="qm-row-handle-bar"><Icon name="grip-vertical" /></span></span
		>
	{/if}
{/snippet}

<style>
	.qm-array {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space);
	}
	/* The array's first line is the row's label line: this component owns the label
	 track (Field.svelte). */
	.qm-array-header {
		display: flex;
		align-items: center;
	}
	/* The count reads at the label rung: it is a fact about the field, stated beside the
	 chip in the register the chip rests at, and never a value. */
	.qm-array-count {
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
		font-variant-numeric: tabular-nums;
	}
	.qm-array-tile {
		display: flex;
		flex-direction: column;
	}
	/* The elements, in a box of their own: the arrival wash blooms here rather than over
	 the wrapper `Field` hands this component (`washBox`), which is the label's box too.

	 `display: none` when there are no elements; a wash over it then paints nothing, which is
	 what an array with nothing in it has to show. */
	.qm-array-rows {
		display: flex;
		flex-direction: column;
		border-radius: var(--_qm-radius);
	}
	.qm-array-rows.empty {
		display: none;
	}
	/* A list of lines reads as one: a row is text in the list's box and draws none of its own,
	 as tall as a line and the least pad, or as a target where that is taller. */
	.qm-tile > .qm-array-rows.joined > .qm-array-row > :global(:is(.qm-input, .qm-control-box)) {
		padding-block: max(var(--_qm-space), calc((var(--_qm-tap-min) - 1lh) / 2));
		border-radius: 0;
		background: transparent;
		box-shadow: none;
	}
	/* The row the focus is in and the one with an error draw the edge a box of their own would. */
	.qm-tile
		> .qm-array-rows.joined
		> .qm-array-row
		> :global(:is(.qm-input, .qm-control-box):focus-within) {
		border-radius: var(--_qm-radius-inner);
		box-shadow: inset 0 0 0 var(--_qm-vertical-width) var(--_qm-well-edge-active);
	}
	.qm-array-row:has(> :global(.qm-diag-list .error)) > :global(:is(.qm-input, .qm-control-box)),
	.qm-array-row:has(> :global(.qm-diag-list .error))
		> :global(:is(.qm-select-wrap, .qm-date-wrap) .qm-control-box) {
		border-radius: var(--_qm-radius-inner);
		background-image: linear-gradient(var(--_qm-danger-tint), var(--_qm-danger-tint));
		box-shadow: inset 0 0 0 var(--_qm-ring-width) var(--_qm-danger);
	}
	/* The default's rows are what prints and nothing written: every value they draw takes
	   the default rung (theme.css), a checked switch's track included, and the first
	   gesture, writing them, takes it off. */
	.qm-array-rows[data-default] :global(:is(.qm-input, .ProseMirror, .qm-date)),
	.qm-array-rows[data-default] :global(.qm-select:not([data-ghosted])) {
		color: var(--_qm-ink-default);
	}
	.qm-array-rows[data-default] :global(.qm-toggle[data-state='checked']) {
		background: var(--_qm-accent-default);
	}
	/* A hairline parts one item from the next: a table's rule, on every list, since an item that wraps to two lines is otherwise two items. */
	.qm-tile > .qm-array-rows:not(.qm-array-table) > .qm-array-row + .qm-array-row {
		border-block-start: var(--_qm-border-width) solid var(--_qm-well-edge);
	}
	/* A control that draws its own box stands in from the list's. */
	.qm-tile > .qm-array-rows:not(.joined, .qm-array-table) > .qm-array-row:not(.qm-element) {
		padding: var(--_qm-space);
		padding-inline-start: var(--_qm-nest);
	}
	.qm-tile
		> .qm-array-rows:not(.joined, .qm-array-table)
		> .qm-array-row:not(.qm-element)
		> .qm-row-handle {
		inset-block-start: var(--_qm-space);
	}
	/* A grid rather than a block: an `<input>` is inline-level and would sit on a
	 baseline, standing the row a descender taller than the box the slab measures itself
	 against. `minmax(0, …)` because a long unbroken value grows an `auto` track, and the
	 edge with it. */
	.qm-array-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		row-gap: var(--_qm-space);
		/* The corners the row's wash takes, an element landing blooming here rather than
		 over the whole list (`focusPath`): the row draws no box of its own, so the
		 radius it lends the wash is the one its element's box draws. */
		border-radius: var(--_qm-radius-inner);
	}
	/* The end inset the slabs stand in, taken off whichever box the element drew:
	 `.qm-input` is the text element, `.qm-control-box` the prose one — the row's own
	 child, so a table's cells, which are boxes too, keep their inset — and an object
	 row's summary, which stands one slab off its end. `:global`, because the box
	 belongs to the child component's markup and the scope class stops at this
	 component's. The longhand beats the family's `padding` shorthand without a
	 specificity fight: `controls.css` ranks the family at zero inside `:where()`. */
	.qm-tile .qm-array-row > :global(.qm-input),
	.qm-tile .qm-array-row > :global(.qm-control-box),
	.qm-tile .qm-array-row > :global(.qm-select-wrap > .qm-control-box),
	.qm-tile .qm-array-row > :global(.qm-date-wrap .qm-control-box) {
		padding-inline-end: var(--_qm-tap-min);
	}
	.qm-element-summary {
		padding-inline-end: var(--_qm-tap-min);
	}
	/* The box's end wall, floor to ceiling: a height of its own would leave a sliver of
	 well above or below, and the corners it takes are the box's — the end-side pair keeps
	 `.qm-icon-btn`'s radius, which is the same rung the box draws; a slab standing before
	 another gives up its corners on both sides.

	 It waits for its row as the handle does (INVARIANTS §"A field's own chrome waits for
	 the field"): a destructive control is offered by the row the pointer is on or the
	 focus is in, not by every row at once, holding its box meanwhile and arriving by
	 opacity, and resting drawn where nothing hovers. Hover is where the remove says
	 destructive, by its ink alone: the danger fill says a value is refused. */
	.qm-row-actions {
		position: absolute;
		inset-block: 0;
		inset-inline-end: 0;
		display: flex;
		color: var(--_qm-ink-label);
		opacity: 0;
		transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-row-btn {
		height: 100%;
		width: var(--_qm-tap-min);
		min-height: 0;
		padding: 0;
		border-radius: 0;
		color: inherit;
		transition:
			background-color var(--_qm-duration-fast) var(--_qm-ease-reverse),
			color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-row-btn:last-child {
		border-start-end-radius: var(--_qm-radius-inner);
		border-end-end-radius: var(--_qm-radius-inner);
	}
	/* Child combinators: a nested array shares this scope, and a row's hover is not its
	 open subform's rows'. A remove a press put the focus on brings nothing up, here and on
	 the row's tone below (INVARIANTS §"A row is lit for what is true of it now"). */
	.qm-array-row:hover > .qm-row-actions,
	.qm-array-row:focus-within:not(:global([data-qm-pointer] :has(.qm-remove:focus)))
		> .qm-row-actions,
	.qm-array-row:hover > .qm-element-head > .qm-row-actions,
	.qm-array-row:focus-within:not(:global([data-qm-pointer] :has(.qm-remove:focus)))
		> .qm-element-head
		> .qm-row-actions {
		opacity: 1;
	}
	@media (hover: none) {
		.qm-row-actions {
			opacity: 1;
		}
	}
	@media (hover: hover) {
		.qm-remove:hover:not(:disabled) {
			background: var(--_qm-surface-hover);
			color: var(--_qm-danger);
		}
	}
	@media not (forced-colors: active) {
		:global([data-qm-pointer]) .qm-remove:focus-visible {
			outline: none;
		}
	}
	/* A list's handle: a pill carrying a table grip's marks, over the row's leading pad and a gap short of its text, which holds no text and so no caret to
	 place. The pill rests at nothing, as the remove does, and comes up with the row the
	 pointer is on or the focus is in, staying up through the drag it carries. The pointer owns the gesture, not the page's
	 scroll. A record's pill centres on its summary; a line's stands on
	 the first line, which a wrapping cell grows away from. */
	.qm-row-handle {
		position: absolute;
		inset-block: 0;
		inset-inline-start: 0;
		z-index: 1;
		width: var(--_qm-nest);
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--_qm-ink-label);
		cursor: grab;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.qm-row-handle:empty {
		cursor: auto;
	}
	.qm-row-handle-bar {
		display: flex;
		align-items: center;
		justify-content: center;
		width: calc(100% - var(--_qm-space));
		margin-inline-end: auto;
		height: var(--_qm-tap-min);
		border-radius: var(--_qm-radius-pill);
		background: var(--_qm-surface-band);
		opacity: 0;
		transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-array-row > .qm-row-handle {
		align-items: start;
	}
	.qm-array-row > .qm-row-handle > .qm-row-handle-bar {
		margin-block-start: calc((var(--_qm-box-line) - var(--_qm-tap-min)) / 2);
	}
	.qm-row-handle-bar :global(svg) {
		flex: none;
		width: var(--_qm-space-3);
		height: var(--_qm-space-3);
	}
	.qm-array-row:hover > .qm-row-handle > .qm-row-handle-bar,
	.qm-array-row:focus-within:not(:global([data-qm-pointer] :has(.qm-remove:focus)))
		> .qm-row-handle
		> .qm-row-handle-bar,
	.qm-array-row:hover > .qm-element-head > .qm-row-handle > .qm-row-handle-bar,
	.qm-array-row:focus-within:not(:global([data-qm-pointer] :has(.qm-remove:focus)))
		> .qm-element-head
		> .qm-row-handle
		> .qm-row-handle-bar,
	.qm-array-row.lifted > .qm-row-handle > .qm-row-handle-bar,
	.qm-element.lifted > .qm-element-head > .qm-row-handle > .qm-row-handle-bar {
		opacity: 1;
	}
	.qm-array-row.lifted > .qm-row-handle,
	.qm-element.lifted > .qm-element-head > .qm-row-handle {
		cursor: grabbing;
	}
	/* With no hover the handle rests drawn, its marks alone and never the pill, which there
	 reads as a button to tap. The marks stay in the row's pad and the target reaches past
	 them over what the row starts with: a drag from there moves the row, and a tap goes to
	 what is under it (`pressUnder`). A browser takes a drag for a scroll where the finger's
	 contact reaches past a narrower target. */
	@media (hover: none) {
		.qm-row-handle {
			width: calc(var(--_qm-tap-min) / 2);
		}
		.qm-row-handle:not(:empty) > .qm-row-handle-bar {
			opacity: 1;
		}
		.qm-row-handle-bar {
			width: 100%;
			justify-content: start;
			background: transparent;
		}
		.qm-row-handle-bar > :global(svg) {
			margin-inline-start: calc((var(--_qm-nest) - var(--_qm-space) - var(--_qm-space-3)) / 2);
		}
		.qm-array-row.lifted > .qm-row-handle,
		.qm-element.lifted > .qm-element-head > .qm-row-handle {
			color: var(--_qm-ink);
		}
	}
	/* Under a finger the row itself comes along, a plane over the rows it passes, with the
	 drop rule over it. */
	.qm-array-row.carried {
		--_slab: var(--_qm-surface-raised);
		z-index: 3;
		background: var(--_qm-surface-raised);
		box-shadow:
			inset 0 0 0 var(--_qm-border-width) var(--_qm-well-edge),
			var(--_qm-rise);
	}
	/* A lifted row left in its place is a tone, and the drop is one rule on the edge it would land
	 against, drawn out of flow so nothing reflows under the drag: the table island's
	 own pair. */
	.qm-element.lifted:not(.carried) > .qm-element-head > .qm-element-summary,
	.qm-array-row.lifted:not(.qm-element, .carried) > :global(:not(.qm-row-handle, .qm-remove)) {
		opacity: var(--_qm-opacity-muted);
	}
	.qm-array-row[data-drop]::before {
		content: '';
		position: absolute;
		inset-inline: 0;
		height: var(--_qm-ring-width);
		background: var(--_qm-accent);
		border-radius: var(--_qm-radius-pill);
		pointer-events: none;
		z-index: 4;
	}
	.qm-array-row[data-drop='before']::before {
		top: calc(-0.5 * var(--_qm-ring-width));
	}
	.qm-array-row[data-drop='after']::before {
		bottom: calc(-0.5 * var(--_qm-ring-width));
	}
	/* ── An object element ──────────────────────────────────────────────────────
	 The row is a summary and the subform hangs under it, one nest in from the summary's
	 triangle. The list's hairline ends an open one's fields where the next one's name
	 starts. */
	.qm-element > :global(:is(.qm-object, .qm-diag-list)) {
		padding-inline: var(--_qm-space-5) var(--_qm-space-3);
		padding-block-end: var(--_qm-space-3);
	}
	.qm-element:not(.open) > :global(.qm-diag-list) {
		padding-inline-start: calc(var(--_qm-nest) + var(--chevron) + var(--_qm-space));
	}
	/* The slabs measure the head, not the row: an open element is the head plus
	 everything it unfolded, and the controls belong to the line they sit on rather than
	 to all of that. Positioned, so `.qm-row-actions` anchors here. */
	.qm-element-head {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
	}
	/* A record's summary is a heading's line, open or closed, at the tap rung: a record is
	 a thing you open, where a box with an edge is a thing you type into. Only the triangle
	 turns between the two states, so
	 the words, the triangle and the slab stay where the pointer left them. It carries
	 `.qm-control-box` for the recipe's type, and gives up the box's fill and edge, the
	 list's own box being the one around it. */
	.qm-element-summary {
		min-height: max(var(--_qm-tap-min), var(--_qm-box-line));
		padding-block: 0;
		padding-inline-start: var(--_qm-nest);
		border-radius: var(--_qm-radius);
		background: transparent;
		box-shadow: none;
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
		width: 100%;
		box-sizing: border-box;
		text-align: start;
		cursor: pointer;
	}
	/* The title is the row's name, and the words a closed record shows in its place, at
	 the ink as a card's is, on one line however long they run. */
	.qm-element-title,
	.qm-element-preview {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--_qm-ink);
	}
	.qm-element-title {
		font-variant-numeric: tabular-nums;
	}
	.qm-element-preview {
		flex: 1 1 0;
		min-width: 0;
		text-align: start;
	}
	.qm-review-tag {
		flex: none;
		margin-inline-start: auto;
		font-size: var(--_qm-text-label);
		font-weight: var(--_qm-weight-mid);
		color: var(--_qm-ink-label);
	}
	/* ── A table ────────────────────────────────────────────────────────────────
	 Every row of it is open, but unlike an open row's subform it takes no step in
	 (`ObjectField`): the rule under the header
	 and between the rows is what says the header's labels are the field's insides, where
	 labels abreast over boxes with no rule would read as a row of compact fields. The
	 rules run to the box's edges, and what passes them, a slab's plane or a row's tone, is
	 cut there, inside the edge.

	 The grid is the box that scrolls, on the field's own edge, so the cells' text stands
	 on the column every well's text does. One grid over the header and every row: an
	 empty track for the start's slab, a column per property, then one for the end's. The header and each row subgrid onto it, so a cell's edge is its column's
	 whatever the row above it holds.

	 The first track is empty; the
	 grid's box reaches back across the gutter after that track, so the first cell starts on
	 the field's edge.

	 A column's track is the component's (`tracks`): a cell that fills its width shares
	 what the field has spare with every other such column, so a table of text fills the
	 field as one text field does, while a control of one width rests at its content and
	 a short cell never stands a field's width from its neighbour. Every track's base is
	 what its cells cannot shrink below, so a field too narrow for them all overflows the
	 grid's box and scrolls sideways. A fixed floor as the track's base would instead hand
	 each column a share of the width and leave a control that does not shrink — a date's
	 segments — painting over the column beside it; the floor rides the header cell, which
	 every column has.

	 The pad is the clip box's, the ring on a cell at that box's own edge reaching past
	 its content; the margin takes the same distance back. The box keeps the pinned
	 tracks clear of the scrolls it makes itself, so a cell scrolled into view lands
	 beside a pinned slab rather than under it, and a caret scrolled into view, which
	 stands a cell's pad in, takes the first column all the way home. The box is a container, so a header
	 cell can state its floor as a share of the width the columns have.

	 The names are the array's own: `.qm-table` is the codec's island (`prose.css`), an
	 unscoped stylesheet in this package, and a box wearing that name takes the island's
	 hairline whatever this block says. */
	.qm-array-rows.qm-array-table {
		padding-block: var(--_qm-space) var(--_qm-ring-reach);
		margin: var(--_qm-border-width);
		border-radius: inherit;
		overflow: clip;
	}
	.qm-array-table-scroller {
		--_slab: var(--_qm-surface);
		display: grid;
		grid-template-columns: 0 var(--table-tracks) auto;
		justify-content: start;
		gap: var(--_qm-space);
		overflow-x: auto;
		container-type: inline-size;
		scroll-padding-inline: calc(var(--_qm-space) + var(--_qm-ring-reach) + var(--_qm-space-3))
			calc(var(--_qm-tap-min) + var(--_qm-space));
		padding: var(--_qm-ring-reach);
		margin: calc(-1 * var(--_qm-ring-reach));
		margin-inline-start: calc(-1 * (var(--_qm-space) + var(--_qm-ring-reach)));
	}
	.qm-array-table-head,
	.qm-array-row.qm-array-table-row {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		column-gap: var(--_qm-space);
	}
	.qm-array-row.qm-array-table-row {
		align-items: start;
	}
	/* A row the pointer is on or the focus is in takes the well's tone, by the rule its
	 handle and its cells' chrome come up by, so a row that offers its
	 controls is the row that reads as active. The tone is the whole row's: the slabs the cells scroll under are planes of the
	 row (`--_slab`), so they take it with the row rather than standing out of it. The
	 box's own edge closes the last row. A touch screen matches
	 `:hover` on the row a scroll starts on, so there the focus alone says it. */
	.qm-array-row.qm-array-table-row {
		transition: background-color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-array-row.qm-array-table-row:not(.held):focus-within:not(:focus) {
		--_slab: var(--_qm-surface-well);
		background: var(--_qm-surface-well);
	}
	/* The last row's tone runs on to the box's edge, as its slabs do. */
	.qm-array-row.qm-array-table-row:last-child:not(.carried) {
		box-shadow: 0 var(--_qm-ring-reach) 0 var(--_slab);
	}
	/* The row takes the focus itself where a removal left it, and shows nothing. */
	.qm-array-row:is(.standing, .qm-array-table-row):focus {
		outline: none;
	}
	/* The arrow's track, in a table wider than its box. */
	.qm-array-table-row-end {
		width: var(--_qm-tap-min);
	}
	/* Over the slabs, which are planes of the row. */
	.qm-array-row.qm-array-table-row::after {
		z-index: 2;
	}
	/* The row a menu is about takes the accent held, as a table's line in a text does. */
	.qm-array-row.qm-array-table-row.held {
		--_slab: color-mix(in oklab, var(--_qm-accent) 12%, var(--_qm-surface));
		background: var(--_slab);
	}
	@media (hover: hover) {
		.qm-array-row.qm-array-table-row:not(.held):hover {
			--_slab: var(--_qm-surface-well);
			background: var(--_qm-surface-well);
		}
	}
	/* The summary of a record a proposal adds is the one part of it that takes a press. */
	.qm-review-added-box.pressed {
		pointer-events: auto;
	}
	/* A row a proposal adds is one band of the review tint from edge to edge, its cells the
	 values alone: no box in a cell, and nothing in one the proposal leaves empty. */
	.qm-array-row.qm-array-table-row.qm-review-added {
		--_slab: transparent;
		background: var(--_qm-review-tint);
	}
	.qm-array-row.qm-array-table-row.qm-review-added.qm-review-lit {
		background: var(--_qm-review-lit);
	}
	.qm-array-table-row > .qm-review-added-box :global(:is(.qm-control-box, .qm-input)) {
		background-image: none;
		outline: none;
	}
	.qm-array-table-row > .qm-review-added-box :global(:is(.qm-toggle, .qm-tick))::after {
		content: none;
	}
	.qm-array-table-row
		> .qm-review-added-box
		:global(
			:is(
				.qm-select-chevron,
				.qm-date-today,
				.qm-date:not(:has(.qm-date-segment:not([data-ghosted], [data-segment='literal'])))
					.qm-date-segment
			)
		) {
		visibility: hidden;
	}
	.qm-array-table-row > .qm-review-added-box :global(.qm-select[data-ghosted] .qm-select-shown) {
		visibility: hidden;
	}
	.qm-array-table-row > .qm-review-added-box :global(.qm-input)::placeholder {
		color: transparent;
	}
	@media (forced-colors: active) {
		.qm-array-row.qm-array-table-row.qm-review-added {
			outline: var(--_qm-border-width) solid Highlight;
			outline-offset: calc(-1 * var(--_qm-border-width));
		}
	}
	/* A cell's own chrome waits for its row (INVARIANTS §"A field's own chrome waits for
	 the field"): a picker's chevron arrives with the pointer or the
	 focus, and rests drawn where nothing hovers, as do the segments of a date no part of
	 which is answered. */
	@media (hover: hover) {
		.qm-array-table-row > :global(.qm-object-bare .qm-select-chevron),
		.qm-array-table-row
			> :global(
				.qm-object-bare
					.qm-date:not(:has(.qm-date-segment:not([data-ghosted], [data-segment='literal'])))
					.qm-date-segment
			) {
			opacity: 0;
			transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
		}
		.qm-array-table-row:is(:hover, :focus-within:not(:focus))
			> :global(.qm-object-bare .qm-select-chevron),
		.qm-array-table-row:is(:hover, :focus-within:not(:focus))
			> :global(
				.qm-object-bare
					.qm-date:not(:has(.qm-date-segment:not([data-ghosted], [data-segment='literal'])))
					.qm-date-segment
			) {
			opacity: 1;
		}
	}
	/* The header's cells are labels standing over columns, at the rung a field label
	 stands at over its control, and where the column's floor is stated: a column is a
	 property and every one of them has a header, so the label carries the track's.

	 A switch column carries none. The floor is the width a control that fills its track
	 stays usable at, and a switch is a mark: one width at every width, so the rest of
	 the floor is whitespace the column spends on nothing and the table scrolls that much
	 sooner. Without it the column rests at its header's own width, its cells still
	 clearing the mark, which no track can shrink below. It is the table's to state
	 because the table is where a column is a width of its own; in a section's grid and
	 in a subform's, a boolean stands in a track its neighbours share.

	 A number column carries none either: its cells size to their figures
	 (`ObjectField`), so the column is its widest figure or its header, and both stand
	 flush to its end, where a printed table sets a figure.

	 A prose column's floor is its share of the width the columns have, between the two
	 floors: the wide one while the field holds every column at it, so a cell wraps no
	 sooner than it must, then down to the narrow one before the table scrolls. */
	.qm-array-table-col {
		box-sizing: border-box;
		min-width: var(--_qm-track-min);
		padding-inline: var(--_qm-space-3);
	}
	.qm-array-table-col.mark {
		padding-inline: 0;
	}
	.qm-array-table-col.mark,
	.qm-array-table-col.figure {
		min-width: 0;
	}
	.qm-array-table-col.figure {
		display: flex;
		justify-content: flex-end;
	}
	.qm-array-table-col.prose {
		min-width: clamp(
			var(--_qm-track-min),
			(100cqi - var(--_qm-space)) / var(--table-cols) - var(--_qm-space),
			var(--_qm-track-prose)
		);
	}
	/* A table's handle: six dots just clear of the box, beside the first line of the row it
	 is for, as a grip stands beside its line in a text (prose.css §"The grips"). A finger's
	 target reaches on over the first cell's pad. */
	.qm-array-tile:has(> .qm-table-handle) {
		position: relative;
	}
	.qm-table-handle {
		position: absolute;
		inset-inline-end: 100%;
		z-index: 4;
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--_qm-space-4);
		height: var(--_qm-box-line);
		padding: 0;
		border: none;
		background: none;
		color: var(--_qm-ink-label);
		cursor: grab;
		touch-action: none;
		-webkit-touch-callout: none;
	}
	.qm-table-handle:is(.open, .lifted) {
		color: var(--_qm-accent);
	}
	.qm-table-handle.lifted {
		cursor: grabbing;
	}
	.qm-table-handle > :global(svg) {
		flex: none;
		width: var(--_qm-glyph-control);
		height: var(--_qm-glyph-control);
	}
	@media (pointer: coarse) {
		.qm-table-handle > :global(svg) {
			width: var(--_qm-space-4);
			height: var(--_qm-space-4);
		}
		.qm-table-handle::before {
			content: '';
			position: absolute;
			inset-block: 0;
			inset-inline: calc(-1 * var(--_qm-space)) calc(-1 * var(--_qm-space-3));
		}
	}
	/* The end slabs of a table wider than its box: each pinned to its edge of the box the table
	 scrolls in, on the card's plane, so what passes under is hidden rather than overprinted,
	 and stretched to the row so no cell shows above or below it. The start's has no width, and
	 is there for its fade. The inset is the content box's, so the ring's reach fits inside the
	 clip; the plane spread over that same reach hides the sliver of cell the pad would show. */
	.qm-array-table-row-end,
	.qm-array-table-head-end,
	.qm-array-table-row-start,
	.qm-array-table-head-start {
		position: sticky;
		z-index: 1;
		align-self: stretch;
		background: var(--_slab);
	}
	.qm-array-table-row-end,
	.qm-array-table-head-end {
		inset-inline-end: 0;
	}
	.qm-array-table-row-start,
	.qm-array-table-head-start {
		inset-inline-start: 0;
	}
	/* While cells stand past an edge, the slab beside it fades them in over a step rather
	 than cutting them at its edge: the column the cut hides is still there. */
	.qm-array-table-row-end::before,
	.qm-array-table-head-end::before,
	.qm-array-table-row-start::before,
	.qm-array-table-head-start::before {
		content: '';
		position: absolute;
		inset-block: calc(-1 * var(--_qm-ring-reach));
		width: var(--_qm-tap-min);
		pointer-events: none;
		opacity: 0;
		transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-array-table-row-end::before,
	.qm-array-table-head-end::before {
		inset-inline-end: 100%;
		background: linear-gradient(to right, transparent, var(--_slab));
	}
	.qm-array-table-row-start::before,
	.qm-array-table-head-start::before {
		inset-inline-start: 100%;
		background: linear-gradient(to left, transparent, var(--_slab));
	}
	.qm-array-table-row-end:dir(rtl)::before,
	.qm-array-table-head-end:dir(rtl)::before {
		background: linear-gradient(to left, transparent, var(--_slab));
	}
	.qm-array-table-row-start:dir(rtl)::before,
	.qm-array-table-head-start:dir(rtl)::before {
		background: linear-gradient(to right, transparent, var(--_slab));
	}
	.qm-array-table-scroller[data-overflow]
		:is(.qm-array-table-row-end, .qm-array-table-head-end)::before,
	.qm-array-table-scroller[data-scrolled]
		:is(.qm-array-table-row-start, .qm-array-table-head-start)::before {
		opacity: 1;
	}
	/* The columns past the end are named over the end track, where the header holds
	 nothing else: a fade alone reads as the table's edge where the cut falls between
	 two columns, so an arrow says the table goes on and takes it there, and at the far end
	 back. It is as tall as the header's own line, whatever its target reaches. */
	.qm-array-table-head-end {
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--_qm-ink-label);
	}
	.qm-table-more {
		width: var(--_qm-tap-min);
		padding: 0;
		color: inherit;
	}
	.qm-table-more:is(.back, :dir(rtl)):not(.back:dir(rtl)) > :global(svg) {
		scale: -1 1;
	}
	/* The pad past each slab, which the clip would show a cell scrolled under them through. */
	.qm-array-table-row-end::after,
	.qm-array-table-head-end::after,
	.qm-array-table-row-start::after,
	.qm-array-table-head-start::after {
		content: '';
		position: absolute;
		inset-block: calc(-1 * var(--_qm-ring-reach));
		width: var(--_qm-ring-reach);
		background: var(--_slab);
	}
	.qm-array-table-row-end::after,
	.qm-array-table-head-end::after {
		inset-inline-start: 100%;
	}
	.qm-array-table-row-start::after,
	.qm-array-table-head-start::after {
		inset-inline-end: 100%;
	}
</style>
