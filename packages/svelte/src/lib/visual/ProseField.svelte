<!--
 A Svelte mount of the codec's `createField`, which owns the
 PM state, the history and the per-keystroke commit, leaving this wrapper wiring and
 registration. `addr` is a live object the parent builds, so a card reorder re-targets
 this leaf's commits with the caret riding the untouched view.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import {
		createField,
		type FieldController,
		type RefMenuState,
		type RefScope,
		type CardKind,
		type KindCut,
		type KindMenuState,
		type SectionCut,
		type SlashState,
		type TextCap
	} from '../core/codec/index.js';
	import type { LeafRegistry } from './leaves.js';
	import TriggerMenu from './TriggerMenu.svelte';
	import { paper } from './paper.js';
	import { wording } from './strings.js';
	import { attachments } from './attachments.js';
	import { dropPlansOnLeave, review } from './review.svelte.js';
	import type { TextProposal } from './review.js';
	import './controls.css';
	import type { Document, Quill, Addr, Content, Diagnostic } from '@quillmark/wasm';
	import type { Wrote } from '../core/codec/field.js';
	import type { EditorErrorHandler } from '../core/errors.js';

	interface Props {
		doc: Document;
		/** The schema this leaf reads its content through: `createField` binds a reader
		 *  off it, so a stored string decodes by its declared type. */
		quill: Quill;
		addr: Addr;
		inline?: boolean;
		plaintext?: boolean;
		paragraphs?: boolean;
		/**
		 * Draw no box: the card body's leaf, and nothing else. Not `block`, which is a
		 * different predicate: a `richtext` field declaring `shape: blocks` is block
		 * prose and still a control in a row of controls, so only the caller knows what
		 * is paper.
		 */
		unframed?: boolean;
		/** Accessible name for a leaf nothing else names: an array element, or the
		 * card body. A leaf with a field label takes `labelledBy`. */
		label?: string;
		/** The field label's own id → `aria-labelledby` on the editable region. `for`
		 * cannot reach a `contenteditable`, so the association runs the other way and
		 * the label's click comes back through the controller's `focus`. */
		labelledBy?: string;
		/** The parked `description` (FieldLabel) → `aria-describedby`. */
		describedBy?: string;
		/** The default tag's id (FieldLabel), which describes the leaf while it holds its
		 * unwritten default (`createField`). */
		defaultNoteId?: string;
		/** The resolved `default:` where it prints: what an unset field's leaf holds
		 * until an edit takes it (`createField`). */
		fallback?: Content;
		/** Ghost shown on the empty leaf: the `none` an optional field prints unset, or
		 * nothing, and a body's always text (`resolveBodyGhost`). */
		placeholder?: string;
		/** The placeholder is an invitation, which the slash hint takes the place of on a
		 *  focused empty line (`createField`). */
		placeholderInvites?: boolean;
		/** The placeholder goes at the leaf's first edit (`createField`). */
		placeholderUntilEdit?: boolean;
		/** An emptied leaf removes the field (`createField`). */
		emptyUnsets?: boolean;
		/** The declared `max:`, a character count no edit takes the leaf past. */
		cap?: TextCap;
		/** Registry identity, stamped on the DOM node so a remount is visible as one. */
		leafKey: string;
		/** Proposed values over the leaf's words, a whole one or each run of one answer, drawn
		 *  over its text as a word diff. */
		proposed?: readonly TextProposal[];
		onFocus?: (addr: Addr) => void;
		onCaretMove?: (addr: Addr, pos: number) => void;
		/** A commit landed on this leaf: the prose change lane. */
		onChange?: (addr: Addr, wrote: Wrote) => void;
		onError?: EditorErrorHandler;
		/** Enter in a `# ` line starts a card here (`createField`). */
		onSection?: (cut: SectionCut) => boolean;
		sectionKind?: string;
		/** The kinds `#` offers, and what starts a card of one (`createField`). */
		cardKinds?: readonly CardKind[];
		onKind?: (kind: string, cut: KindCut) => boolean;
		/** The editor's leaf registry (`leaves.ts`). Registering the controller is what
		 *  makes this leaf a caret target and not merely a focus one. */
		leaves?: LeafRegistry;
		/** The diagnostics routed to this field: each set re-evaluates a hold
		 *  (`createField`), a re-validation being what follows an external write. */
		diagnostics?: Diagnostic[];
	}

	let {
		doc,
		quill,
		addr,
		inline,
		plaintext,
		paragraphs,
		unframed,
		label,
		labelledBy,
		describedBy,
		defaultNoteId,
		fallback,
		placeholder,
		placeholderInvites,
		placeholderUntilEdit,
		emptyUnsets,
		cap,
		leafKey,
		proposed,
		onFocus,
		onCaretMove,
		onChange,
		onError,
		onSection,
		sectionKind,
		cardKinds,
		onKind,
		leaves,
		diagnostics
	}: Props = $props();

	let held = $state(false);
	const uid = $props.id();
	const heldId = `${uid}-held`;

	// Handed to the codec as a getter: the island chrome redraws on each render, so a
	// locale swap reaches a mounted table without remounting the leaf and losing the caret.
	const t = wording();
	const store = attachments();

	// The editor's review state: this leaf draws the items whose anchors it holds and those
	// placed by its own blocks, and says which it drew.
	const reviewing = review();

	/** Pushed by the leaf's trigger plugin: the menu is the leaf's surface rather than
	 * the shell's. A constrained leaf never receives one, the
	 * trigger mounting on the block schema alone. */
	/** What types a row of the `/` menu, for the levels a writer picks by name. */
	const SHORTHAND: Record<string, string> = { heading: '#', subheading: '##' };
	let slash: SlashState | undefined = $state();

	/** The `@` menu's, pushed the same way. */
	let refs: RefMenuState | undefined = $state.raw();
	/** And the `#` menu's. */
	let kinds: KindMenuState | undefined = $state.raw();

	/** What this leaf's references can name past its own words, and which name nothing. */
	const papers = paper();
	const lost = $derived(JSON.stringify([...(papers?.unresolved(leafKey) ?? [])]));
	const scopeNow = (): RefScope => ({
		bibliography: papers?.bibliography,
		unresolved: new Set(JSON.parse(lost) as string[]),
		around: papers?.around(leafKey)
	});
	/** As the last effect left it: a view reads it once more as it is destroyed, over handles the
	 *  host has released by then. */
	let refScope = untrack(scopeNow);

	// The codec's own schema predicate (`leafSchema`: `inline` is one textblock at either
	// type), so the box a leaf draws and the schema it holds cannot disagree.
	const block = $derived(!inline);

	let controller: FieldController | undefined;

	/** What the label's click calls. The controller's focus, not the container's, which
	 * leaves the PM selection unplaced. */
	export function focus(): void {
		controller?.focus();
	}

	/** What a press in the margin around the body calls (`Card`). */
	export function focusAt(x: number, y: number): void {
		controller?.setCaretAt(x, y);
	}

	function mountField(container: HTMLDivElement): () => void {
		return untrack(() => {
			const mounted = createField({
				doc,
				quill,
				addr,
				container,
				inline,
				plaintext,
				paragraphs,
				label,
				labelledBy,
				describedBy,
				defaultNoteId,
				fallback,
				placeholder,
				placeholderInvites,
				placeholderUntilEdit,
				emptyUnsets,
				cap,
				tableStrings: () => t.strings,
				slashStrings: () => t.strings,
				leaveStrings: () => t.strings,
				attachments: store,
				imageStrings: () => t.strings,
				atomStrings: () => t.strings,
				onSlash: (next) => {
					slash = next;
				},
				figureStrings: () => t.strings,
				refs: () => refScope,
				refStrings: () => t.strings,
				onRefs: (next) => {
					refs = next;
				},
				onReview: (id, action) => reviewing.heard(id, action, leafKey),
				onReviewPoint: (id) => reviewing.point(id),
				onReviewWriting: (on) => reviewing.writing(on),
				onReviewDrawn: (report) => reviewing.drew(leafKey, report),
				onValuePlanned: (id, state) => reviewing.planned(id, state),
				onFocus,
				onCaretMove,
				onChange,
				onError,
				history: false,
				onSection: onSection && ((cut) => onSection(cut)),
				sectionKind: () => sectionKind,
				cardKinds: () => cardKinds ?? [],
				onKinds: (next) => {
					kinds = next;
				},
				onKind: (kind, cut) => onKind?.(kind, cut) ?? false,
				heldNoteId: heldId,
				onHold: (next) => {
					held = next;
				}
			});
			controller = mounted;
			leaves?.registerProse(leafKey, mounted);
			return () => {
				leaves?.unregisterProse(leafKey);
				mounted.destroy();
				controller = undefined;
			};
		});
	}

	// A retype does not remount the leaf (its key is the card's session id), so the new
	// kind's ghost and default are pushed into the live view rather than paid for with
	// the caret.
	$effect(() => {
		controller?.setPlaceholder(placeholder, placeholderInvites);
	});
	$effect(() => {
		controller?.setFallback(fallback);
	});

	$effect(() => {
		refScope = scopeNow();
		controller?.refreshRefs();
	});

	$effect(() => {
		controller?.setReview(reviewing.textAt(leafKey), reviewing.lit);
	});
	$effect(() => {
		controller?.setValueProposals(
			(proposed ?? []).map((p) => ({ ...p, lit: reviewing.lit === p.id }))
		);
	});
	dropPlansOnLeave(reviewing, () => proposed);

	// Only a narrowed or a plain leaf holds by what a re-validation says, so only one of them asks.
	$effect(() => {
		void diagnostics;
		if (inline || plaintext) controller?.applyExternal();
	});
