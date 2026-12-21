<!--
  Edit beside Fill, on one workspace, as the app lays a form: the editor on the left, folded
  away until the reader opens it, and the page on the right as the place a reader answers, with
  the schema's own controls for what a box cannot hold. The workspace takes Fill as its preview, compiles
  what either surface writes, and each surface re-reads what the other wrote. `?solo` mounts Fill
  alone, compiling its own session; the buttons under it are Fill's own undo, for a reader with
  no keyboard. Reached by its address (README §Routes).
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import type { Document, LiveSession, Quill } from '@quillmark/wasm';
	import type { DocPath, Landing, Workspace, WorkspaceState } from '@quillmark/svelte';
	import { fixtureQuill } from '../fixture';

	type Surfaces = typeof import('@quillmark/svelte');

	const name = page.url.searchParams.get('quill') ?? 'sample_form';
	const solo = page.url.searchParams.has('solo');

	let surfaces = $state.raw<Surfaces>();
	let quill = $state.raw<Quill>();
	let doc = $state.raw<Document>();
	let ws = $state.raw<Workspace>();
	let now = $state.raw<WorkspaceState>();
	let own = $state.raw<LiveSession>();
	let error = $state<string>();
	let writes = $state(0);
	let can = $state.raw({ undo: false, redo: false });
	let folded = $state(true);

	let editor = $state.raw<ReturnType<Surfaces['VisualEditor']>>();
	let fill = $state.raw<ReturnType<Surfaces['Fill']>>();

	const session = $derived(solo ? own : now?.session);

	function onPick(at: Landing): void {
		folded = false;
		ws?.preview.onPick(at);
	}

	function onWrite(field: DocPath): void {
		writes++;
		editor?.refresh();
		editor?.applyExternal(field);
		ws?.wrote();
	}

	onMount(() => {
		let gone = false;
		let opened: Document | undefined;
		(async () => {
			try {
				const [{ Engine }, loaded] = await Promise.all([
					import('@quillmark/wasm'),
					import('@quillmark/svelte')
				]);
				await loaded.init();
				const q = await fixtureQuill(name);
				if (gone) return;
				opened = q.exampleDocument() ?? q.seedDocument();
				surfaces = loaded;
				quill = q;
				doc = opened;
				const engine = new Engine();
				if (solo) {
					own = await engine.open(q, opened);
					return;
				}
				ws = loaded.createWorkspace({
					engine,
					quill: q,
					doc: opened,
					editor: () => editor,
					preview: () => fill,
					onState: (next) => (now = next)
				});
				now = ws.state;
			} catch (e) {
				error = e instanceof Error ? e.message : String(e);
			}
		})();
		return () => {
			gone = true;
			const held = opened;
			if (ws) void ws.dispose(tick).then(() => held?.free());
			else {
				own?.free();
				held?.free();
			}
		};
	});
</script>

<svelte:head><title>Fill · Quillmark playground</title></svelte:head>

<main class="pg-width fill">
	{#if error}
		<p data-testid="status" class="qm-status qm-status-error">Error: {error}</p>
	{:else if now?.status === 'refused'}
		<p data-testid="status" class="qm-status qm-status-error">{now.refused[0]?.message}</p>
	{/if}

	<div class={['split', { solo: solo || folded }]}>
		{#if !solo}
			<section class="qm-frame pane" aria-label="Edit" hidden={folded}>
				{#if surfaces && quill && doc && ws && now}
					<surfaces.VisualEditor
						bind:this={editor}
						class="qm-pane"
						{doc}
						{quill}
						diagnostics={now.diagnostics}
						{...ws.editor}
					/>
				{/if}
			</section>
		{/if}
		<section class="qm-frame pane" aria-label="Fill" data-testid="fill-pane">
			{#if surfaces && quill && doc && session}
				<surfaces.Fill
					bind:this={fill}
					{quill}
					{doc}
					{session}
					onWrite={solo ? () => writes++ : onWrite}
					settle={ws?.flush}
					onHistory={(next) => (can = next)}
					onPick={ws ? onPick : undefined}
					onError={ws?.preview.onError}
				/>
			{/if}
		</section>
	</div>
	<div class="foot">
		{#if !solo}
			<button
				class="qm-control"
				type="button"
				data-testid="fold-editor"
				aria-pressed={!folded}
				onclick={() => (folded = !folded)}>Editor</button
			>
		{/if}
		<button
			class="qm-control"
			type="button"
			data-testid="undo"
			disabled={!can.undo}
			onclick={() => fill?.undo()}>Undo</button
		>
		<button
			class="qm-control"
			type="button"
			data-testid="redo"
			disabled={!can.redo}
			onclick={() => fill?.redo()}>Redo</button
		>
		<p class="qm-readout" data-testid="writes">writes: {writes}</p>
	</div>
</main>

<style>
	.fill {
		display: flex;
		flex-direction: column;
		gap: var(--qmh-space-2);
		padding-block: var(--qmh-space-4);
	}

	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--qmh-space-4);
	}

	.split.solo {
		grid-template-columns: minmax(0, 1fr);
	}

	.pane {
		height: var(--pg-demo);
		min-width: 0;
	}

	.pane[hidden] {
		display: none;
	}

	.foot {
		display: flex;
		align-items: center;
		gap: var(--qmh-space-2);
	}

	.qm-readout {
		margin: 0;
		color: var(--qmh-ink-meta);
	}

	@media (width < 60rem) {
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
