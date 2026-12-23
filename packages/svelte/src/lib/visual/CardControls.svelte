<!--
  Card controls, composable cards only.
  On the title's first line, at its end: a move-up/move-down arrow pair (each inert at its
  edge), then delete, each named for the card it acts on. Where the header is narrow the three
  are one button and a menu that names them, since at a finger's floor a row of three takes
  the third of a phone the title needs, and stands delete where a thumb aims at move.
  A move button at its edge is inert by `aria-disabled` and out
  of the tab order, not `disabled`: a move that reaches the edge under the focus then keeps
  the focus on the button pressed, where a disabled one drops it to the page. A card alone has
  nowhere to move, so it has the delete by itself at every width.
  Reorder is buttons, not drag. All are chips (controls.css): fill arrives
  on hover, and delete rests at the label ink beside them.
-->
<script lang="ts">
	import { wording } from './strings.js';

	// The surface's words, ambient from the editor root; the package's English
	// off-tree, so this component renders standalone too.
	const t = wording();
	import { DropdownMenu } from 'bits-ui';
	import Icon from './icons/Icon.svelte';
	import { spacePx } from '../core/rungs.js';
	import './controls.css';

	interface Props {
		isFirst: boolean;
		isLast: boolean;
		/** The title the card's header shows, which the controls' names carry. */
		name: string;
		onMoveUp: () => void;
		onMoveDown: () => void;
		onDelete: () => void;
	}
	let { isFirst, isLast, name, onMoveUp, onMoveDown, onDelete }: Props = $props();

	const sole = $derived(isFirst && isLast);
	let rowEl = $state<HTMLElement | undefined>();
	let menuEl = $state<HTMLElement | null>(null);
	const portalTarget = $derived(rowEl?.closest<HTMLElement>('[data-qm-root]') ?? undefined);
	/** Run a menu item from its trigger: what acts on a card gives the focus back to the control
	 *  it was pressed on, and an item is gone by then. */
	function act(run: () => void): void {
		menuEl?.focus({ preventScroll: true });
		run();
	}
</script>

<div class={['qm-card-controls', { sole }]} bind:this={rowEl}>
	{#if !sole}<div class="qm-card-reorder">
			<button
				type="button"
				class="qm-chip qm-focus-ring"
				data-qm-tip={t.strings.cardMoveUp}
				aria-label={t.strings.cardAction(t.strings.cardMoveUp, name)}
				aria-disabled={isFirst || undefined}
				tabindex={isFirst ? -1 : undefined}
				onclick={() => isFirst || onMoveUp()}><Icon name="arrow-up" /></button
			>
			<button
				type="button"
				class="qm-chip qm-focus-ring"
				data-qm-tip={t.strings.cardMoveDown}
				aria-label={t.strings.cardAction(t.strings.cardMoveDown, name)}
				aria-disabled={isLast || undefined}
				tabindex={isLast ? -1 : undefined}
				onclick={() => isLast || onMoveDown()}><Icon name="arrow-down" /></button
			>
		</div>{/if}
	<button
		type="button"
		class="qm-chip qm-card-delete qm-focus-ring"
		data-qm-tip={t.strings.cardDelete}
		aria-label={t.strings.cardAction(t.strings.cardDelete, name)}
		onclick={onDelete}><Icon name="trash-2" /></button
	>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger
			bind:ref={menuEl}
			class="qm-chip qm-focus-ring qm-card-menu"
			aria-label={t.strings.cardAction(t.strings.cardMenu, name)}
			><Icon name="ellipsis" /></DropdownMenu.Trigger
		>
		<DropdownMenu.Portal to={portalTarget}>
			<DropdownMenu.Content
				collisionBoundary={portalTarget ?? []}
				strategy="absolute"
				align="end"
				sideOffset={spacePx(rowEl)}
				collisionPadding={4 * (spacePx(rowEl) ?? 0)}
				onCloseAutoFocus={(e) => e.preventDefault()}
				onEscapeKeydown={() => menuEl?.focus()}
			>
				<div class="qm-menu-surface qm-card-menu-items" data-qm-root>
					<DropdownMenu.Item class="qm-menu-item" disabled={isFirst} onSelect={() => act(onMoveUp)}
						><Icon name="arrow-up" />{t.strings.cardMoveUp}</DropdownMenu.Item
					>
					<DropdownMenu.Item class="qm-menu-item" disabled={isLast} onSelect={() => act(onMoveDown)}
						><Icon name="arrow-down" />{t.strings.cardMoveDown}</DropdownMenu.Item
					>
					<DropdownMenu.Item class="qm-menu-item qm-card-menu-delete" onSelect={() => act(onDelete)}
						><Icon name="trash-2" />{t.strings.cardDelete}</DropdownMenu.Item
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
	.qm-card-reorder {
		display: flex;
	}
	/* Squares: the chip's inline pad is for a label. Width and height are one rung
	 so the hover fill is a square and the glyph sits in the middle. */
	.qm-card-controls :global(button) {
		width: var(--_qm-tap-min);
		height: var(--_qm-tap-min);
		padding: 0;
	}
	/* The delete rests at the chip's label ink, as an array row's and a matrix member's
	 remove do, and under the pointer or the focus takes their danger tint and ink in
	 place of the chip's hover fill. */
	.qm-card-delete:hover,
	.qm-card-delete:focus-visible {
		background: var(--_qm-danger-tint);
		color: var(--_qm-danger);
	}
	/* The header is the container (`Card`), and the one that folds is the width a phone's page
	 or a slim pane gives it. */
	.qm-card-controls :global(.qm-card-menu) {
		display: none;
	}
	@container (max-width: 32rem) {
		.qm-card-reorder,
		.qm-card-controls:not(.sole) .qm-card-delete {
			display: none;
		}
		.qm-card-controls:not(.sole) :global(.qm-card-menu) {
			display: inline-flex;
		}
	}
	.qm-card-menu-items :global(.qm-menu-item) {
		display: flex;
		align-items: center;
		gap: var(--_qm-space-2);
		box-sizing: border-box;
		min-height: var(--_qm-tap-min);
	}
	.qm-card-menu-items :global(.qm-menu-item[data-disabled]) {
		opacity: var(--_qm-opacity-idle);
		cursor: default;
	}
	.qm-card-menu-items :global(svg) {
		width: var(--_qm-glyph-control);
		height: var(--_qm-glyph-control);
		color: var(--_qm-ink-label);
	}
	.qm-card-menu-items :global(.qm-card-menu-delete),
	.qm-card-menu-items :global(.qm-card-menu-delete svg) {
		color: var(--_qm-danger);
	}
</style>
