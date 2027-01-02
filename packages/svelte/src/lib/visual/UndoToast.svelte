<!--
 What a removal says: what went, and the button that puts it back. The live region it is announced
 from is the caller's, which holds it empty between removals.
-->
<script lang="ts">
	import './controls.css';
	import type { RemovalNotice } from './undo.svelte.js';
	import { wording } from './strings.js';

	let { notice }: { notice: RemovalNotice } = $props();
	const t = wording();
</script>

{#if notice.current}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<!-- The handlers hold the lapse while the toast is in use and add no interaction. -->
	<div
		class="qm-toast"
		onpointerenter={() => notice.pause()}
		onpointerleave={() => notice.resume()}
		onfocusin={() => notice.pause()}
		onfocusout={() => notice.resume()}
	>
		<span class="qm-toast-notice">{notice.current.text}</span>
		<button
			type="button"
			class="qm-toast-action qm-chip qm-focus-ring"
			aria-keyshortcuts="Meta+Z Control+Z"
			onclick={() => notice.undo()}>{t.strings.undoAction}</button
		>
	</div>
{/if}

<style>
	.qm-toast {
		display: flex;
		align-items: center;
		gap: var(--_qm-space-3);
		padding: var(--_qm-space) var(--_qm-space) var(--_qm-space) var(--_qm-space-3);
		border: var(--_qm-border-width) solid var(--_qm-border-raised);
		border-radius: var(--_qm-radius-pill);
		background: var(--_qm-surface-raised);
		box-shadow: var(--_qm-lift);
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink);
		pointer-events: auto;
	}
	/* A chip (controls.css), in the toast's own corner. It stands at the ink and the chrome's
	   weight where a chip rests at the label rung: it is the one action here, and the notice
	   beside it is at the ink, so a rung under that would set the action quieter than the
	   sentence it acts on. */
	.qm-toast-action {
		border-radius: var(--_qm-radius-pill);
		font-weight: var(--_qm-weight-mid);
		color: var(--_qm-ink);
	}
</style>
