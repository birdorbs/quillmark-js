<!--
 The review bar: the two steps between open changes, the current one's place among them, and
 the two answers to the whole list. With one change open there is nowhere to step, so the
 steps go. Where every open change meets the reader's own writing, Accept all would take none,
 and the place gives way to the reason. The editor draws it and runs it, in a box the host names
 (`reviewBar`), so a host's chrome holds the bar and writes none of it. It stands only while a
 change is open, and carries `data-qm-root` so the theme reaches it outside the editor's own
 root.

 A press on it keeps the focus where it is, as a press on the answer card does: a step moves
 neither the focus nor the caret, and ⌘Z in the editor takes a batch back.
-->
<script lang="ts">
	import { REVIEW_KEYS } from '../core/codec/index.js';
	import { keycap, keyshortcut, wording } from './strings.js';
	import Icon from './icons/Icon.svelte';
	import './controls.css';

	interface Props {
		/** The box the bar stands in. */
		host: HTMLElement;
		/** Which of the open changes, from 1, is the current one; 0 for none. */
		at: number;
		/** How many changes are open. */
		of: number;
		/** Accept all would take nothing: every open change meets the reader's own writing. */
		idle: boolean;
		/** The host's words after the count. */
		note?: string;
		onStep(dir: 1 | -1): void;
		onAll(action: 'accept' | 'dismiss'): void;
	}
	let { host, at, of, idle, note, onStep, onAll }: Props = $props();

	const t = wording();

	/** Move the bar from where the editor rendered it into the host's box. The holder stays, so
	 *  what the editor takes away on unmount is a node still where it put it. */
	function stand(holder: HTMLElement) {
		const bar = holder.firstElementChild!;
		host.append(bar);
		return () => bar.remove();
	}
</script>

<div hidden {@attach stand}>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div
		class="qm-review-bar"
		data-qm-root
		role="group"
		aria-label={t.strings.reviewBar}
		onmousedown={(e) => e.preventDefault()}
	>
		{#if of > 1}
			<div class="qm-review-bar-steps">
				<button
					type="button"
					class="qm-icon-btn qm-focus-ring"
					aria-label={t.strings.reviewPrevious}
					title={t.strings.reviewPrevious}
					aria-keyshortcuts={keyshortcut(REVIEW_KEYS.previous)}
					onclick={() => onStep(-1)}><Icon name="chevron-up" /></button
				>
				<button
					type="button"
					class="qm-icon-btn qm-focus-ring"
					aria-label={t.strings.reviewNext}
					title={t.strings.reviewNext}
					aria-keyshortcuts={keyshortcut(REVIEW_KEYS.next)}
					onclick={() => onStep(1)}><Icon name="chevron-down" /></button
				>
			</div>
		{/if}
		<span class="qm-review-bar-count" role="status"
			>{idle ? t.strings.reviewEdited(of) : t.strings.reviewCount(at, of)}{#if note}
				· {note}{/if}</span
		>
		<button type="button" class="qm-review-bar-all qm-focus-ring" onclick={() => onAll('dismiss')}
			>{t.strings.reviewRejectAll}</button
		>
		<button
			type="button"
			class="qm-review-bar-all qm-review-bar-accept qm-focus-ring"
			disabled={idle}
			title={keycap(REVIEW_KEYS.acceptAll)}
			aria-keyshortcuts={keyshortcut(REVIEW_KEYS.acceptAll)}
			onclick={() => onAll('accept')}>{t.strings.reviewAcceptAll}</button
		>
	</div>
</div>

<style>
	/* One line from edge to edge of the box it is given: the steps and the place at its start,
	   the two answers to the whole list at its end, each a word with no box of its own. */
	.qm-review-bar {
		display: flex;
		align-items: center;
		gap: var(--_qm-space-half);
		min-width: 0;
		font-family: var(--_qm-font);
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-tight);
		color: var(--_qm-ink);
	}
	.qm-review-bar-count {
		margin-inline: var(--_qm-space) auto;
		color: var(--_qm-ink-label);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		min-width: 0;
	}
	.qm-review-bar-count:first-child {
		margin-inline-start: var(--_qm-space-2);
	}
	button {
		display: inline-flex;
		align-items: center;
		min-height: var(--_qm-tap-min);
		border: none;
		border-radius: var(--_qm-radius-inner);
		background: transparent;
		font: inherit;
		font-weight: var(--_qm-weight-mid);
		color: var(--_qm-ink-label);
		white-space: nowrap;
		cursor: pointer;
		transition: background-color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-icon-btn {
		min-width: var(--_qm-tap-min);
		padding: 0;
	}
	.qm-review-bar-steps {
		display: flex;
		flex: none;
	}
	/* Under a finger each arrow keeps the whole target, so its glyph stands at the edge the two
	   share and the room left over is outside the pair. */
	@media (pointer: coarse) {
		.qm-review-bar-steps > :first-child {
			justify-content: flex-end;
		}
		.qm-review-bar-steps > :last-child {
			justify-content: flex-start;
		}
		.qm-review-bar-steps :global(svg) {
			margin-inline: var(--_qm-space-half);
		}
	}
	/* The overhang gives back the target's room at the bar's start and before the count, so the
	   pair stands near both. The pair is over the count, whose box takes no press. */
	@media (pointer: coarse) {
		.qm-review-bar {
			--_qm-glyph-control: 18px;
		}
		.qm-review-bar-steps {
			position: relative;
			margin-inline: calc((var(--_qm-glyph-control) - var(--_qm-tap-min)) / 2);
		}
	}
	.qm-review-bar-all {
		padding: var(--_qm-space-half) var(--_qm-space-2);
	}
	.qm-review-bar-accept {
		color: var(--_qm-ink);
	}
	button:hover:not(:disabled) {
		background: var(--_qm-surface-hover);
		color: var(--_qm-ink);
	}
	button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	@media (forced-colors: active) {
		.qm-review-bar-all {
			border: var(--_qm-border-width) solid ButtonText;
		}
	}
</style>
