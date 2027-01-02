<!--
 The six dots beside a row of a list: a drag moves the row, and a press opens its menu
 (`core/linemenu.ts`). Out of the tab order: the row's keys move it and remove it from wherever
 the focus is in it.
-->
<script lang="ts">
	import Icon from './icons/Icon.svelte';
	import type { RowDrag } from './rowdrag.svelte.js';
	import { keycap, wording } from './strings.js';

	interface Props {
		el?: HTMLElement;
		drag: RowDrag;
		/** The row it is for, as `drag` counts them. */
		k: number;
		label: string;
		/** The row has somewhere to go. */
		movable: boolean;
		/** The row's menu is up. */
		open: boolean;
		/** Where the row stands in the box the handle is placed in. */
		top?: number;
		onpress: () => void;
		/** A press became a drag. */
		onlift: () => void;
	}
	let {
		el = $bindable(),
		drag,
		k,
		label,
		movable,
		open,
		top = 0,
		onpress,
		onlift
	}: Props = $props();
	const t = wording();
</script>

<button
	type="button"
	class={['qm-line-handle', { lifted: drag.lifted(k), open }]}
	tabindex="-1"
	aria-haspopup="true"
	aria-label={label}
	data-qm-tip={movable ? t.strings.arrayMove : undefined}
	data-qm-tip-keys={movable ? keycap('Alt-↑/↓') : undefined}
	style:inset-block-start={`${top}px`}
	bind:this={el}
	onmousedown={(e) => e.preventDefault()}
	onpointerdown={(e) => {
		if (movable) drag.down(e, k);
	}}
	onpointermove={(e) => {
		drag.move(e);
		if (drag.lifted(k)) onlift();
	}}
	onpointerup={drag.up}
	onpointercancel={drag.up}
	onlostpointercapture={drag.up}
	onclick={onpress}><Icon name="grip-vertical" /></button
>

<style>
	/* The handle: six dots just clear of the box, beside the first line of the row it is for, as
	 a grip stands beside its line in a text's table (prose.css §"The grips"). An open section's
	 line leaves it less room (`Card.svelte` §`.qm-group-panel-inner`). A finger's target reaches
	 on over the row's own pad. */
	.qm-line-handle {
		position: absolute;
		inset-inline-end: 100%;
		z-index: 4;
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--_handle-room, var(--_qm-space-4));
		height: max(var(--_qm-box-line), var(--_qm-tap-min));
		padding: 0;
		border: none;
		background: none;
		color: var(--_qm-ink-label);
		cursor: grab;
		touch-action: none;
		-webkit-touch-callout: none;
	}
	.qm-line-handle:is(.open, .lifted) {
		color: var(--_qm-accent);
	}
	.qm-line-handle.lifted {
		cursor: grabbing;
	}
	.qm-line-handle > :global(svg) {
		flex: none;
		width: var(--_qm-glyph-control);
		height: var(--_qm-glyph-control);
	}
	@media (pointer: coarse) {
		.qm-line-handle > :global(svg) {
			width: var(--_qm-space-4);
			height: var(--_qm-space-4);
		}
		.qm-line-handle::before {
			content: '';
			position: absolute;
			inset-block: 0;
			inset-inline: calc(-1 * var(--_qm-space-2)) calc(-1 * var(--_qm-space-3));
		}
	}
</style>
