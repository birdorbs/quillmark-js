<!--
  A composable card's controls: one button on the title's first line, at its end, whose menu
  says in words what is done to the card.

  A move with nowhere to go stands in the menu disabled, so the rows keep their places under
  a repeated press; a card alone has neither. **Add above** adds the quill's one kind, or
  turns the menu into the list of them. The menu hands the focus back to its button, save
  after an add or a delete, which put it where they land.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { DropdownMenu } from 'bits-ui';
	import { spacePx } from '../core/rungs.js';
	import { wording } from './strings.js';

	// The surface's words, ambient from the editor root; the package's English
	// off-tree, so this component renders standalone too.
	const t = wording();
	import Icon from './icons/Icon.svelte';
	import './controls.css';

	interface Props {
		isFirst: boolean;
		isLast: boolean;
		/** The title the card's header shows, which the button's name carries. */
		name: string;
		/** The kinds of card one can be added of, each with its title. */
		kinds: readonly { kind: string; title: string }[];
		/** `held`: the button, for a press by a pointer, which it stays under. */
		onMove: (dir: -1 | 1, held?: HTMLElement) => void;
		onAddAbove: (kind: string) => void;
		/** `pressed`: by a pointer, not a key. */
		onDelete: (pressed: boolean) => void;
	}
	let { isFirst, isLast, name, kinds, onMove, onAddAbove, onDelete }: Props = $props();

	let trigger = $state<HTMLElement | null>(null);
	let surface = $state<HTMLElement>();
	let open = $state(false);
	/** The menu lists the kinds to add. */
	let choosing = $state(false);
	/** What was picked puts the focus somewhere itself. */
	let landed = false;

	const root = $derived(trigger?.closest<HTMLElement>('[data-qm-root]') ?? undefined);

	function move(dir: -1 | 1, e: MouseEvent): void {
		// `detail` is 0 for a press no pointer made.
		onMove(dir, (e.detail && trigger) || undefined);
	}
	function add(kind: string): void {
		landed = true;
		onAddAbove(kind);
	}
	async function choose(e: MouseEvent): Promise<void> {
		choosing = true;
		await tick();
		// A key goes on from the first row; after a pointer's press none is lit.
		const first = surface?.querySelector<HTMLElement>('[role="menuitem"]');
		(e.detail ? surface?.parentElement : first)?.focus({ preventScroll: true });
	}
</script>

<div class="qm-card-controls">
	<DropdownMenu.Root
		bind:open
		onOpenChange={(now) => {
			if (now) choosing = landed = false;
		}}
	>
		<DropdownMenu.Trigger
			bind:ref={trigger}
			class="qm-card-menu-btn qm-chip qm-focus-ring"
			aria-label={t.strings.cardAction(t.strings.cardMenu, name)}
			data-qm-tip={open ? undefined : t.strings.cardMenu}
			><Icon name="ellipsis" /></DropdownMenu.Trigger
		>
		<DropdownMenu.Portal to={root}>
			<DropdownMenu.Content
				aria-label={t.strings.cardAction(
					choosing ? t.strings.cardAddAbove : t.strings.cardMenu,
					name
				)}
				align="end"
				collisionBoundary={root ?? []}
				strategy="absolute"
				sideOffset={spacePx(root)}
				onCloseAutoFocus={(e) => {
					e.preventDefault();
					if (!landed) trigger?.focus({ preventScroll: true });
				}}
			>
				<!-- Portalled out of the card but into the page's root, and carrying the marker itself:
				     floating is still a detached subtree to the derivation. -->
				<div class="qm-menu-surface qm-card-menu" data-qm-root bind:this={surface}>
					{#if choosing}
						{#each kinds as { kind, title } (kind)}
							<DropdownMenu.Item class="qm-menu-item" onSelect={() => add(kind)}
								>{title}</DropdownMenu.Item
							>
						{/each}
					{:else}
						{#if !(isFirst && isLast)}
							<DropdownMenu.Item
								class="qm-menu-item"
								disabled={isFirst}
								onclick={(e) => move(-1, e)}>{t.strings.cardMoveUp}</DropdownMenu.Item
							>
							<DropdownMenu.Item class="qm-menu-item" disabled={isLast} onclick={(e) => move(1, e)}
								>{t.strings.cardMoveDown}</DropdownMenu.Item
							>
						{/if}
						{#if kinds.length === 1}
							<DropdownMenu.Item class="qm-menu-item" onSelect={() => add(kinds[0]!.kind)}
								>{t.strings.cardAddAbove}</DropdownMenu.Item
							>
						{:else if kinds.length}
							<DropdownMenu.Item class="qm-menu-item" closeOnSelect={false} onclick={choose}
								>{t.strings.cardAddAbove}</DropdownMenu.Item
							>
						{/if}
						<DropdownMenu.Item
							class="qm-menu-item"
							onclick={(e) => {
								landed = true;
								onDelete(e.detail > 0);
							}}>{t.strings.cardDelete}</DropdownMenu.Item
						>
					{/if}
				</div>
			</DropdownMenu.Content>
		</DropdownMenu.Portal>
	</DropdownMenu.Root>
</div>

<style>
	.qm-card-controls {
		display: flex;
		align-items: center;
	}
	/* A square: the chip's inline pad is for a label. `:global`, the button being bits-ui's. */
	.qm-card-controls :global(.qm-card-menu-btn) {
		width: var(--_qm-tap-min);
		height: var(--_qm-tap-min);
		padding: 0;
	}
	.qm-card-controls :global(.qm-card-menu-btn[data-state='open']) {
		background: var(--_qm-surface-hover);
		color: var(--_qm-ink);
	}
	.qm-card-menu {
		min-width: 10rem;
		max-height: var(--bits-dropdown-menu-content-available-height);
		box-sizing: border-box;
		overflow-y: auto;
	}
	.qm-card-menu :global(.qm-menu-item[data-disabled]) {
		opacity: var(--_qm-opacity-idle);
		cursor: default;
	}
	/* The page at rest is its text: the glyph comes up with the card under the pointer or holding
	 the focus, and where no pointer rests with the card last tapped into. The glyph fades and
	 never the button, which a tap has to reach under a hover. A tap with no hover to bring the
	 glyph up goes through to the title, so none opens a menu unseen. */
	.qm-card-controls :global(svg) {
		transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	@media (hover: hover) {
		:global(.qm-card:not(:hover, :focus-within))
			.qm-card-controls
			:global(.qm-card-menu-btn:not([data-state='open']) svg) {
			opacity: 0;
		}
	}
	@media (hover: none) {
		:global(.qm-card-slot:not(.qm-current)) .qm-card-controls {
			pointer-events: none;
		}
		:global(.qm-card-slot:not(.qm-current)) .qm-card-controls :global(svg) {
			opacity: 0;
		}
	}
</style>
