<!--
  A composable card's controls: one button on the title's first line, at its end, whose menu
  says in words what is done to the card.

  A move with nowhere to go stands in the menu disabled, so the rows keep their places under
  a repeated press; a card alone has neither. The menu hands the focus back to its button, save
  after a delete, which puts it where it lands.
-->
<script lang="ts">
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
		/** `held`: the button, for a press by a pointer, which it stays under. */
		onMove: (dir: -1 | 1, held?: HTMLElement) => void;
		/** `pressed`: by a pointer, not a key. */
		onDelete: (pressed: boolean) => void;
	}
	let { isFirst, isLast, name, onMove, onDelete }: Props = $props();

	let trigger = $state<HTMLElement | null>(null);
	let open = $state(false);
	/** The card was deleted, and the focus is its editor's to place. */
	let deleted = false;

	const root = $derived(trigger?.closest<HTMLElement>('[data-qm-root]') ?? undefined);

	function move(dir: -1 | 1, e: MouseEvent): void {
		// `detail` is 0 for a press no pointer made.
		onMove(dir, (e.detail && trigger) || undefined);
	}
</script>

<div class="qm-card-controls">
	<DropdownMenu.Root
		bind:open
		onOpenChange={(now) => {
			if (now) deleted = false;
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
				aria-label={t.strings.cardAction(t.strings.cardMenu, name)}
				align="end"
				collisionBoundary={root ?? []}
				strategy="absolute"
				sideOffset={spacePx(root)}
				onCloseAutoFocus={(e) => {
					e.preventDefault();
					if (!deleted) trigger?.focus({ preventScroll: true });
				}}
			>
				<!-- Portalled out of the card but into the page's root, and carrying the marker itself:
				     floating is still a detached subtree to the derivation. -->
				<div class="qm-menu-surface qm-card-menu" data-qm-root>
					{#if !(isFirst && isLast)}
						<DropdownMenu.Item class="qm-menu-item" disabled={isFirst} onclick={(e) => move(-1, e)}
							>{t.strings.cardMoveUp}</DropdownMenu.Item
						>
						<DropdownMenu.Item class="qm-menu-item" disabled={isLast} onclick={(e) => move(1, e)}
							>{t.strings.cardMoveDown}</DropdownMenu.Item
						>
					{/if}
					<DropdownMenu.Item
						class="qm-menu-item"
						onclick={(e) => {
							deleted = true;
							onDelete(e.detail > 0);
						}}>{t.strings.cardDelete}</DropdownMenu.Item
					>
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
