<!--
 The menu a trigger character opens: `/`, which inserts, `@`, which refers, and `#`, which starts a
 card. The leaf's own
 surface, not the shell's: the trigger belongs to one caret in one leaf, so it is mounted by
 `ProseField` beside the view it reads from, unlike the one shell-owned format
 popover that follows whichever leaf is active.

 The model is the codec's (`codec/trigger.ts`: the trigger run, the query, the
 highlighted index, and what each pick does). This component draws it and nothing
 else. The keys are the leaf's keymap for the same reason: the caret stays in the
 contenteditable while the menu is open, so a focus-taking listbox would move the
 selection the insert is measured against. What is left here is mostly the pointer's
 half: buttons that pick, and that swallow their own mousedown so the caret stays put.

 The highlight has one lane: `data-highlighted` marks whichever item the codec's
 index names, and a pointer moving over an item moves that index rather than painting a
 second highlight the keyboard cannot reach (controls.css, the shared menu recipe). A move and
 not an entry: a menu that opens under a resting pointer keeps the keyboard's first row.
 The keyboard's one claim here is the scroll: the arrows move an index, and only the
 chrome knows the port that index has to stay inside.

 Focus never reaches an item, so nothing a screen reader follows says which one is
 highlighted: a polite live region beside the menu speaks the highlighted row and its
 place as the index moves. It is mounted with the leaf, since a region inserted with the
 text it carries is not announced.
-->
<script lang="ts">
	import { Popover } from 'bits-ui';
	import { inlineMath, type RangeAnchor } from '../core/codec/index.js';
	import './controls.css';

	interface Row {
		id: string;
		name: string;
		/** Beside the name, muted, and cut where the row runs out. */
		detail?: string;
		/** At the row's end, muted: what kind of thing it is. */
		kind?: string;
		/** At the row's end, muted: what types it. Seen and not spoken. */
		shorthand?: string;
		/** An equation's TeX, drawn in place of its name. */
		tex?: string;
		/** It stays in sight under the rows that scroll. */
		foot?: boolean;
	}
	interface Props {
		/** The live menu, or `undefined` when closed: the codec's report channel. */
		menu: { rows: Row[]; index: number; anchor: RangeAnchor } | undefined;
		/** The leaf the trigger is in, for the root the menu lands in. */
		leaf: () => HTMLElement | undefined;
		/** The menu's accessible name. */
		label: string;
		/** What the live region says of the highlighted row. */
		position: (name: string, index: number, count: number) => string;
		onPick: (id: string) => void;
		/** A pointer moved onto the row. */
		onPoint: (id: string) => void;
	}
	let { menu, leaf, label, position, onPick, onPoint }: Props = $props();

	let open = $derived(!!menu && menu.rows.length > 0);
	const spoken = $derived(menu?.rows[menu.index]);
	const announced = $derived(
		menu && spoken
			? position(
					[spoken.name, spoken.detail, spoken.kind].filter(Boolean).join(', '),
					menu.index + 1,
					menu.rows.length
				)
			: ''
	);

	/** The root to portal into, resolved from the leaf's own DOM so the menu lands
	 * inside whichever `[data-qm-root]` raised it and inherits the consumer's dials;
	 * `undefined` falls back to bits-ui's `document.body`. */
	const portalTarget = $derived(leaf()?.closest<HTMLElement>('[data-qm-root]') ?? undefined);

	/** Keep the keyboard's cursor in the port: the arrows move an index rather than a
	 *  focus, so a row the list scrolled past has nothing bringing it back. The list's
	 *  own scroll and no `scrollIntoView`, which scrolls every ancestor the row is not
	 *  visible in: a surface not yet placed sits at its root's corner, and the pane
	 *  would scroll there, taking the caret this menu hangs off with it. */
	function followHighlight(surface: HTMLElement): void {
		void menu?.index;
		const row = surface.querySelector('[data-highlighted]');
		if (!row) return;
		const foot = surface.querySelector<HTMLElement>('.foot');
		const port = surface.getBoundingClientRect();
		const { top, bottom } = row.getBoundingClientRect();
		if (top < port.top) surface.scrollTop -= port.top - top;
		else if (row !== foot) {
			const end = port.bottom - (foot?.offsetHeight ?? 0);
			if (bottom > end) surface.scrollTop += bottom - end;
		}
	}

	const drawn = (tex: string) => (into: HTMLElement) => into.replaceChildren(inlineMath(tex));

	/** Swallow the item's own mousedown: without it the browser focuses the item and
	 *  blurs the leaf, taking the trigger run's caret with it. */
	function keepFocus(e: MouseEvent): void {
		e.preventDefault();
	}
</script>

<span class="qm-visually-hidden" aria-live="polite">{announced}</span>

