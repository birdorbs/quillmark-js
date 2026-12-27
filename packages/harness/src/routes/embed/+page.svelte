<!--
  The shell in a page (THEMING §"In a page"): the head, the split and the strip on a
  `.qm-embed`, in the site's own column. Reached by its address alone (README §Routes).
  `?width=<css length>` sets the column, since the embed answers to its box and not to the
  window. `?tabs` puts tabs and a picker in the head, as quillmark.dev's front page does.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import type { Document, Quill } from '@quillmark/wasm';
	import type { DocPath, EditorChange, PreviewSession, Workspace } from '@quillmark/svelte';
	import { DEFAULT_FIXTURE, fixtureNames, fixtureQuill } from '../fixture';
	import { memoryStore } from '../attachments';

	type Surfaces = typeof import('@quillmark/svelte');

	let surfaces = $state.raw<Surfaces | undefined>();
	let ws = $state.raw<Workspace<PreviewSession> | undefined>();
	let now = $state.raw<Workspace<PreviewSession>['state'] | undefined>();
	let editor = $state.raw<ReturnType<Surfaces['VisualEditor']>>();
	let preview = $state.raw<ReturnType<Surfaces['Preview']>>();
	let marked = $state.raw<DocPath[]>([]);
	let failed = $state('');
	let shown = $state<1 | 2>(2);
	let formats = $state<HTMLElement>();
	const VIEWS = ['Editor', 'Markdown', 'JSON'] as const;
	let view = $state<(typeof VIEWS)[number]>('Editor');
	let text = $state('');
	let names = $state.raw<string[]>([]);
	/** The Preview tab's width, which is none while both panes show. */
	let previewTab = $state(0);
	const paged = $derived(previewTab > 0 && shown === 2);
	const asked = page.url.searchParams.get('quill') ?? DEFAULT_FIXTURE;
	const tabbed = page.url.searchParams.has('tabs');
	const attachments = memoryStore();

	const refused = $derived(failed || now?.refused[0]?.message);

	onMount(() => {
		let gone = false;
		let doc: Document | undefined;
		(async () => {
			const [{ Engine }, loaded] = await Promise.all([
				import('@quillmark/wasm'),
				import('@quillmark/svelte')
			]);
			await loaded.init();
			const quill: Quill = await fixtureQuill(asked);
			names = await fixtureNames();
			if (gone) return;
			doc = quill.exampleDocument() ?? quill.seedDocument();
			surfaces = loaded;
			ws = loaded.createWorkspace<PreviewSession>({
				engine: new Engine(),
				quill,
				doc,
				attachments,
				editor: () => editor,
				preview: () => preview,
				onState: (next) => (now = next)
			});
			now = ws.state;
		})().catch((err: unknown) => (failed = err instanceof Error ? err.message : String(err)));
		return () => {
			gone = true;
			const held = ws;
			ws = undefined;
			void held?.dispose(tick).then(() => doc?.free());
		};
	});

	async function pick(at: Parameters<Workspace<PreviewSession>['preview']['onPick']>[0]) {
		view = 'Editor';
		shown = 1;
		await tick();
		ws?.preview.onPick(at);
	}

	/** The text views are read, not written: the harness shows the head, not a second editor. */
	function show(next: (typeof VIEWS)[number]): void {
		view = next;
		shown = 1;
		if (!ws || next === 'Editor') return;
		text =
			next === 'Markdown'
				? ws.doc.toMarkdown()
				: JSON.stringify(ws.quill.toAuthoring(ws.doc), null, 2);
	}

	/** Each quill is an open of its own. */
	function open(name: string): void {
		const to = new URL(location.href);
		to.searchParams.set('quill', name);
		location.assign(to);
	}

	function change(event: EditorChange): void {
		failed = '';
		ws?.editor.onChange(event);
	}

	async function download(format: 'pdf' | 'docx'): Promise<void> {
		if (formats?.matches(':popover-open')) formats.hidePopover();
		try {
			const file = await ws?.render(format);
			if (!file) return;
			const href = URL.createObjectURL(
				new Blob([new Uint8Array(file.bytes)], { type: file.mimeType })
			);
			Object.assign(document.createElement('a'), { href, download: `example.${format}` }).click();
			URL.revokeObjectURL(href);
		} catch (err) {
			failed = err instanceof Error ? err.message : String(err);
		}
	}

	/** On the page and not the screen, so the menu scrolls with its caret. */
	function place(event: ToggleEvent): void {
		const at = formats?.previousElementSibling?.getBoundingClientRect();
		if (event.newState !== 'open' || !formats || !at) return;
		formats.style.insetBlockStart = `${at.bottom + window.scrollY}px`;
		formats.style.insetInlineEnd = `${document.documentElement.clientWidth - at.right}px`;
	}
