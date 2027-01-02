<!--
  The rule a card starts under, which a press anywhere along starts another card on: of the
  quill's one kind, or of one picked from a menu of them. A line alone without `kinds`.
-->
<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import { spacePx } from '../core/rungs.js';
	import { wording } from './strings.js';
	import './controls.css';

	interface Props {
		kinds?: readonly { id: string; name: string }[];
		/** What the line shows at its middle. */
		sign?: string;
		/** The card above is the one last tapped into, which shows the sign where no pointer
		 *  hovers. */
		current?: boolean;
		onAdd?: (kind: string) => void;
	}
	let { kinds = [], sign, current = false, onAdd }: Props = $props();

	const t = wording();
	let rule = $state<HTMLElement>();
	const root = $derived(rule?.closest<HTMLElement>('[data-qm-root]') ?? undefined);
	/** A pick puts the focus in the card it adds. */
	let landed = false;
</script>

<div class={['qm-card-rule', { current }]} bind:this={rule}>
	{#if kinds.length === 1}
		<button
			type="button"
			class="qm-card-rule-btn"
			aria-label={t.strings.addCardHere}
			data-qm-tip={t.strings.addCardHere}
			data-qm-tip-side="bottom"
			onclick={() => onAdd?.(kinds[0]!.id)}><span>{sign}</span></button
		>
	{:else if kinds.length}
		<DropdownMenu.Root
			onOpenChange={(now) => {
				if (now) landed = false;
			}}
		>
			<DropdownMenu.Trigger
				class="qm-card-rule-btn"
				aria-label={t.strings.addCardHere}
				data-qm-tip={t.strings.addCardHere}
				data-qm-tip-side="bottom"><span>{sign}</span></DropdownMenu.Trigger
			>
			<DropdownMenu.Portal to={root}>
				<DropdownMenu.Content
					aria-label={t.strings.addCardHere}
					collisionBoundary={root ?? []}
					strategy="absolute"
					sideOffset={spacePx(root)}
					onCloseAutoFocus={(e) => {
						if (landed) e.preventDefault();
					}}
				>
					<!-- Portalled out of the stack but into the page's root, and carrying the marker
					     itself: floating is still a detached subtree to the derivation. -->
					<div class="qm-menu-surface qm-card-rule-menu" data-qm-root>
						{#each kinds as { id, name } (id)}
							<DropdownMenu.Item
								class="qm-menu-item"
								onSelect={() => {
									landed = true;
									onAdd?.(id);
								}}>{name}</DropdownMenu.Item
							>
						{/each}
					</div>
				</DropdownMenu.Content>
			</DropdownMenu.Portal>
		</DropdownMenu.Root>
	{/if}
</div>

<style>
	/* The rule runs to the page's edges, past the column, drawn as an outset of nothing so it
	 adds no width to scroll. */
	.qm-card-rule {
		position: relative;
		--_line: var(--_qm-divider);
	}
	.qm-card-rule::before {
		content: '';
		position: absolute;
		inset-inline: 0;
		inset-block-start: calc(50% - var(--_qm-border-width) / 2);
		height: var(--_qm-border-width);
		border-image: linear-gradient(var(--_line), var(--_line)) 0 fill / 0 / 0 100vw;
	}
	/* Out of flow over the rule, so the cards stand as far from it with a button as without.
	 `:global`, the trigger being bits-ui's own element. */
	.qm-card-rule :global(.qm-card-rule-btn) {
		/* Over the next card's header, whose ground reaches up past the button's foot. */
		z-index: 4;
		position: absolute;
		inset-inline: 0;
		inset-block-start: 50%;
		translate: 0 -50%;
		display: grid;
		place-items: center;
		height: var(--_qm-tap-min);
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		font-size: var(--_qm-text-body);
		font-weight: var(--_qm-weight-mid);
		line-height: 1;
		color: var(--_qm-ink);
		cursor: pointer;
		outline: none;
	}
	/* The sign stands in a gap of the page's own tone, which parts the line. */
	.qm-card-rule :global(.qm-card-rule-btn > span) {
		padding: var(--_qm-space) var(--_qm-space-2);
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-page);
	}
	/* A step over the page's own tone, the surface letting through what it lies on. */
	.qm-card-rule :global(.qm-card-rule-btn[data-state='open'] > span) {
		background: linear-gradient(var(--_qm-surface-hover), var(--_qm-surface-hover)) var(--_qm-page);
	}
	.qm-card-rule :global(.qm-card-rule-btn:focus-visible > span) {
		outline: var(--_qm-ring);
		outline-offset: calc(-1 * var(--_qm-ring-width));
	}
	.qm-card-rule:has(:global(.qm-card-rule-btn:is(:focus-visible, [data-state='open']))) {
		--_line: var(--_qm-ink-label);
	}
	.qm-card-rule-menu {
		min-width: 10rem;
		max-height: var(--bits-dropdown-menu-content-available-height);
		box-sizing: border-box;
		overflow-y: auto;
	}
	@media (hover: hover) {
		.qm-card-rule:has(:global(.qm-card-rule-btn:hover)) {
			--_line: var(--_qm-ink-label);
		}
		.qm-card-rule
			:global(.qm-card-rule-btn:not(:hover, :focus-visible, [data-state='open']) > span) {
			opacity: 0;
		}
	}
	/* Under a finger the sign alone is the target, the line's ends being next to what stands over and
	 under them, and one not showing lets the tap through. */
	@media (hover: none) {
		.qm-card-rule :global(.qm-card-rule-btn) {
			inset-inline: calc(50% - var(--_qm-tap-min) / 2);
			color: var(--_qm-ink-label);
		}
		.qm-card-rule:not(.current)
			:global(.qm-card-rule-btn:not(:focus-visible, [data-state='open'])) {
			pointer-events: none;
		}
		.qm-card-rule:not(.current)
			:global(.qm-card-rule-btn:not(:focus-visible, [data-state='open']) > span) {
			opacity: 0;
		}
	}
	@media (forced-colors: active) {
		.qm-card-rule::before {
			border-image: none;
			background: CanvasText;
		}
	}
</style>
