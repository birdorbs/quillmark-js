<!--
 The standing undo offer: what was removed, and the button that puts it back. The live region it is
 announced from is the caller's, which holds it empty between offers.
-->
<script lang="ts">
	import './controls.css';
	import type { StructuralUndo } from './undo.svelte.js';
	import { wording } from './strings.js';

	let { undo }: { undo: StructuralUndo } = $props();
	const t = wording();
</script>

{#if undo.current}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<!-- The handlers hold the lapse while the toast is in use and add no interaction. -->
	<div
		class="qm-toast"
		onpointerenter={() => undo.pause()}
		onpointerleave={() => undo.resume()}
		onfocusin={() => undo.pause()}
		onfocusout={() => undo.resume()}
	>
		<span class="qm-toast-notice">{undo.current.notice}</span>
		<button
			type="button"
			class="qm-toast-action qm-chip qm-focus-ring"
			aria-keyshortcuts="Meta+Z Control+Z"
			onclick={() => undo.take()}>{t.strings.undoAction}</button
		>
	</div>
{/if}

<style>
	.qm-toast {
		display: flex;
		align-items: center;
		gap: var(--_qm-space-3);
		padding: var(--_qm-space) var(--_qm-space) var(--_qm-space) var(--_qm-space-3);
		border: var(--_qm-border-width) solid var(--_qm-border);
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
