<!--
 A `bibliography` field: the text of a `.bib` file, in a box that takes a paste, a file dropped
 on it, or one chosen from the disk. A file's text goes after what the box holds, so a second
 one adds to the first; the count says how many works the text gives the `@` menu
 (`codec/bibtex.ts`), and never whether a render will take them.
-->
<script lang="ts">
	import './controls.css';
	import { bibEntries } from '../core/codec/index.js';
	import TextField from './TextField.svelte';
	import { wording } from './strings.js';

	interface Props {
		value: string | undefined;
		/** The resolved `default:` where it prints: the text an unset field holds. */
		fallback?: string;
		/** `<label for>` target. */
		id?: string;
		/** The parked `description` (FieldLabel): announced after the name. */
		describedBy?: string;
		onCommit: (v: string | undefined) => void;
	}
	let { value, fallback, id, describedBy, onCommit }: Props = $props();

	const t = wording();
	const held = $derived(value ?? fallback ?? '');
	const count = $derived(bibEntries(held).length);

	let fileEl: HTMLInputElement | undefined = $state();
	let over = $state(false);

	async function add(files: Iterable<File>): Promise<void> {
		const texts = await Promise.all(
			[...files].filter((f) => /\.bib$/i.test(f.name)).map((f) => f.text())
		);
		const added = texts.map((text) => text.replace(/\r\n?/g, '\n').trim()).filter(Boolean);
		if (added.length) onCommit([held.trimEnd(), ...added].filter(Boolean).join('\n\n') + '\n');
	}
	async function chosen(e: Event & { currentTarget: HTMLInputElement }): Promise<void> {
		const files = [...(e.currentTarget.files ?? [])];
		e.currentTarget.value = '';
		await add(files);
	}

	const carries = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');
	/** Taken ahead of the editor's own refusal of a dropped file. */
	function dragged(e: DragEvent): void {
		if (!carries(e)) return;
		e.preventDefault();
		e.stopPropagation();
		e.dataTransfer!.dropEffect = 'copy';
		over = true;
	}
	function dropped(e: DragEvent): void {
		if (!carries(e)) return;
		e.preventDefault();
		e.stopPropagation();
		over = false;
		void add(e.dataTransfer!.files);
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class={['qm-bibliography', { over }]}
	ondragover={dragged}
	ondragleave={() => (over = false)}
	ondrop={dropped}
>
	<TextField
		multiline
		{value}
		{fallback}
		placeholder={t.strings.bibliographyGhost}
		{id}
		{describedBy}
		{onCommit}
	/>
	<div class="qm-bibliography-foot">
		<input
			bind:this={fileEl}
			class="qm-bibliography-file"
			type="file"
			tabindex="-1"
			accept=".bib"
			multiple
			aria-label={t.strings.bibliographyAdd}
			onchange={chosen}
		/>
		<button type="button" class="qm-chip" onclick={() => fileEl?.click()}>
			{t.strings.bibliographyAdd}
		</button>
		<span class="qm-bibliography-count" aria-live="polite">
			{#if count}{t.strings.bibliographyCount(count)}{/if}
		</span>
	</div>
</div>

<style>
	.qm-bibliography {
		display: grid;
		gap: var(--_qm-space);
	}
	.qm-bibliography :global(textarea) {
		font-family: var(--_qm-font-mono);
		font-size: var(--_qm-text-label);
	}
	.qm-bibliography.over :global(textarea) {
		outline: var(--_qm-ring);
	}
	.qm-bibliography-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.qm-bibliography-count {
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
	.qm-bibliography-file {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
