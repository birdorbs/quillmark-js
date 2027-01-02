<!--
  The rule a card starts under, which a press anywhere along starts another card on: of the
  quill's one kind, or of one picked from a menu of them. A line alone
  where the quill declares none.
-->
<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import { spacePx } from '../core/rungs.js';
	import { wording } from './strings.js';
	import './controls.css';

	interface Props {
		kinds: readonly { id: string; name: string }[];
		/** What the line shows at its middle. */
		sign: string;
		/** The sign stands at rest too. */
		standing?: boolean;
		/** The card over the line is the one last tapped into. */
		after?: boolean;
		onAdd: (kind: string) => void;
	}
	let { kinds, sign: given, standing = false, after = false, onAdd }: Props = $props();
	const v = (globalThis as any).__v ?? {};
	const word = $derived(kinds.length === 1 ? kinds[0]!.name : 'Section');
	const sign = $derived(v.label === 'hash' ? given : v.label === 'word' ? `+ ${word}` : '+');

	const t = wording();
	const name = $derived(
		kinds.length === 1 ? t.strings.addCard(kinds[0]!.name) : t.strings.addCardHere
	);
	let rule = $state<HTMLElement>();
	const root = $derived(rule?.closest<HTMLElement>('[data-qm-root]') ?? undefined);
	/** A pick puts the focus in the card it adds. */
	let landed = false;
	let open = $state(false);
	let touched = false;
</script>

<div class={['qm-card-rule', { standing, after: after && v.after }]} bind:this={rule}>
	{#if kinds.length === 1 && !v.menu}
		<button
			type="button"
			class="qm-card-rule-btn"
			aria-label={name}
			data-qm-tip={name}
			data-qm-tip-side="bottom"
			onmousedown={(e) => e.preventDefault()}
			onclick={() => onAdd(kinds[0]!.id)}><span>{sign}</span></button
		>
	{:else if kinds.length}
		<DropdownMenu.Root
			bind:open
			onOpenChange={(now) => {
				if (now) landed = false;
			}}
		>
			<DropdownMenu.Trigger
				class="qm-card-rule-btn"
				onpointerdown={() => (touched = false)}
				onpointerup={(e) => {
					if (v.fix && e.pointerType === 'touch') {
						touched = true;
						e.preventDefault();
					}
				}}
				onclick={(e) => {
					if (touched) {
						touched = false;
						e.preventDefault();
						if (!open) landed = false;
						open = !open;
					}
				}}
				aria-label={name}
				data-qm-tip={name}
				data-qm-tip-side="bottom"><span>{sign}</span></DropdownMenu.Trigger
			>
			<DropdownMenu.Portal to={root}>
				<DropdownMenu.Content
					aria-label={name}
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
						{#if v.hint && kinds.length > 1}<div class="proto-head">
								<span>{t.strings.addCardHere}</span><span>#</span>
							</div>{/if}
						{#each kinds as kind (kind.id)}
							<DropdownMenu.Item
								class="qm-menu-item"
								onSelect={() => {
									landed = true;
									onAdd(kind.id);
								}}
								>{v.hint && kinds.length === 1
									? t.strings.addCard(kind.name)
									: kind.name}{#if v.hint && kinds.length === 1}<span class="proto-end">#</span
									>{/if}</DropdownMenu.Item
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
		cursor: pointer;
		outline: none;
	}
	/* The sign stands in a gap of the page's own tone, which parts the line. */
	.qm-card-rule :global(.qm-card-rule-btn > span) {
		padding: var(--_qm-space) var(--_qm-space-2);
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-page);
		color: var(--_qm-ink-label);
	}
	.qm-card-rule :global(.qm-card-rule-btn:is(:active, :focus-visible, [data-state='open']) > span) {
		color: var(--_qm-ink);
	}
	/* A step over the page's own tone, the surface letting through what it lies on. */
	.qm-card-rule :global(.qm-card-rule-btn[data-state='open'] > span) {
		background: linear-gradient(var(--_qm-surface-hover), var(--_qm-surface-hover)) var(--_qm-page);
	}
	.qm-card-rule :global(.qm-card-rule-btn:focus-visible > span) {
		outline: var(--_qm-ring);
		outline-offset: calc(-1 * var(--_qm-ring-width));
	}
	.qm-card-rule:has(:global(.qm-card-rule-btn:is(:active, :focus-visible, [data-state='open']))) {
		--_line: var(--_qm-ink-label);
	}
	.qm-card-rule-menu {
		min-width: 10rem;
		max-height: var(--bits-dropdown-menu-content-available-height);
		box-sizing: border-box;
		overflow-y: auto;
	}
	.qm-card-rule:not(.standing)
		:global(.qm-card-rule-btn:not(:active, :focus-visible, [data-state='open'], :hover) > span) {
		opacity: 0;
	}
	.proto-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: var(--_qm-space) var(--_qm-space-2);
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label-raised);
	}
	.proto-end {
		margin-inline-start: auto;
		padding-inline-start: var(--_qm-space-3);
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label-raised);
	}
	@media not (hover: hover) {
		.qm-card-rule.after
			:global(.qm-card-rule-btn:not(:active, :focus-visible, [data-state='open']) > span) {
			opacity: 1;
		}
	}
	@media (hover: hover) {
		.qm-card-rule:has(:global(.qm-card-rule-btn:hover)) {
			--_line: var(--_qm-ink-label);
		}
		.qm-card-rule :global(.qm-card-rule-btn:hover > span) {
			opacity: 1;
			color: var(--_qm-ink);
		}
	}
	/* A finger's reach, short of the next card's title. */
	@media (pointer: coarse) {
		.qm-card-rule :global(.qm-card-rule-btn) {
			clip-path: inset(0 0 calc(var(--_qm-tap-min) / 2 - var(--_qm-space-3) - var(--_qm-space)));
		}
	}
	@media (forced-colors: active) {
		.qm-card-rule::before {
			border-image: none;
			background: CanvasText;
		}
	}
</style>
