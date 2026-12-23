<!--
  The tiles spike: the shipped editor under `tiles.css`, with a switch back to its own look.
  The preview's engine is fetched when the preview is first shown, since it is most of the
  page's weight and a phone opens on the editor alone.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { createWorkspace, init, Preview, VisualEditor } from '@quillmark/svelte';
	import type { Workspace, WorkspaceState } from '@quillmark/svelte';
	import { loadSuite } from '@quillmark/fonts';
	import type { Document, Engine, Quill } from '@quillmark/wasm';
	import { memoryStore } from '../src/routes/attachments';
	import {
		holdHeader,
		markRows,
		widestChoices,
		numberCards,
		pressAnywhere,
		raiseTitle
	} from '../sheet/flat';
	import { invite, openNeeded, pickSamples } from '../sheet/guide';
	import { headCards } from '../sheet/cards';
	import { pairChips } from '../sheet/pairs';
	import { undoReset } from '../sheet/undo';
	import './tiles.css';
	import '../sheet/flat.css';
	import '../sheet/column.css';
	import '../sheet/cards.css';

	/** `solo` is the flat page alone, with no switch to another look. */
	let { solo = false }: { solo?: boolean } = $props();

	const DOCS = [
		['replies', 'Replies', 'usaf_memo', 'Subject'],
		['invoice', 'Invoice', 'invoice', 'Invoice number'],
		['usaf_memo', 'Long memo', 'usaf_memo', 'Subject'],
		['showcase', 'All fields', 'showcase', 'Title'],
		['air_force_memo', 'Air Force memo', 'real_usaf_memo', 'Subject'],
		['citation', 'Medal citation', 'real_medal_citation', 'Recipient'],
		['resume', 'Resume', 'real_classic_resume', 'Name'],
		['blank_memo', 'Blank memo', 'real_usaf_memo', 'Subject'],
		['blank_invoice', 'Blank invoice', 'invoice', 'Invoice number']
	] as const;

	/** A body with a rule in it, over cards with bodies of their own: the two kinds of line a
	 *  flat page has to keep apart. */
	const RULED_BODY = [
		'Each group reviews every office of record it owns by the suspense in the subject line. Group records custodians confirm two things for each office:',
		'- The file plan lists every series the office keeps, with its disposition authority.\n- Files past cutoff are staged for retirement or destruction.',
		'Each group commander signs the checklist and returns it to 123 CS/SCX.',
		'***',
		'The base records staff can walk any office through the review. Call before the third week, when custodians begin their visits.'
	].join('\n\n');
	const REPLY = [
		{ from: '123 CS/SCX', for: '123 WG/CCE' },
		'Forwarded with no open findings. The remaining groups report by 30 October 2026.\n\n***\n\nThe consolidated checklist follows once the last group signs.'
	] as const;

	/** A body several screens long on a phone: whether one tile holds that much is what the
	 *  spike has to answer. */
	const LONG_BODY = [
		'Each group reviews every office of record it owns by the suspense in the subject line. This memorandum sets the schedule, the standard each office is checked against, and what a group sends back.',
		'Group records custodians confirm these things for each office:',
		'- The file plan lists every series the office keeps, with its disposition authority.\n- Files past cutoff are staged for retirement or destruction.\n- Electronic folders carry the same titles as the file plan.\n- Access lists match the current roster.',
		'**Schedule.** Offices finish their own check in the first two weeks. Custodians visit in the third week, starting with the offices that had findings last year. The fourth week is held for corrections, so no office should plan to begin its check then.',
		'**Findings.** A finding names the series, what is wrong with it and who will correct it. Record a finding even where the office fixed it during the visit, since the staff counts them to decide which offices need training. Do not send the files themselves.',
		'1. Write the finding on the checklist beside the series it concerns.\n2. Agree a correction date with the office chief.\n3. Return to the office on that date and close the finding.',
		'**Electronic records.** Most findings last year were in shared drives rather than cabinets. Look for folders named for a person instead of a series, drafts kept beside the signed copy, and folders nobody has opened since the last review. Move what belongs to a series into it, and list the rest for the staff to decide.',
		'**Retirement.** Files staged for retirement need a completed transfer list on the outside of each box and a copy inside it. Boxes without one are returned to the office. Call the staging area before bringing more than ten boxes at once.',
		'**Training.** New custodians attend the one-hour session before their first visit. Custodians who attended last year may take the short refresher instead. Offices may send an alternate, who follows the same rule.',
		'Each group commander signs the checklist and returns it with the list of open findings. A group with nothing open still returns the checklist, marked with no findings, so that the review can close on time.'
	].join('\n\n');

	interface Open {
		quill: Quill;
		doc: Document;
		ws: Workspace;
	}

	const images = memoryStore();
	const quills = new Map<string, Promise<Quill>>();
	async function fetchQuill(name: string): Promise<Quill> {
		const answer = await fetch(new URL(`quills/${name}.json`, document.baseURI));
		if (!answer.ok) throw new Error(`the sample answered ${answer.status}`);
		const files: { path: string; text?: string; base64?: string }[] = await answer.json();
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
	function quillOf(name: string): Promise<Quill> {
		const held = quills.get(name) ?? fetchQuill(name);
		quills.set(name, held);
		held.catch(() => quills.delete(name));
		return held;
	}
	let wantEngine: () => void;
	const engine = new Promise<void>((go) => (wantEngine = go)).then(async (): Promise<Engine> => {
		const [fonts, { Engine }] = await Promise.all([loadSuite(), import('@quillmark/wasm')]);
		return new Engine({ fonts });
	});

	const themed = document.documentElement.dataset.theme;
	let dark = $state(
		themed ? themed === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
	);
	const SECTIONS = [
		['heading', 'Heading'],
		['chevron', 'Chevron'],
		['peek', 'Peek'],
		['rule', 'Rule'],
		['tabs', 'Tabs'],
		['flow', 'Flow'],
		['single', 'One tile']
	] as const;
	const LOOKS = [
		['sheet', 'Sheet'],
		['tiles', 'Tiles'],
		['lines', 'Lines']
	] as const;
	let look = $state<(typeof LOOKS)[number][0]>('sheet');
	const tiles = $derived(look !== 'lines');
	let sections = $state<(typeof SECTIONS)[number][0]>('chevron');
	let paged = $state(matchMedia('(min-width: 60rem)').matches);
	let picked = $state<string>(DOCS[0][0]);
	let open = $state.raw<Open>();
	let now = $state.raw<WorkspaceState>();
	let error = $state<string>();
	let editor = $state.raw<ReturnType<typeof VisualEditor>>();
	let preview = $state.raw<ReturnType<typeof Preview>>();
	let generation = 0;

	$effect(() => {
		document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
	});
	$effect(() => {
		if (paged) wantEngine();
	});

	async function show(name: string): Promise<void> {
		const mine = ++generation;
		const was = open;
		open = undefined;
		now = undefined;
		error = undefined;
		if (was) void was.ws.dispose(tick).then(() => was.doc.free());
		try {
			await init();
			const quill = await quillOf(DOCS.find(([id]) => id === name)?.[2] ?? name);
			if (mine !== generation) return;
			const doc =
				(name.startsWith('blank') ? undefined : quill.exampleDocument()) ?? quill.seedDocument();
			if (name === 'usaf_memo') quill.writer(doc).revise({}, LONG_BODY);
			if (name === 'replies') {
				const writer = quill.writer(doc);
				writer.revise({}, RULED_BODY);
				writer.addCard('indorsement', ...REPLY);
			}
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
			now = ws.state;
			open = { quill, doc, ws };
		} catch (e) {
			if (mine === generation) error = e instanceof Error ? e.message : String(e);
		}
	}

	/** A block's text, a line break read as the space it stands for. */
	function spoken(block: Element): string {
		const copy = block.cloneNode(true) as Element;
		for (const stop of copy.querySelectorAll('br')) stop.replaceWith(' ');
		return copy.textContent ?? '';
	}

	/** What a shut section says it holds: its written values in order, a date's segments as one. */
	function peekOf(panel: Element): string {
		const said: string[] = [];
		const leaves = panel.querySelectorAll<HTMLElement>(
			'input:not([type=checkbox]), .ProseMirror, .qm-select, .qm-date, .qm-toggle[data-state=checked], .qm-element-title'
		);
		for (const leaf of leaves) {
			if (leaf.matches('[data-default], [data-ghosted], [data-default] *')) continue;
			if (leaf.querySelector('[data-ghosted=hint]')) continue;
			let text: string;
			if (leaf instanceof HTMLInputElement) text = leaf.value;
			else if (leaf.matches('.qm-toggle'))
				text = leaf.closest('.qm-field')?.querySelector('.qm-field-label')?.textContent ?? '';
			else if (leaf.matches('.qm-date'))
				text = [...leaf.querySelectorAll('.qm-date-segment')].map((s) => s.textContent).join('');
			else if (leaf.querySelector('.qm-prose-placeholder')) text = '';
			else
				text = [...(leaf.matches('.ProseMirror') ? leaf.children : [leaf])].map(spoken).join(', ');
			text = text.replace(/\s+/g, ' ').trim();
			if (text) said.push(text);
			if (said.length === 4) break;
		}
		return said.join(' · ') || 'Nothing filled in';
	}

	let pane = $state<HTMLElement>();
	/** Opens and shuts sections through the editor's own Alt-click, so what each header
	 *  announces stays true: Flow has every one open, and the rest at most one. */
	function arrange(): void {
		// Each press scrolls its header into view for as long as the panel moves.
		const kept = pane?.scrollTop ?? 0;
		const until = performance.now() + 450;
		const hold = (now: number) => {
			if (pane) pane.scrollTop = kept;
			if (now < until) requestAnimationFrame(hold);
		};
		for (const stack of pane?.querySelectorAll('.qm-groups') ?? []) {
			const heads = [
				...stack.querySelectorAll<HTMLElement>(
					':scope > .qm-group > .qm-group-head > .qm-group-header'
				)
			];
			const isOpen = (head: HTMLElement) => head.ariaExpanded === 'true';
			const press = (head: HTMLElement) =>
				head.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
			if (sections === 'flow') heads.filter((head) => !isOpen(head)).forEach(press);
			else {
				const opened = heads.filter(isOpen);
				opened.slice(1).forEach(press);
				if (sections === 'tabs' && !opened.length && heads[0]) press(heads[0]);
			}
		}
		requestAnimationFrame(hold);
	}
	const FIELDS = [
		['column', 'Label above'],
		['chips', 'Label inside'],
		['rows', 'Rows']
	] as const;
	let fields = $state<(typeof FIELDS)[number][0]>('column');
	let place = $state('');
	let placed = $state(false);
	let start = $state(20);
	/** The block the reader stood at when the page's name took them up, and how far down the pane
	 *  it was, so they can be taken back to it wherever edits above have moved it. */
	let stood = $state.raw<{ block: Element; down: number }>();
	function rise(): void {
		if (!pane) return;
		const { top } = pane.getBoundingClientRect();
		if (stood?.block.isConnected) {
			pane.scrollTop += stood.block.getBoundingClientRect().top - top - stood.down;
			stood = undefined;
			return;
		}
		const blocks = pane.querySelectorAll('.qm-body-leaf .ProseMirror > *');
		const block = [...blocks].find((el) => el.getBoundingClientRect().bottom > top + 52);
		stood = block && { block, down: block.getBoundingClientRect().top - top };
		pane.scrollTop = 0;
	}
	$effect(() => {
		if (!pane || !solo || !open) return;
		const name = DOCS.find(([id]) => id === picked)?.[3] ?? '';
		const within = pane;
		const choices = widestChoices(open.quill.schema);
		let title: HTMLElement | undefined;
		const where = () => {
			if (!title?.isConnected) return void (placed = false);
			const at = title.getBoundingClientRect();
			const past = at.bottom < within.getBoundingClientRect().top + 8;
			placed = past;
			start = at.left - within.getBoundingClientRect().left;
			if (past) stood = undefined;
		};
		const settle = () => {
			title = raiseTitle(within, name);
			place = title?.querySelector('.ProseMirror')?.textContent || 'Top of the document';
			headCards(within, 'Title');
			markRows(within, choices);
			pairChips(within, open!.quill.schema);
			numberCards(within);
			invite(within, open!.quill.schema);
			where();
		};
		// A focused field leaves the page mid-teardown, where a write to state is refused.
		let after = 0;
		const left = () => {
			clearTimeout(after);
			after = window.setTimeout(settle);
		};
		const watch = new MutationObserver(settle);
		watch.observe(within, { childList: true, characterData: true, subtree: true });
		within.addEventListener('scroll', where, { passive: true });
		within.addEventListener('focusout', left);
		// Whether a choice's longest word fits half the line turns on how wide the pane is.
		const sized = new ResizeObserver(left);
		sized.observe(within);
		stood = undefined;
		within.scrollTop = 0;
		settle();
		openNeeded(within);
		const unpick = pickSamples(within);
		return () => {
			unpick();
			watch.disconnect();
			sized.disconnect();
			within.removeEventListener('scroll', where);
			within.removeEventListener('focusout', left);
			clearTimeout(after);
		};
	});
	$effect(() => (solo && pane ? holdHeader(pane) : undefined));
	let undo: ReturnType<typeof undoReset> | undefined;
	$effect(() => {
		const held = open;
		if (!solo || !pane || !held) return;
		const mine = undoReset(pane, {
			doc: held.doc,
			quill: held.quill,
			wrote: (path) => {
				editor?.applyExternal(path);
				held.ws.wrote();
			}
		});
		undo = mine;
		return () => {
			undo = undefined;
			mine.stop();
		};
	});
	$effect(() => (solo && pane ? pressAnywhere(pane) : undefined));
	$effect(() => {
		void [open, sections, tiles];
		if (!pane || !tiles || solo) return;
		let due = 0;
		const peek = () => {
			clearTimeout(due);
			due = window.setTimeout(() => {
				for (const head of pane?.querySelectorAll<HTMLElement>('.qm-group-head') ?? [])
					if (head.nextElementSibling) head.dataset.peek = peekOf(head.nextElementSibling);
			}, 60);
		};
		let cards = 0;
		const settle = () => {
			peek();
			const stacks = pane?.querySelectorAll('.qm-groups').length ?? 0;
			if (stacks === cards) return;
			cards = stacks;
			arrange();
		};
		const watch = new MutationObserver(settle);
		watch.observe(pane, { childList: true, characterData: true, subtree: true });
		pane.addEventListener('input', peek);
		settle();
		return () => {
			clearTimeout(due);
			watch.disconnect();
			pane?.removeEventListener('input', peek);
		};
	});

	onMount(() => void show(picked));
</script>

<div class={['page', { paged }]}>
	<header>
		<select id="doc" aria-label="Document" bind:value={picked} onchange={() => void show(picked)}>
			{#each DOCS as [name, title] (name)}<option value={name}>{title}</option>{/each}
		</select>
		{#if !solo}
			<div class="pair" role="group" aria-label="Editor look">
				{#each LOOKS as [name, title] (name)}
					<button aria-pressed={look === name} onclick={() => (look = name)}>{title}</button>
				{/each}
			</div>
		{/if}
		<button class="verb" onclick={() => (dark = !dark)}>{dark ? 'Light' : 'Dark'}</button>
		<button class="verb" aria-pressed={paged} onclick={() => (paged = !paged)}>Page</button>
		{#if solo}
			<div class="pair wide" role="group" aria-label="Fields">
				{#each FIELDS as [name, title] (name)}
					<button aria-pressed={fields === name} onclick={() => (fields = name)}>{title}</button>
				{/each}
			</div>
		{/if}
		{#if tiles && !solo}
			<div class="pair wide" role="group" aria-label="Section style">
				{#each SECTIONS as [name, title] (name)}
					<button aria-pressed={sections === name} onclick={() => (sections = name)}>{title}</button
					>
				{/each}
			</div>
		{/if}
	</header>
	<main>
		<section
			bind:this={pane}
			class={[
				'edit',
				solo
					? ['flat stack', fields]
					: tiles && ['tiles', `sections-${sections}`, { sheet: look === 'sheet' }]
			]}
			aria-label="Editor"
		>
			{#if solo}
				<div class={['place', { shown: placed }]} style:--place-start="{start}px">
					<button onclick={rise} aria-label="Go to the top: {place}">
						<span>{place}</span><span aria-hidden="true">↑</span>
					</button>
				</div>
				{#if stood && !placed}
					<div class="back"><button onclick={rise}>↓ Back to where you were</button></div>
				{/if}
			{/if}
			{#if error}
				<p class="note">This document didn't open: {error}</p>
			{:else if open && now}
				<!-- Each document's own handlers, held through its teardown, where `open` is already gone. -->
				{#each [open] as held (held)}
					<VisualEditor
						bind:this={editor}
						doc={held.doc}
						quill={held.quill}
						diagnostics={now.diagnostics}
						strings={solo ? { bodyGhost: 'Start writing…' } : undefined}
						{...held.ws.editor}
						onChange={(change) => {
							held.ws.editor.onChange(change);
							undo?.changed(change.path);
						}}
					/>
				{/each}
			{:else}
				<p class="note">Opening the editor…</p>
			{/if}
		</section>
		{#if paged}
			<section class="paper" aria-label="Page">
				{#if open && now?.session}
					{#key now.session}
						<Preview bind:this={preview} session={now.session} {...open.ws.preview} />
					{/key}
				{:else if now?.status === 'refused'}
					<p class="note">{now.refused[0]?.message}</p>
				{:else}
					<p class="note">Loading the page preview. The first time is about 32 MB.</p>
				{/if}
			</section>
		{/if}
	</main>
</div>

<style>
	:global(:root) {
		--qm-bg: light-dark(#fff, #272729);
		--qm-fg: light-dark(#1c1c1c, #d7dadc);
		--qm-font: 'Inter Variable', system-ui, sans-serif;
		--qm-font-paper-size: 0.875rem;
	}
	:global(body) {
		margin: 0;
		background: light-dark(#f2f2f2, #1a1a1c);
		color: var(--qm-fg);
		font: 14px/1.4 var(--qm-font);
	}
	.page {
		height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding: 8px 12px;
		border-bottom: 1px solid light-dark(#ddd, #3b3c3e);
	}
	select,
	button {
		min-height: 40px;
		padding: 0 12px;
		border: 1px solid light-dark(#cfd3d6, #4a4a50);
		border-radius: 8px;
		background: var(--qm-bg);
		color: inherit;
		font: inherit;
		font-weight: 500;
		cursor: pointer;
	}
	header button {
		flex: none;
	}
	select {
		flex: 1 1 5rem;
		min-width: 0;
		font-size: 16px;
	}
	.pair {
		display: flex;
	}
	.wide {
		flex: 1 0 100%;
	}
	header .wide button {
		flex: 1 1 auto;
		padding: 0 2px;
		font-size: 13px;
		white-space: nowrap;
	}
	.pair button {
		border-radius: 0;
	}
	.pair button + button {
		border-left: 0;
	}
	.pair button:first-child {
		border-radius: 8px 0 0 8px;
	}
	.pair button:last-child {
		border-radius: 0 8px 8px 0;
	}
	.pair button[aria-pressed='true'] {
		background: var(--qm-fg);
		color: var(--qm-bg);
	}
	.verb[aria-pressed='true'] {
		background: var(--qm-fg);
		color: var(--qm-bg);
	}
	button:focus-visible,
	select:focus-visible {
		outline: 2px solid light-dark(#71717a, #a1a1aa);
		outline-offset: 1px;
	}
	main {
		flex: 1;
		min-height: 0;
		display: grid;
	}
	.paged main {
		grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
	}
	section {
		min-width: 0;
		min-height: 0;
		overflow: auto;
	}
	.paper {
		border-top: 1px solid light-dark(#ddd, #3b3c3e);
	}
	.note {
		padding: 16px;
		margin: 0;
	}
	@media (width < 30rem) {
		header {
			gap: 6px;
		}
		header > button,
		header .pair:not(.wide) button {
			padding: 0 8px;
			font-size: 13px;
		}
	}
	@media (width >= 60rem) {
		.wide {
			flex: none;
		}
		header .wide button {
			padding: 0 12px;
		}
		.paged main {
			grid-template: minmax(0, 1fr) / minmax(0, 1fr) minmax(0, 1fr);
		}
		.paper {
			border-top: 0;
			border-left: 1px solid light-dark(#ddd, #3b3c3e);
		}
	}
</style>
