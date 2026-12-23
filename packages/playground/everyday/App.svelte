<!--
  The flat editor over formats in daily use, in the web app's layout: documents, editor, page.
  A document reopened comes back as it was left, its sections open and its scroll where it stood.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { createWorkspace, init, Preview, VisualEditor } from '@quillmark/svelte';
	import type { Workspace, WorkspaceState } from '@quillmark/svelte';
	import { loadSuite } from '@quillmark/fonts';
	import type { Document, Engine, Quill } from '@quillmark/wasm';
	import { memoryStore } from '../src/routes/attachments';
	import {
		columnLabels,
		dropTips,
		fitLabels,
		keepOpen,
		markRows,
		numberCards,
		pressAnywhere,
		raiseTitle,
		widestChoices
	} from '../sheet/flat';
	import { invite, openNeeded, pickSamples } from '../sheet/guide';
	import { headCards } from '../sheet/cards';
	import { sizeChips } from '../sheet/sized';
	import '../sheet/flat.css';
	import '../sheet/column.css';
	import '../sheet/sized.css';
	import '../sheet/cards.css';

	/** The page's documents, each with the field that stands as its title, if it has one. */
	const DOCS = [
		['usaf_template', 'Air Force memo', 'Subject'],
		['z_heavy_memo', 'Memo with 8 indorsements', 'Subject'],
		['z_long_memo', 'Memo, 60 paragraphs', 'Subject'],
		['z_empty_memo', 'Blank memo', 'Subject'],
		['classic_resume', 'Resume', 'Name'],
		['medal_citation', 'Medal citation', 'Recipient'],
		['daf1206', 'Award nomination (1206)', 'Award'],
		['daf4392', 'Travel form (4392)', ''],
		['usaf_letter', 'Personal letter', ''],
		['usaf_envelope', 'Envelope', ''],
		['background_paper', 'Background paper', 'Title'],
		['usaf_biography', 'Biography', 'Name'],
		['z_career', 'Career plan', 'Name'],
		['z_moa', 'Agreement', 'Subject']
	] as const;
	const LOOKS = [
		['column', 'Column'],
		['chips', 'Chips'],
		['sized', 'Chips sized by format'],
		['rows', 'Rows']
	] as const;

	interface Open {
		quill: Quill;
		doc: Document;
		ws: Workspace;
	}
	interface Left {
		stored: string;
		scroll: number;
		sections: boolean[];
	}

	const asked = new URLSearchParams(location.search);
	const images = memoryStore();
	const left = new Map<string, Left>();
	const quills = new Map<string, Promise<Quill>>();
	async function read(path: string) {
		const answer = await fetch(new URL(path, document.baseURI));
		if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
		return answer.json();
	}
	function quillOf(name: string): Promise<Quill> {
		const held =
			quills.get(name) ??
			read(`quills/${name}.json`).then(
				async (files: { path: string; text?: string; base64?: string }[]) => {
					const { Quill } = await init();
					return Quill.fromTree(
						new Map(
							files.map(({ path, text, base64 }) => [
								path,
								text === undefined
									? Uint8Array.from(atob(base64 ?? ''), (c) => c.charCodeAt(0))
									: new TextEncoder().encode(text)
							])
						)
					);
				}
			);
		quills.set(name, held);
		held.catch(() => quills.delete(name));
		return held;
	}
	let wantEngine: () => void;
	const engine = new Promise<void>((go) => (wantEngine = go)).then(async (): Promise<Engine> => {
		const [fonts, { Engine }] = await Promise.all([loadSuite(), import('@quillmark/wasm')]);
		return new Engine({ fonts });
	});

	const wideEnough = matchMedia('(min-width: 48rem)');
	const themed = document.documentElement.dataset.theme;
	let dark = $state(
		themed ? themed === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
	);
	let wide = $state(wideEnough.matches);
	let view = $state<'edit' | 'page'>('edit');
	let look = $state<string>(asked.get('look') ?? 'column');
	let picked = $state<string>(asked.get('doc') ?? DOCS[0][0]);
	let share = $state(50);
	let pane = $state<HTMLElement>();
	let open = $state.raw<Open>();
	let now = $state.raw<WorkspaceState>();
	let error = $state<string>();
	let editor = $state.raw<ReturnType<typeof VisualEditor>>();
	let preview = $state.raw<ReturnType<typeof Preview>>();
	let generation = 0;
	let showing = '';

	$effect(() => {
		document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
	});
	$effect(() => {
		if (wide || view === 'page') wantEngine();
	});

	let place = $state('');
	let placed = $state(false);
	/** The block the reader stood at when the page's name took them to the top, and how far down
	 *  the pane it was: what is edited above it moves it. */
	let stood = $state.raw<{ block: Element; down: number }>();
	function rise(): void {
		if (!pane) return;
		const { top } = pane.getBoundingClientRect();
		const was = stood;
		if (was?.block.isConnected) {
			pane.scrollTop += was.block.getBoundingClientRect().top - top - was.down;
			stood = undefined;
			return;
		}
		const block = [...pane.querySelectorAll('.qm-main .qm-body-leaf .ProseMirror > *')].find(
			(el) => el.getBoundingClientRect().bottom > top + 44
		);
		pane.scrollTop = 0;
		stood = block && { block, down: 60 };
	}

	const heads = () => [...(pane?.querySelectorAll<HTMLElement>('.qm-group-header') ?? [])];

	async function show(name: string): Promise<void> {
		const mine = ++generation;
		const was = open;
		if (was)
			left.set(showing, {
				stored: was.doc.toStored(),
				scroll: pane?.scrollTop ?? 0,
				sections: heads().map((head) => head.ariaExpanded === 'true')
			});
		open = undefined;
		now = undefined;
		error = undefined;
		if (was) void was.ws.dispose(tick).then(() => was.doc.free());
		try {
			const { Document } = await init();
			const { quill: format, stored } = await read(`docs/${name}.json`);
			const quill = await quillOf(format);
			if (mine !== generation) return;
			const doc = Document.fromStored(left.get(name)?.stored ?? stored);
			const ws = createWorkspace({
				engine,
				quill,
				doc,
				attachments: images,
				editor: () => editor,
				preview: () => preview,
				onState: (next) => {
					if (mine === generation) now = next;
				}
			});
			showing = name;
			now = ws.state;
			open = { quill, doc, ws };
		} catch (e) {
			if (mine === generation) error = e instanceof Error ? e.message : String(e);
		}
	}

	$effect(() => {
		if (!pane || !open) return;
		const within = pane;
		const { quill } = open;
		const mode = look;
		const title = DOCS.find(([id]) => id === showing)?.[2] ?? '';
		const choices = widestChoices(quill.schema);
		const labels = columnLabels(quill.schema);
		const where = () => {
			const head = within.querySelector<HTMLElement>('.qm-main [data-title]');
			const top = within.getBoundingClientRect().top;
			const next = within.querySelector('.qm-card:not(.qm-main)');
			place = head?.querySelector('.ProseMirror')?.textContent || 'Top of the document';
			const past =
				(head ? head.getBoundingClientRect().bottom < top : within.scrollTop > 200) &&
				!(next && next.getBoundingClientRect().top < top + 48);
			placed = past;
			if (past) stood = undefined;
		};
		const settle = () => {
			if (title) raiseTitle(within, title);
			headCards(within, 'Title');
			markRows(within, choices);
			fitLabels(within, labels);
			if (mode === 'sized') sizeChips(within, quill.schema);
			numberCards(within);
			dropTips(within);
			invite(within, quill.schema);
			where();
		};
		let after = 0;
		const later = () => {
			clearTimeout(after);
			after = window.setTimeout(settle);
		};
		const watch = new MutationObserver(settle);
		watch.observe(within, { childList: true, characterData: true, subtree: true });
		const sized = new ResizeObserver(later);
		sized.observe(within);
		within.addEventListener('focusout', later);
		within.addEventListener('scroll', where, { passive: true });
		stood = undefined;
		settle();
		const undo = [keepOpen(within), pressAnywhere(within), pickSamples(within)];
		return () => {
			for (const stop of undo) stop();
			watch.disconnect();
			sized.disconnect();
			within.removeEventListener('focusout', later);
			within.removeEventListener('scroll', where);
			clearTimeout(after);
		};
	});
	$effect(() => {
		if (!pane || !open) return;
		const was = left.get(showing);
		if (!was) return openNeeded(pane);
		for (const [at, head] of heads().entries())
			if ((head.ariaExpanded === 'true') !== was.sections[at])
				head.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
		const within = pane;
		const until = performance.now() + 450;
		const hold = (time: number) => {
			within.scrollTop = was.scroll;
			if (time < until) requestAnimationFrame(hold);
		};
		requestAnimationFrame(hold);
	});

	function drag(event: PointerEvent): void {
		const seam = event.currentTarget as HTMLElement;
		const box = seam.parentElement!.getBoundingClientRect();
		seam.setPointerCapture(event.pointerId);
		const move = ({ clientX }: PointerEvent) =>
			(share = Math.min(70, Math.max(30, ((clientX - box.left) / box.width) * 100)));
		seam.addEventListener('pointermove', move);
		seam.addEventListener(
			'lostpointercapture',
			() => seam.removeEventListener('pointermove', move),
			{
				once: true
			}
		);
	}

	onMount(() => {
		const fit = () => (wide = wideEnough.matches);
		wideEnough.addEventListener('change', fit);
		void show(picked);
		return () => wideEnough.removeEventListener('change', fit);
	});