</script>

<svelte:head><title>Embed · Quillmark harness</title></svelte:head>

<main class="pg-width page" style:max-inline-size={page.url.searchParams.get('width')}>
	<div class="qm-embed">
		<header class="qm-bar qm-head">
			{#if tabbed}
				<div class="qm-tabs" role="group" aria-label="View">
					{#each VIEWS as name (name)}
						<button type="button" aria-pressed={!paged && view === name} onclick={() => show(name)}
							>{name}</button
						>
					{/each}
					<button
						class="qm-switch"
						type="button"
						bind:offsetWidth={previewTab}
						aria-pressed={paged}
						onclick={() => (shown = 2)}>Preview</button
					>
				</div>
				<select
					class="qm-control qm-pick"
					aria-label="Quill"
					value={asked}
					onchange={(e) => open(e.currentTarget.value)}
				>
					{#each names as name (name)}<option>{name}</option>{/each}
				</select>
			{:else}
				<div class="qm-switch">
					<button
						class="qm-flip"
						type="button"
						role="switch"
						aria-label="Preview"
						aria-checked={shown === 2}
						onclick={() => (shown = shown === 2 ? 1 : 2)}
					>
						<span class="qm-flip-thumb"></span>
						<span class="qm-flip-cell">
							<svg viewBox="0 0 24 24" aria-hidden="true"
								><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4zM14.5 5.5l3 3" /></svg
							>
						</span>
						<span class="qm-flip-cell">
							<svg viewBox="0 0 24 24" aria-hidden="true"
								><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle
									cx="12"
									cy="12"
									r="3"
								/></svg
							>
						</span>
					</button>
				</div>
			{/if}
			<div class="qm-verbs">
				<div class="qm-pair">
					<button
						class="qm-control qm-lead"
						type="button"
						disabled={!now?.session}
						onclick={() => download('pdf')}>Download PDF</button
					>
					{#if now?.formats.includes('docx')}
						<button
							class="qm-control qm-lead qm-caret"
							type="button"
							popovertarget="formats"
							aria-label="More formats"
						>
							<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
						</button>
						<div
							class="qm-dropdown"
							id="formats"
							popover="auto"
							bind:this={formats}
							onbeforetoggle={place}
						>
							<button class="qm-control" type="button" onclick={() => download('docx')}
								>Download Word</button
							>
						</div>
					{/if}
				</div>
			</div>
		</header>
		<div class="qm-split qm-seam" data-qm-show={shown}>
			<section aria-label="Editor">
				{#if view !== 'Editor'}
					<pre class="qm-readout text">{text}</pre>
				{/if}
				{#if surfaces && ws && now}
					<surfaces.VisualEditor
						bind:this={editor}
						class={view === 'Editor' ? 'qm-pane' : 'qm-pane away'}
						doc={ws.doc}
						quill={ws.quill}
						diagnostics={now.diagnostics}
						{attachments}
						{...ws.editor}
						onChange={change}
						onFieldErrors={(fields) => (marked = fields)}
					/>
				{/if}
			</section>
			<section class="qm-sheet" aria-label="Preview">
				<div role="status">
					{#if marked[0]}
						<p class="qm-strip">
							<button
								type="button"
								onclick={async () => {
									shown = 1;
									await tick();
									void editor?.focusField(marked[0]!);
								}}
								>{marked.length === 1
									? '1 field needs fixing'
									: `${marked.length} fields need fixing`}</button
							>
						</p>
					{:else if refused}
						<p class="qm-strip">
							<span>Couldn’t update the preview</span>
							<span class="qm-status">{refused}</span>
						</p>
					{/if}
				</div>
				{#if surfaces && ws && now?.session}
					<surfaces.Preview
						bind:this={preview}
						session={now.session}
						{...ws.preview}
						onPick={pick}
					/>
				{/if}
			</section>
		</div>
	</div>
</main>

<style>
	.text {
		block-size: 100%;
		border: 0;
		border-radius: 0;
		overflow: auto;
	}

	.page :global(.away) {
		display: none;
	}

	.qm-dropdown {
		position: absolute;
	}

	.page {
		padding-block: var(--qmh-space-4);
	}
</style>
