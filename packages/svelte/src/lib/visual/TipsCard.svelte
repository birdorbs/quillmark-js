<!--
 The ephemeral tips card. Renders the
 `$ext.editor.tips` channel one tip at a time: ‹ and › step through the set, and on the
 last tip › becomes the dismiss. Dismissal clears the channel in the Document, so the
 card is gone and does not reappear. Escape inside the card dismisses from any tip.

 The cursor is local state, not the channel. Stepping writes nothing: a per-tip
 write would round-trip the boundary, re-derive the card tree, and dirty the
 document (firing a consumer's autosave) on what is a read gesture. Exactly one
 write happens, at dismissal, and this component unmounts with it, so the cursor
 needs no reset.
-->
<script lang="ts">
	import { wording } from './strings.js';

	// The surface's words, ambient from the editor root; the package's English
	// off-tree, so this component renders standalone too.
	const t = wording();
	import Icon from './icons/Icon.svelte';
	import { renderTip } from './tips.js';
	import type { EditorErrorHandler } from '../core/errors.js';
	import './controls.css';

	interface Props {
		/** The narrowed channel (`tipsChannel`); never empty; the parent gates on length. */
		tips: string[];
		/** Clear `$ext.editor.tips`: the patch-write that preserves the `title` sibling. */
		onDismiss: () => void;
		/** A tip whose markdown did not render; it shows literally either way. */
		onError?: EditorErrorHandler;
	}
	let { tips, onDismiss, onError }: Props = $props();

	/** How long the dismiss ignores a press after › turned into it. The two share one
	 *  spot, so a reader paging quickly would otherwise land the press meant for › on
	 *  a dismissal that cannot be taken back. */
	const DISMISS_ARM_MS = 400;

	let cursor = $state(0);
	// Clamped: the channel is consumer-authored and can be re-seeded shorter while
	// the card is open, which would otherwise index past the end.
	const index = $derived(Math.min(cursor, tips.length - 1));
	const isLast = $derived(index >= tips.length - 1);
	let armedAt = 0;

	// The tip string is derived before the attachment reads it, and that is
	// load-bearing. Reading `tips[index]` inside the attachment makes the parent's
	// `model` derive the dependency (a fresh object every `revision` bump) so the
	// attachment would re-run on every unrelated commit, re-crossing the WASM boundary
	// and rebuilding this `aria-live` region per keystroke. A derived string
	// short-circuits on `===`.
	const tip = $derived(tips[index] ?? '');

	// The tip is DOM, not text: `renderTip` returns a fragment the codec's own
	// `toDOM` built, so it is written in rather than interpolated.
	function paintTip(body: HTMLDivElement): void {
		body.replaceChildren(renderTip(tip, onError));
	}

	function back(): void {
		cursor = Math.max(index - 1, 0);
	}
	function forward(): void {
		if (!isLast) {
			cursor = index + 1;
			if (cursor >= tips.length - 1) armedAt = performance.now();
		} else if (performance.now() - armedAt >= DISMISS_ARM_MS) onDismiss();
	}
	function onkeydown(e: KeyboardEvent): void {
		if (e.key !== 'Escape' || e.defaultPrevented) return;
		e.preventDefault();
		onDismiss();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside class="qm-tips" aria-label={t.strings.tipsLabel} {onkeydown}>
	<!-- First in the markup so it floats onto the tip's first line and a long tip runs
	     on under it: the controls hold one spot whatever the tip's length, so paging
	     never moves › out from under the pointer. -->
	<div class="qm-tips-nav">
		{#if tips.length > 1}
			<button
				type="button"
				class="qm-icon-btn qm-tips-btn qm-focus-ring"
				aria-label={t.strings.tipsPrevious}
				data-qm-tip={t.strings.tipsPrevious}
				disabled={index === 0}
				onclick={back}><Icon name="chevron-left" /></button
			>
			<span class="qm-tips-count">
				<span aria-hidden="true">{index + 1} / {tips.length}</span>
				<span class="qm-visually-hidden">{t.strings.tipsPosition(index + 1, tips.length)}</span>
			</span>
		{/if}
		<!-- One button that changes its name, so focus stays put as › becomes ×. -->
		<button
			type="button"
			class="qm-icon-btn qm-tips-btn qm-focus-ring"
			aria-label={isLast ? t.strings.tipsDismiss : t.strings.tipsNext}
			data-qm-tip={isLast ? t.strings.tipsDismiss : t.strings.tipsNext}
			onclick={forward}><Icon name={isLast ? 'x' : 'chevron-right'} /></button
		>
	</div>
	<!-- Paging swaps the text under a button that keeps focus, so the region announces
	     rather than the change passing silently. -->
	<div class="qm-tips-body" aria-live="polite" {@attach paintTip}></div>
</aside>

<style>
	/* A drawer under `main`, not a block beside it: a square top pulled up by the radius
	 so `main`'s rounded bottom corners sit over it, and inset by three eighths of that
	 radius: its sides meet the corner's curve low, where it has nearly run flat, so the
	 drawer stands almost the card's width without the wedge a side meeting the curve's
	 steep part cuts. A fraction of the radius, so the meeting holds at any radius.
	 Document-level guidance is the main card's, not a card of its own.

	 What it must never read as is the body's next paragraph. It opens a document the
	 template seeded, so the body above it is usually empty, and the blank region runs
	 straight to its edge. So the drawer is another plane, the well a field sits in, and
	 the card's bottom edge on it is the seam; a hairline round its other three sides
	 keeps it off the page, whose tone the well shares. That hairline is the one between
	 the card's fields and its body, resolved against the card: the translucent rung would
	 land on the well a step darker and read as a second line. The tip is chrome: the label face,
	 size and ink, where the body is written ink. No hue: hue is for state.

	 Down, the top is a block gap below the seam and the bottom the card's inset rung.
	 Across, the inset and the hairline are taken back from the text column, so the tip
	 starts on the edge the body's lines do. */
	.qm-tips {
		margin: calc(var(--_qm-radius) * -1) calc(var(--_qm-radius) * 3 / 8) 0;
		border: var(--_qm-border-width) solid var(--_qm-well-edge-card);
		border-top: none;
		border-radius: 0 0 var(--_qm-radius) var(--_qm-radius);
		padding: calc(var(--_qm-space-3) + var(--_qm-radius))
			calc(
				var(--_qm-card-inset) + var(--_qm-column) - var(--_qm-radius) * 3 / 8 -
					var(--_qm-border-width)
			)
			var(--_qm-space-3);
		background: var(--_qm-surface-sunken);
		font-family: var(--_qm-font);
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-body);
		color: var(--_qm-ink-label);
		cursor: default;
	}
	/* Centred on the first line, so a one-line tip and its controls share a row. The last
	 box ends on the column, not its glyph's ink: pulled out to the ink, the box's focus
	 ring would cross the drawer's edge. */
	.qm-tips-nav {
		float: right;
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
		margin-block: calc((1lh - var(--_qm-tap-min)) / 2);
		margin-inline-start: var(--_qm-space-2);
	}
	.qm-tips-btn {
		padding: 0;
		color: inherit;
	}
	@media (hover: hover) {
		.qm-tips-btn:hover:not(:disabled) {
			color: var(--_qm-ink);
		}
	}
	/* A finger's floor is near twice the glyph row, so at full width the three controls
	 take a third of a phone's column and the tip wraps beside them. Each target keeps the
	 floor, but its sides overhang the row by the difference from a line's height, over
	 the gap and the counter, which take no press. The last box keeps its end on the
	 column, so its focus ring stays inside the drawer. */
	@media (pointer: coarse) {
		.qm-tips-btn {
			margin-inline: calc((1lh - var(--_qm-tap-min)) / 2);
		}
		.qm-tips-btn:last-child {
			margin-inline-end: 0;
		}
	}
	.qm-tips-count {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	/* The rendered tip is injected DOM (the codec's `toDOM` output), so its element
	 styles are `:global`: the compiler never sees these tags in the markup. Restated
	 from `core/codec/prose.css`, which is where they are argued and which cannot reach
	 here: its selectors are scoped to `.ProseMirror` and a tip is not a view. `strong`
	 and `code` take the written ink, so the word to press stands off the sentence about
	 it; `code` keeps the mono face and a hairline, reading as a key. `pre-wrap` keeps the
	 significant space inside a token like `- `; collapsed, the outline closes on the word
	 after it. */
	.qm-tips-body :global(p) {
		margin: 0;
	}
	.qm-tips-body :global(strong) {
		color: var(--_qm-ink);
	}
	.qm-tips-body :global(code) {
		font-family: var(--_qm-font-mono);
		font-size: inherit;
		white-space: pre-wrap;
		padding: 0 var(--_qm-space-half);
		border: var(--_qm-border-width) solid var(--_qm-border);
		border-radius: var(--_qm-radius-inner);
		color: var(--_qm-ink);
	}
	.qm-tips-body :global(a) {
		color: inherit;
		text-decoration: underline;
	}
	/* Forced colours drop the plane, so the drawer's edge takes the one `main` draws
	 there and `main`'s own bottom edge is the seam. */
	@media (forced-colors: active) {
		.qm-tips {
			border-color: CanvasText;
		}
		.qm-tips-btn:disabled {
			color: GrayText;
		}
	}
</style>