</script>

<div
	{@attach mountField}
	class={[
		'qm-prose qm-wash',
		{
			'qm-control-box': !unframed,
			'qm-focus-ring-within': !unframed,
			'qm-prose-block': block
		}
	]}
	data-leaf-key={leafKey}
>
	{#if held}
		<span id={heldId} class="qm-prose-held-note">{t.strings.proseHeld}</span>
	{/if}
</div>
<TriggerMenu
	menu={slash && {
		...slash,
		rows: slash.items.map((id) => ({
			id,
			name: t.strings.slashName(id),
			shorthand: SHORTHAND[id]
		}))
	}}
	leaf={() => controller?.el}
	label={t.strings.slashLabel}
	position={t.strings.slashPosition}
	onPick={(id) => controller?.slashPick(id)}
	onPoint={(id) => controller?.slashFocus(id)}
/>
<TriggerMenu
	menu={refs && { ...refs, rows: refs.items }}
	leaf={() => controller?.el}
	label={t.strings.refLabel}
	position={t.strings.slashPosition}
	onPick={(id) => controller?.refPick(id)}
	onPoint={(id) => controller?.refFocus(id)}
/>
<TriggerMenu
	menu={kinds && { ...kinds, rows: kinds.items.map(({ id, name }) => ({ id, name })) }}
	leaf={() => controller?.el}
	label={t.strings.cardKindsLabel}
	position={t.strings.slashPosition}
	onPick={(id) => controller?.kindPick(id)}
	onPoint={(id) => controller?.kindFocus(id)}
/>

<style>
	/* A leaf the inline schema does not constrain grows, and opens at one line box: the
	 empty leaf is the height its first line will take, so the first keystroke displaces
	 nothing below it. `1em`, not a size rung, which is the rule below's to name.

	 On the editable rather than on the wrapper, which is what makes that line part of the
	 body: height the wrapper holds is height outside the `contenteditable`, where a press
	 lands no caret. */
	.qm-prose-block {
		/* A figure's parts stand side by side by the leaf's width (`prose.css`). */
		container-type: inline-size;
	}
	.qm-prose-block :global(.ProseMirror) {
		min-height: calc(1em * var(--_qm-leading-body));
	}
	/* A box stands two lines tall from the start: one line's height says one line is what
	 it takes, and Enter is never tried. A record's cell holds the same (`controls.css`). */
	.qm-prose-block.qm-control-box > :global(.ProseMirror) {
		min-height: calc(2em * var(--_qm-leading-body));
	}
	/* Paper, and the withheld box is what says so. Not `block` alone: `shape` is the
	 quill's to declare, so a schema spelling it on a richtext field puts a block leaf in
	 a field row, where this rung would break the height agreement above. */
	.qm-prose-block:not(.qm-control-box) {
		font-size: var(--_qm-text-paper);
		font-family: var(--_qm-font-paper);
	}
	/* Paper keeps room to write in, empty or written: an empty body would else be the
	 smallest target on its card, and a floor that holds at every length leaves what is
	 below it still while the first lines are typed or cleared. The leaf's own editable
	 only: a table cell is an editable inside it, and holds its one line. */
	.qm-prose-block:not(.qm-control-box) > :global(.ProseMirror) {
		min-height: calc(var(--_qm-paper-lines) * 1em * var(--_qm-leading-body));
	}
	/* A ring around the one surface in a card that is paper reads as form chrome, so the
	 contenteditable's own outline is dropped everywhere: a boxed leaf takes the shared
	 ring on its wrapper instead (`qm-focus-ring-within`, controls.css), and the body a
	 ring on its card's edge (`Card`). */
	.qm-prose :global(.ProseMirror) {
		outline: none;
	}
</style>