</script>

<div class="app">
	<nav aria-label="Documents">
		{#each DOCS as [name, title] (name)}
			<button
				aria-current={picked === name}
				onclick={() => {
					picked = name;
					void show(name);
				}}>{title}</button
			>
		{/each}
	</nav>
	<div class="work">
		<header>
			<select aria-label="Document" bind:value={picked} onchange={() => void show(picked)}>
				{#each DOCS as [name, title] (name)}<option value={name}>{title}</option>{/each}
			</select>
			<strong>{DOCS.find(([id]) => id === picked)?.[1]}</strong>
			<select aria-label="Field look" bind:value={look}>
				{#each LOOKS as [name, title] (name)}<option value={name}>{title}</option>{/each}
			</select>
			<button onclick={() => (dark = !dark)}>{dark ? 'Light' : 'Dark'}</button>
			{#if !wide}
				<button onclick={() => (view = view === 'edit' ? 'page' : 'edit')}
					>{view === 'edit' ? 'Page' : 'Edit'}</button
				>
			{/if}
		</header>
		<main style:--share="{share}%">
			<section
				bind:this={pane}
				hidden={!wide && view !== 'edit'}
				class={['edit flat stack', look === 'sized' ? 'chips sized' : look]}
				aria-label="Editor"
			>
				{#if placed}
					<div class="held">
						<button onclick={rise}>
							<span>{place}</span>
							<span aria-hidden="true">↑</span>
						</button>
					</div>
				{:else if stood !== undefined}
					<div class="held back"><button onclick={rise}>↓ Back to where you were</button></div>
				{/if}
				{#if error}
					<p class="note">This document didn't open: {error}</p>
				{:else if open && now}
					{#each [open] as held (held)}
						<VisualEditor
							bind:this={editor}
							doc={held.doc}
							quill={held.quill}
							diagnostics={now.diagnostics}
							strings={{ bodyGhost: 'Start writing…' }}
							{...held.ws.editor}
						/>
					{/each}
				{:else}
					<p class="note">Opening the editor…</p>
				{/if}
			</section>
			{#if wide}<div class="seam" onpointerdown={drag}></div>{/if}
			{#if wide || view === 'page'}
				<section
					class="paper"
					aria-label="Page"
					onclickcapture={() => {
						if (!wide) setTimeout(() => (view = 'edit'));
					}}
				>
					{#if open && now?.session}
						{#key now.session}
							<Preview bind:this={preview} session={now.session} {...open.ws.preview} />
						{/key}
					{:else if now?.status === 'refused'}
						<p class="note">{now.refused[0]?.message}</p>
					{:else}
						<p class="note">Loading the page. The first time is about 32 MB.</p>
					{/if}
				</section>
			{/if}
		</main>
	</div>
</div>

<style>
	:global(:root) {
		--qm-bg: light-dark(#fff, #272729);
		--qm-fg: light-dark(#1c1c1c, #d7dadc);
		--qm-font: 'Inter Variable', system-ui, sans-serif;
		--qm-font-paper-size: 0.875rem;
		--rule: light-dark(#e4e4e7, #3b3c3e);
	}
	:global(body) {
		margin: 0;
		background: light-dark(#f1f1f1, #151517);
		color: var(--qm-fg);
		font: 14px/1.4 var(--qm-font);
	}
	.app {
		display: flex;
		height: 100dvh;
	}
	nav {
		display: none;
		flex: 0 0 240px;
		box-sizing: border-box;
		flex-direction: column;
		padding: 56px 4px 0;
		border-inline-end: 1px solid var(--rule);
		background: light-dark(#fff, #1f1f22);
	}
	nav button {
		padding: 7px 8px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}
	nav button[aria-current='true'] {
		background: light-dark(#ececee, #333338);
		font-weight: 550;
	}
	.work {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	header {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 48px;
		box-sizing: border-box;
		padding-inline: 12px;
		border-block-end: 1px solid var(--rule);
		background: light-dark(#fff, #1f1f22);
	}
	header strong {
		display: none;
		flex: 1;
		font-weight: 550;
	}
	header :is(select, button) {
		min-width: 0;
		height: 36px;
		padding-inline: 10px;
		border: 1px solid var(--rule);
		border-radius: 8px;
		background: var(--qm-bg);
		color: inherit;
		font: inherit;
	}
	header select {
		flex: 1 1 0;
	}
	main {
		flex: 1;
		min-height: 0;
		display: flex;
	}
	section {
		flex: 1;
		min-width: 0;
		overflow: auto;
	}
	section[hidden] {
		display: none;
	}
	.held {
		position: sticky;
		top: 0;
		z-index: 4;
		height: 0;
	}
	.held button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		height: 44px;
		padding-inline: 26px 28px;
		border: 0;
		border-block-end: 1px solid var(--rule);
		background: light-dark(#fafafa, #1a1a1c);
		color: inherit;
		font: inherit;
		font-size: 15px;
		font-weight: 600;
		text-align: start;
		cursor: pointer;
	}
	.held.back {
		top: calc(100% - 60px);
	}
	.held.back button {
		width: max-content;
		margin-inline: auto;
		padding-inline: 18px;
		border: 0;
		border-radius: 22px;
		background: var(--qm-fg);
		color: var(--qm-bg);
	}
	.held span:first-child {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.seam {
		flex: 0 0 1px;
		position: relative;
		background: var(--rule);
		cursor: col-resize;
		touch-action: none;
	}
	.seam::before {
		content: '';
		position: absolute;
		z-index: 5;
		inset: 0 -6px;
	}
	.note {
		margin: 0;
		padding: 16px;
	}
	@media (width >= 48rem) {
		.edit {
			flex: 0 0 var(--share);
		}
	}
	@media (width >= 64rem) {
		nav {
			display: flex;
		}
		header strong {
			display: block;
		}
		header select:first-child {
			display: none;
		}
		header select {
			flex: none;
		}
	}
</style>
