<!--
  The reader's documents, over the editor's edge: New first, then each document newest edit
  first, the one on screen marked, Duplicate and Delete behind its ⋯. New is where a form is
  chosen: one form starts at once, several are listed under it, each by its label with its
  description beside. Empty, it says where a document goes once
  edited, so a first visit opens on a sentence rather than a bare New. Open file is under New,
  for a document saved as a file.
-->
<script lang="ts">
	import type { Kept } from './drawer';
	import { ACCEPT } from './docfile';
	import { focusOn } from './focus';

	interface Form {
		name: string;
		label: string;
		description?: string;
	}

	interface Props {
		docs: Kept[];
		current: string | undefined;
		forms: Form[];
		nameOf: (kept: Kept) => string;
		labelOf: (quill: string) => string;
		onOpen: (kept: Kept) => void;
		onDuplicate: (kept: Kept) => void;
		onDelete: (kept: Kept) => void;
		onNew: (quill: string) => void;
		onOpenFile: (file: File) => void;
		/** `restore` is whether focus goes back to the control that opened the drawer. */
		onClose: (restore: boolean) => void;
	}

	let {
		docs,
		current,
		forms,
		nameOf,
		labelOf,
		onOpen,
		onDuplicate,
		onDelete,
		onNew,
		onOpenFile,
		onClose
	}: Props = $props();

	const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
	const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
	const when = (t: number): string =>
		new Date(t).toDateString() === new Date().toDateString() ? time.format(t) : day.format(t);
	/** An unnamed document is named by its form and day, so its meta says the time alone. */
	const metaOf = (kept: Kept): string =>
		kept.name ? `${labelOf(kept.quill)} · ${when(kept.edited)}` : when(kept.edited);

	/** Whether New's forms are listed; one form needs no list. */
	let choosing = $state.raw(false);

	function startNew(): void {
		if (forms.length === 1) onNew(forms[0]!.name);
		else choosing = !choosing;
	}

	/** A row's menu stands under its ⋯, placed on open, since it is a popover. */
	function place(event: ToggleEvent): void {
		if (event.newState !== 'open') return;
		const menu = event.target as HTMLElement;
		const at = menu.previousElementSibling?.getBoundingClientRect();
		if (!at) return;
		menu.style.insetBlockStart = `${at.bottom}px`;
		menu.style.insetInlineStart = `${at.right - menu.offsetWidth}px`;
		focusOn(menu.querySelector<HTMLButtonElement>('button'));
	}

	function act(event: Event, verb: () => void): void {
		(event.currentTarget as HTMLElement).closest<HTMLElement>('[popover]')?.hidePopover();
		verb();
	}

	/** Delete `kept`, the focus going on to a row beside its own, which is on its way out. */
	function remove(event: MouseEvent, kept: Kept): void {
		const row = (event.currentTarget as HTMLElement).closest('li');
		act(event, () => {
			const beside = row?.nextElementSibling ?? row?.previousElementSibling;
			focusOn(beside?.querySelector<HTMLElement>('.open'));
			onDelete(kept);
		});
	}

	let picker: HTMLInputElement | undefined = $state.raw();

	function picked(): void {
		const file = picker?.files?.[0];
		if (picker) picker.value = '';
		if (file) onOpenFile(file);
	}

	let panel: HTMLElement | undefined = $state.raw();
	$effect(() => {
		focusOn(panel?.querySelector<HTMLElement>('button'));
	});

	/** A press anywhere but the drawer and its toggle closes it, and the press goes on to land. */
	function outside(event: PointerEvent): void {
		const at = event.target;
		if (!(at instanceof Element) || !panel || panel.contains(at)) return;
		if (at.closest(`[aria-controls="${panel.id}"]`)) return;
		onClose(false);
	}
</script>

<svelte:window onpointerdown={outside} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
	class="drawer"
	id="documents"
	aria-label="Documents"
	data-testid="drawer"
	bind:this={panel}
	onkeydown={(e) => e.key === 'Escape' && onClose(true)}
