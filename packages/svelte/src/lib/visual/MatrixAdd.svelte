<!--
 An open matrix's add box: a plain text input. Enter adds
 what was typed, trimmed, and clears the box, and so does the focus leaving it: words
 typed there are an item, not a draft a click elsewhere discards. Escape clears it
 unadded. It is the list's last line, its words where the items' titles start.
-->
<script lang="ts">
	import { wording } from './strings.js';
	import './controls.css';

	const t = wording();

	interface Props {
		id: string;
		/** The input's accessible name. */
		label: string;
		/** Add an item titled `title`, never empty. `land` is off where the focus has
		 *  already gone elsewhere and stays there. */
		onAdd: (title: string, land: boolean) => void;
	}
	let { id, label, onAdd }: Props = $props();

	let typed = $state('');
	let inputEl = $state<HTMLInputElement | undefined>();

	export function focus(): void {
		inputEl?.focus();
	}

	function take(land: boolean): void {
		const title = typed.trim();
		typed = '';
		if (title) onAdd(title, land);
	}
	function onkeydown(e: KeyboardEvent): void {
		if (e.isComposing) return;
		if (e.key === 'Enter' && typed.trim()) {
			e.preventDefault();
			take(true);
		} else if (e.key === 'Escape' && typed) {
			e.preventDefault();
			e.stopPropagation();
			typed = '';
		}
	}
</script>

<div class="qm-matrix-add">
	<input
		bind:this={inputEl}
		bind:value={typed}
		{id}
		class="qm-input qm-focus-ring"
		type="text"
		dir="auto"
		autocomplete="off"
		aria-label={label}
		placeholder={t.strings.arrayStanding}
		{onkeydown}
		onblur={() => inputEl?.isConnected && take(false)}
	/>
</div>

<style>
	/* The last line of the matrix's box and none of its own, its words past the room a tick
	 takes above. */
	.qm-matrix-add .qm-input {
		min-width: 0;
		padding-inline-start: calc(var(--_qm-space-3) + var(--_qm-glyph-control) + var(--_qm-space-2));
		background: transparent;
	}
	.qm-matrix-add .qm-input:not(:focus) {
		box-shadow: none;
	}
</style>