<Popover.Root bind:open>
	<Popover.Portal to={portalTarget}>
		<!-- Hung off the trigger and flush against it: the anchor is the character
		     itself (`codec/trigger.ts`), so the surface's top left corner sits at the line's bottom
		     edge under the character that opened the menu, and stays there as the query is
		     typed. Zero offset, because a gap reads as a surface floating near the caret
		     rather than one growing out of it. -->
		<!-- The boundary is the root the surface portals into, the box that clips it where
		     the consumer scrolls one ({@link FormatPopover} states it in full). -->
		<Popover.Content
			customAnchor={menu?.anchor ?? null}
			collisionBoundary={portalTarget ?? []}
			strategy="absolute"
			side="bottom"
			align="start"
			trapFocus={false}
			sideOffset={0}
			onOpenAutoFocus={(e: Event) => e.preventDefault()}
			onCloseAutoFocus={(e: Event) => e.preventDefault()}
		>
			{#snippet child({ props, wrapperProps, open: raised })}
				<div {...wrapperProps}>
					<!-- `role="group"`, not `listbox`: the caret never leaves the leaf, so no
					     item is ever the focused option an `option` promises, and the buttons
					     carry no roving tabindex. A labelled group of real buttons is the honest
					     description, and it is the shape the format popover already takes.
					     `inert` is the dismissal's other half: a surface on its way out is not
					     a thing to click, tab into, or read. -->
					<div
						{...props}
						{@attach followHighlight}
						class="qm-trigger-menu qm-menu-surface"
						data-qm-root
						role="group"
						aria-label={label}
						inert={!raised}
					>
						{#each menu?.rows ?? [] as row, i (row.id)}
							<button
								type="button"
								class={['qm-menu-item qm-trigger-item', { foot: row.foot }]}
								data-highlighted={i === menu?.index ? '' : undefined}
								onmousedown={keepFocus}
								onclick={() => onPick(row.id)}
								onpointermove={() => i !== menu?.index && onPoint(row.id)}
							>
								<span class={['qm-trigger-name', { alone: !row.detail }]}
									>{#if row.tex}<span {@attach drawn(row.tex)}></span>{:else}{row.name}{/if}</span
								>
								{#if row.detail}<span class="qm-trigger-detail">{row.detail}</span>{/if}
								{#if row.kind}<span class="qm-trigger-end">{row.kind}</span>{/if}
								{#if row.shorthand}<span class="qm-trigger-end" aria-hidden="true"
										>{row.shorthand}</span
									>{/if}
							</button>
						{/each}
					</div>
				</div>
			{/snippet}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>

<style>
	/* The surface, its inset, its item pad and the rung a highlight fills with are all
	   `.qm-menu-surface` / `.qm-menu-item` (controls.css): the same recipe the enum
	   listbox and the card stack's kind menu draw, because all three are lists picked
	   from. What is here is this menu's own: a measure, so a long label does not stretch
	   the surface across the card, and a scroll for a filtered list that stays long. */
	.qm-trigger-menu {
		box-sizing: border-box;
		min-width: 11rem;
		max-width: min(26rem, var(--bits-popover-content-available-width));
		max-height: min(25rem, var(--bits-popover-content-available-height));
		overflow-y: auto;
	}
	/* An item is a row of text, not a glyph: the whole row is the target, and the label
	   is the accessible name with nothing beside it. A button is a button, so the UA's
	   own box is taken back; what is left is the shared item recipe. The fill is not
	   taken back here: a scoped block is unlayered, so a reset would outrank the recipe's
	   highlight; the resting transparent is the recipe's own (controls.css). */
	.qm-trigger-item {
		gap: var(--_qm-space-3);
		width: 100%;
		border: none;
		font: inherit;
		text-align: left;
		white-space: nowrap;
	}
	/* Opaque over the rows that scroll under it, the inset below it too. */
	.qm-trigger-item.foot {
		position: sticky;
		bottom: 0;
		box-shadow: 0 var(--_qm-space) var(--_qm-surface-raised);
	}
	@media (forced-colors: none) {
		.qm-trigger-item.foot {
			background: var(--_qm-surface-raised);
		}
		.qm-trigger-item.foot[data-highlighted] {
			background: linear-gradient(var(--_qm-accent-tint) 0 0), var(--_qm-surface-raised);
		}
	}
	/* The name keeps its width and the detail beside it is what a narrow menu cuts; alone, the
	   name is what is long. */
	.qm-trigger-name {
		flex: none;
		max-width: 60%;
	}
	.qm-trigger-name.alone {
		flex: 0 1 auto;
		max-width: none;
	}
	.qm-trigger-name,
	.qm-trigger-detail {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.qm-trigger-detail {
		min-width: 0;
	}
	.qm-trigger-detail,
	.qm-trigger-end {
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label-raised);
	}
	.qm-trigger-end {
		flex: none;
		margin-inline-start: auto;
	}
</style>