>
	{#if docs.length === 0}
		<div class="empty" data-testid="drawer-empty">
			<p class="said">Documents you edit are saved in this browser.</p>
		</div>
	{/if}
	<ul class="list">
		<li class="row">
			<button
				class="open new"
				type="button"
				data-testid="drawer-new"
				aria-expanded={forms.length > 1 ? choosing : undefined}
				onclick={startNew}
			>
				<span class="name"><span class="glyph" aria-hidden="true">+</span>New</span>
			</button>
		</li>
		{#if choosing}
			{#each forms as form (form.name)}
				<li class="row form">
					<button
						class="open"
						type="button"
						data-testid="drawer-form"
						onclick={() => onNew(form.name)}
					>
						<span class="name">{form.label}</span>
						{#if form.description}<span class="said">{form.description}</span>{/if}
					</button>
				</li>
			{/each}
		{/if}
		<li class="row">
			<button
				class="open"
				type="button"
				data-testid="drawer-open-file"
				onclick={() => picker?.click()}
			>
				<span class="name"><span class="glyph" aria-hidden="true">↑</span>Open file…</span>
			</button>
			<input
				class="picker"
				type="file"
				accept={ACCEPT}
				tabindex="-1"
				aria-hidden="true"
				data-testid="drawer-file"
				bind:this={picker}
				onchange={picked}
			/>
		</li>
		{#each docs as kept (kept.id)}
			<li class={['row', { on: kept.id === current }]}>
				<button
					class="open"
					type="button"
					data-testid="drawer-open"
					aria-current={kept.id === current ? 'true' : undefined}
					onclick={() => onOpen(kept)}
				>
					<span class="name">{nameOf(kept)}</span>
					<span class="meta">{metaOf(kept)}</span>
				</button>
				<button
					class="more"
					type="button"
					popovertarget={`acts-${kept.id}`}
					aria-label={`More for ${nameOf(kept)}`}
					data-testid="drawer-more"
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"
						><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle
							cx="19"
							cy="12"
							r="1.5"
						/></svg
					>
				</button>
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class="menu"
					id={`acts-${kept.id}`}
					popover="auto"
					ontoggle={place}
					onkeydown={(e) => e.key === 'Escape' && e.stopPropagation()}
				>
					<button
						class="act"
						type="button"
						data-testid="drawer-duplicate"
						onclick={(e) => act(e, () => onDuplicate(kept))}
						><svg viewBox="0 0 24 24" aria-hidden="true"
							><path d="M9 9h11v11H9zM5 15H4V4h11v1" /></svg
						>Duplicate</button
					>
					<button
						class="act"
						type="button"
						data-testid="drawer-delete"
						onclick={(e) => remove(e, kept)}
						><svg viewBox="0 0 24 24" aria-hidden="true"
							><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg
						>Delete</button
					>
				</div>
			</li>
		{/each}
	</ul>
</aside>

<style>
	.drawer {
		position: absolute;
		inset-block: 0;
		inset-inline-start: 0;
		z-index: 2;
		display: flex;
		flex-direction: column;
		inline-size: min(var(--st-drawer), 100%);
		background: var(--qmh-surface);
		border-inline-end: var(--qmh-border-width) solid var(--qmh-border);
		box-shadow: var(--qmh-float);
	}

	.empty {
		display: grid;
		gap: var(--qmh-space-half);
		/* Its words start where a row's do: the list's inset and the row's own. */
		padding: var(--qmh-space-4) calc(var(--qmh-space-2) + var(--qmh-space-3)) 0;
	}

	.empty p {
		margin: 0;
		line-height: var(--qmh-leading-tight);
	}

	.list {
		flex: 1 1 auto;
		overflow: auto;
		margin: 0;
		padding: var(--qmh-space-2);
		list-style: none;
	}

	.row {
		position: relative;
		display: flex;
		align-items: center;
		border-radius: var(--qmh-radius);
	}

	/* The open document is filled and a row under the pointer or the focus is outlined, so
	   the two never read as one mark. */
	.row.on {
		background: var(--qmh-surface-hover);
	}

	.row:not(.on):hover,
	.row:not(.on):has(:focus-visible) {
		box-shadow: inset 0 0 0 var(--qmh-border-width) var(--qmh-border);
	}

	.open {
		display: grid;
		flex: 1 1 auto;
		min-width: 0;
		gap: var(--qmh-space-half);
		padding: var(--qmh-space-2) var(--qmh-space-3);
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}

	.name,
	.meta {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.name {
		font-weight: var(--qmh-weight-mid);
	}

	.glyph {
		display: inline-block;
		inline-size: 1em;
		margin-inline-end: var(--qmh-space);
		color: var(--qmh-ink-meta);
		text-align: center;
	}

	.picker {
		display: none;
	}

	/* A form under New stands in by the glyph's width, so the list reads as New's. */
	.form .open {
		padding-inline-start: calc(var(--qmh-space-3) + 1em + var(--qmh-space));
	}

	.meta,
	.said {
		font-size: var(--qmh-text-label);
		color: var(--qmh-ink-meta);
	}

	.said {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}

	/* The ⋯ waits for its row, and rests drawn where nothing hovers. */
	.more {
		display: grid;
		place-items: center;
		flex: 0 0 auto;
		inline-size: var(--qmh-control);
		block-size: var(--qmh-control);
		margin-inline-end: var(--qmh-space);
		padding: 0;
		border: 0;
		border-radius: var(--qmh-radius);
		background: none;
		color: var(--qmh-ink-meta);
		cursor: pointer;
		opacity: 0;
	}

	.row:hover .more,
	.row:has(:focus-visible) .more,
	.row.on .more {
		opacity: 1;
	}

	@media (hover: none) {
		.more {
			opacity: 1;
		}
	}

	.more:hover {
		color: var(--qmh-ink);
	}

	.more svg {
		inline-size: var(--qmh-icon);
		block-size: var(--qmh-icon);
		fill: currentColor;
	}

	.menu {
		position: fixed;
		inset: auto;
		margin: var(--qmh-space-half) 0 0;
		padding: var(--qmh-space);
		border: var(--qmh-border-width) solid var(--qmh-border);
		border-radius: var(--qmh-radius);
		background: var(--qmh-surface);
		color: inherit;
		box-shadow: var(--qmh-float);
	}

	.menu:popover-open {
		display: flex;
		flex-direction: column;
	}

	.act svg {
		inline-size: var(--qmh-icon);
		block-size: var(--qmh-icon);
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
		color: var(--qmh-ink-meta);
	}

	.act {
		display: flex;
		align-items: center;
		gap: var(--qmh-space-2);
		min-block-size: var(--qmh-control);
		padding: 0 var(--qmh-space-3);
		border: 0;
		border-radius: var(--qmh-radius);
		background: none;
		color: var(--qmh-ink);
		font: inherit;
		text-align: start;
		cursor: pointer;
	}

	.act:hover {
		background: var(--qmh-surface-hover);
	}

	@media (pointer: coarse) {
		.act {
			min-block-size: var(--qmh-tap);
		}
	}
</style>
