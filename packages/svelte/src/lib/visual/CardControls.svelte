<!--
  Card controls, composable cards only.
  On the title's first line, at its end: a move-up/move-down arrow pair (each inert at its
  edge), then delete, each named for the card it acts on, at every width.
  A move button at its edge is inert by `aria-disabled` and out
  of the tab order, not `disabled`: a move that reaches the edge under the focus then keeps
  the focus on the button pressed, where a disabled one drops it to the page. A card alone has
  nowhere to move, so it has the delete by itself.
  Reorder is buttons, not drag. All are chips (controls.css): fill arrives
  on hover, and delete rests at the label ink beside them.
-->
<script lang="ts">
	import { wording } from './strings.js';

	// The surface's words, ambient from the editor root; the package's English
	// off-tree, so this component renders standalone too.
	const t = wording();
	import Icon from './icons/Icon.svelte';
	import './controls.css';

	interface Props {
		isFirst: boolean;
		isLast: boolean;
		/** The title the card's header shows, which the controls' names carry. */
		name: string;
		onMoveUp: (e: MouseEvent) => void;
		onMoveDown: (e: MouseEvent) => void;
		/** `pressed`: by a pointer, not a key. */
		onDelete: (pressed: boolean) => void;
	}
	let { isFirst, isLast, name, onMoveUp, onMoveDown, onDelete }: Props = $props();

	const sole = $derived(isFirst && isLast);
</script>

<div class="qm-card-controls">
	{#if !sole}<div class="qm-card-reorder qm-arrow-pair">
			<button
				type="button"
				class="qm-chip qm-focus-ring"
				data-qm-tip={isFirst ? undefined : t.strings.cardMoveUp}
				aria-label={t.strings.cardAction(t.strings.cardMoveUp, name)}
				aria-disabled={isFirst || undefined}
				tabindex={isFirst ? -1 : undefined}
				onclick={(e) => isFirst || onMoveUp(e)}><Icon name="arrow-up" /></button
			>
			<button
				type="button"
				class="qm-chip qm-focus-ring"
				data-qm-tip={isLast ? undefined : t.strings.cardMoveDown}
				aria-label={t.strings.cardAction(t.strings.cardMoveDown, name)}
				aria-disabled={isLast || undefined}
				tabindex={isLast ? -1 : undefined}
				onclick={(e) => isLast || onMoveDown(e)}><Icon name="arrow-down" /></button
			>
		</div>{/if}
	<button
		type="button"
		class="qm-chip qm-card-delete qm-focus-ring"
		data-qm-tip={t.strings.cardDelete}
		aria-label={t.strings.cardAction(t.strings.cardDelete, name)}
		onclick={(e) => onDelete(e.detail > 0)}><Icon name="trash-2" /></button
	>
</div>

<style>
	.qm-card-controls {
		display: flex;
		align-items: center;
	}
	/* Squares: the chip's inline pad is for a label. Width and height are one rung
	 so the hover fill is a square. */
	.qm-card-controls button {
		width: var(--_qm-tap-min);
		height: var(--_qm-tap-min);
		padding: 0;
	}
	/* The page at rest is its text: the glyphs come up with the card under the pointer or holding
	 the focus, and where no pointer rests with the card last tapped into. The glyph fades and
	 never the button, which a tap has to reach under a hover. A tap with no hover to bring the
	 glyphs up goes through to the title, so none moves or deletes a card unseen. A move with nowhere to go draws none, and
	 raises no tip over the blank it leaves. */
	.qm-card-controls :global(svg) {
		transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	@media (hover: hover) {
		:global(.qm-card:not(:hover, :focus-within)) .qm-card-controls :global(svg) {
			opacity: 0;
		}
	}
	@media (hover: none) {
		:global(.qm-card-slot:not(.qm-current)) .qm-card-controls {
			pointer-events: none;
		}
		:global(.qm-card-slot:not(.qm-current)) .qm-card-controls :global(svg) {
			opacity: 0;
		}
	}
	.qm-card-controls button[aria-disabled]:not(:focus-visible) :global(svg) {
		opacity: 0;
	}
	/* The delete rests at the chip's label ink, as an array row's and a matrix member's
	 remove do, and under the pointer or the focus takes their danger ink over
	 the chip's hover fill. */
	.qm-card-delete:hover,
	.qm-card-delete:focus-visible {
		background: var(--_qm-surface-hover);
		color: var(--_qm-danger);
	}
</style>
