<script lang="ts">
	import { init, VisualEditor } from '@quillmark/svelte';
	import reportQuill from './report.yaml?raw';
	import reportText from './report.md?raw';
	import memoQuill from './memo.yaml?raw';
	import memoText from './memo.md?raw';

	const DOCS = [
		{ id: 'report', label: 'Report', name: 'Harbor Point draft (2)', titleFields: { main: 'title' }, yaml: reportQuill, md: reportText },
		{ id: 'memo', label: 'Memo', name: 'Records review memo', titleFields: {}, yaml: memoQuill, md: memoText }
	];
	let at = $state(0);
	let names = $state(DOCS.map((d) => d.name));
	let open = $state.raw<{ doc: any; quill: any }[]>([]);
	let failed = $state('');

	(async () => {
		const { Quill } = await init();
		const utf8 = new TextEncoder();
		open = DOCS.map(({ yaml, md }) => {
			const quill = Quill.fromTree(
				new Map([
					['Quill.yaml', utf8.encode(yaml)],
					['plate.typ', utf8.encode('')]
				])
			);
			return { quill, doc: quill.parse(md) };
		});
	})().catch((e) => {
		console.error(e);
		failed = 'The editor could not load. Reload the page to try again.';
	});
</script>

<header>
	<input
		id="name"
		aria-label="Document name"
		bind:value={names[at]}
		onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
		onblur={() => (names[at] = names[at].trim() || 'Untitled document')}
	/>
	<div class="switch" role="group" aria-label="Sample document">
		{#each DOCS as d, i (d.id)}
			<button type="button" aria-pressed={at === i} onclick={() => (at = i)}>{d.label}</button>
		{/each}
	</div>
</header>
<main>
	{#if failed}<p class="status">{failed}</p>
	{:else if !open.length}<p class="status">Opening the editor…</p>
	{:else}
		{#key at}
			<VisualEditor
				doc={open[at].doc}
				quill={open[at].quill}
				titleFields={DOCS[at].titleFields}
				class="qm-pane"
			/>
		{/key}
	{/if}
</main>

<style>
	:global(:root) {
		color-scheme: light dark;
		--ink: light-dark(#1c1c1c, #d7dadc);
		--quiet: light-dark(#5f6368, #9a9fa4);
		--line: light-dark(#dedede, #3a3a3d);
		--bar: light-dark(#f6f6f6, #1b1b1d);
		--on: light-dark(#fff, #57575c);
		--qm-font: 'Inter', system-ui, sans-serif;
		--qm-font-paper-size: 0.875rem;
	}
	:global(:root[data-theme='light']) {
		color-scheme: light;
	}
	:global(:root[data-theme='dark']) {
		color-scheme: dark;
	}
	@media (pointer: coarse) {
		:global(:root) {
			--qm-font-paper-size: 1rem;
		}
	}
	:global(html),
	:global(body),
	:global(#app) {
		height: 100%;
		margin: 0;
	}
	:global(#app) {
		display: flex;
		flex-direction: column;
		font: 0.875rem/1.4 var(--qm-font);
		color: var(--ink);
		background: var(--bar);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.25rem 0.75rem;
		border-bottom: 1px solid var(--line);
	}
	#name {
		flex: 1;
		min-width: 0;
		height: 2.5rem;
		padding: 0 0.25rem;
		font: 500 0.875rem var(--qm-font);
		color: inherit;
		background: none;
		border: 0;
		border-radius: 4px;
		text-overflow: ellipsis;
	}
	@media (pointer: coarse) {
		#name {
			font-size: 1rem;
		}
	}
	.switch {
		display: flex;
		flex: none;
		padding: 2px;
		border-radius: 8px;
		background: var(--line);
	}
	.switch button {
		min-height: 2.25rem;
		padding: 0 0.75rem;
		font: inherit;
		color: var(--quiet);
		background: none;
		border: 0;
		border-radius: 6px;
		cursor: pointer;
	}
	.switch button[aria-pressed='true'] {
		color: var(--ink);
		background: var(--on);
	}
	main {
		flex: 1;
		min-height: 0;
	}
	main > :global(.qm-pane) {
		height: 100%;
	}
	.status {
		padding: 2rem 1rem;
		color: var(--quiet);
	}
</style>
