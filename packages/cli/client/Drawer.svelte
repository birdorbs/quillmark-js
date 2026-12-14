<!--
  The reader's documents, over the editor's edge: newest edit first, the one on screen
  marked, Duplicate and Delete on a row's hover or focus. New opens the form on screen afresh.
-->
<script lang="ts">
	import type { Kept } from './drawer';

	interface Props {
		docs: Kept[];
		current: string | undefined;
		nameOf: (kept: Kept) => string;
		labelOf: (quill: string) => string;
		onOpen: (kept: Kept) => void;
		onDuplicate: (kept: Kept) => void;
		onDelete: (kept: Kept) => void;
		onNew: () => void;
		onClose: () => void;
	}

	let { docs, current, nameOf, labelOf, onOpen, onDuplicate, onDelete, onNew, onClose }: Props =
		$props();

	const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
	const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
	const when = (t: number): string =>
		new Date(t).toDateString() === new Date().toDateString() ? time.format(t) : day.format(t);

	let panel: HTMLElement | undefined = $state.raw();
	$effect(() => {
		panel?.querySelector<HTMLElement>('button')?.focus();
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
	class="drawer"
	aria-label="Documents"
	data-testid="drawer"
	bind:this={panel}
	onkeydown={(e) => e.key === 'Escape' && onClose()}
>
	<div class="top">
		<button class="qm-control new" type="button" data-testid="drawer-new" onclick={onNew}
			>New</button
		>
	</div>
	<ul class="list">
		{#each docs as kept (kept.id)}
			<li class={['row', { on: kept.id === current }]}>
				<button class="open" type="button" data-testid="drawer-open" onclick={() => onOpen(kept)}>
					<span class="name">{nameOf(kept)}</span>
					<span class="meta">{labelOf(kept.quill)} · {when(kept.edited)}</span>
				</button>
				<span class="acts">
					<button
						class="act"
						type="button"
						data-testid="drawer-duplicate"
						onclick={() => onDuplicate(kept)}>Duplicate</button
					>
					<button
						class="act"
						type="button"
						data-testid="drawer-delete"
						onclick={() => onDelete(kept)}>Delete</button
					>
				</span>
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
		box-shadow: var(--st-float);
	}

	.top {
		display: flex;
		justify-content: flex-end;
		padding: var(--qmh-space-2) var(--qmh-space-3);
	}

	.new {
		min-block-size: var(--st-control);
		padding-inline: var(--qmh-space-3);
	}

	.list {
		flex: 1 1 auto;
		overflow: auto;
		margin: 0;
		padding: 0 var(--qmh-space-2) var(--qmh-space-2);
		list-style: none;
	}

	.row {
		position: relative;
		display: flex;
		align-items: center;
		border-radius: var(--qmh-radius);
	}

	.row.on,
	.row:hover,
	.row:focus-within {
		background: var(--qmh-surface-hover);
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

	.meta {
		font-size: var(--qmh-text-label);
		color: var(--qmh-ink-meta);
	}

	.acts {
		display: none;
		flex: 0 0 auto;
		padding-inline-end: var(--qmh-space);
	}

	.row:hover .acts,
	.row:focus-within .acts {
		display: flex;
	}

	@media (hover: none) {
		.acts {
			display: flex;
		}
	}

	.act {
		padding: var(--qmh-space) var(--qmh-space-2);
		border: 0;
		border-radius: var(--qmh-radius);
		background: none;
		color: var(--qmh-ink-meta);
		font: inherit;
		font-size: var(--qmh-text-label);
		cursor: pointer;
	}

	.act:hover {
		color: var(--qmh-ink);
	}
</style>
