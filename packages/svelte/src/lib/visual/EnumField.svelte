<!--
 A `type: enum` field → a styled listbox over its `values`, on bits-ui. The list is
 the members, one row each, the current one checked and the `default:`'s tagged.
 Unset, the trigger ghosts the default (muted, shown-never-written) and the default's
 row carries the check, since that is what prints; picking it writes it, so "commit
 the default" stays expressible as genuine intent, and is the way back to it. Where no
 row is, a written value has a last row under a divider, the unset sentinel: it commits
 nothing, clearing to nothing, or to a default the consumer's policy keeps from a pick.

 A member draws humanized, as a field's key does (`net_30` → `Net 30`): the schema
 carries no title for one, and the stored value is a key rather than words. The value
 written is the member itself.

 Styled rather than a native `<select>`: the dropdown list is UA-owned and reaches
 no dial. Listbox semantics and typeahead come with the primitive.
-->
<script lang="ts">
	import { Select } from 'bits-ui';
	import Icon from './icons/Icon.svelte';
	import { wording } from './strings.js';
	import { humanize } from './structure.js';
	import { spacePx } from '../core/rungs.js';
	import './controls.css';

	const t = wording();

	interface Props {
		value: string | undefined;
		values: string[];
		fallback?: string;
		/** The schema's `ui.blank_title`: what the blank draws as, in place of the ask to choose. */
		blankTitle?: string;
		/** An `enum?` cell, which prints `none` unset rather than its blank, and so ghosts
		 *  `strings.optionalGhost` there. */
		optional?: boolean;
		/** The blank may stand, and the closed trigger says so where the quill names no blank. */
		blank?: boolean;
		/** Accessible name for a trigger nothing else names: an object property, whose
		 * name is the field label plus the property's. A field's own trigger takes `id`
		 * instead and is named by the `<label for>` beside it (the trigger is a
		 * `<button>`, so `for` reaches it and a label click opens the list: what the
		 * native `<select>` this replaces would have done). */
		label?: string;
		/** `<label for>` target. Set → the label names this trigger, so `aria-label`
		 * comes off: two names is where implementations disagree about which wins. */
		id?: string;
		/** The field's label element, which names the list as `label` does where it is unset. */
		labelledBy?: string;
		/** The parked `description` (FieldLabel): announced after the name. */
		describedBy?: string;
		onCommit: (v: string | undefined) => void;
		/** Consumer policy: `false` marks an option unavailable, so it can't be picked.
		 * The unset sentinel is exempt: clear-to-default always works. */
		optionAllowed?: (value: string) => boolean;
		/** How a refused option draws: greyed and unpickable, or left out of the list. */
		enumDisallowed?: 'hide' | 'disable';
		/** `value` is a proposal's, not the document's: the list marks it, and every pick
		 *  commits, the proposed member's included, so a pick answers the proposal. */
		proposing?: boolean;
	}
	let {
		value,
		values,
		fallback,
		blankTitle,
		optional = false,
		blank = false,
		label,
		id,
		labelledBy,
		describedBy,
		onCommit,
		optionAllowed,
		enumDisallowed = 'disable',
		proposing = false
	}: Props = $props();

	// The sentinel's option value: a namespaced marker that no schema-authored
	// enum member would ever be (`values` are classification markings, seal ids, and
	// the like), so it never collides with a real option.
	const UNSET = '__qm_unset__';
	/** What the primitive holds while a proposal stands: no option, so every pick changes it. */
	const PROPOSED = '__qm_proposed__';

	// Driven controlled (`value` + `onValueChange`, never `bind:`) so reconciliation
	// stays the package's rather than the primitive's.
	let local = $derived(value ?? UNSET);

	/** A blank is a value where the quill names it (`ui.blank_title`), and else is asked for. */
	const named = (v: string | undefined) => (v ? humanize(v) : blankTitle || t.strings.enumChoose);

	const unset = $derived(local === UNSET);
	/** The ghost is a member the render prints, rather than a word for the blank or for
	 *  `none`: it draws at the default rung (theme.css). */
	const ghostsMember = $derived(!optional && !!fallback);
	const ghostText = $derived(optional ? t.strings.optionalGhost : named(fallback));
	/** A row of the list gives the default back. */
	const defaultOffered = $derived(
		ghostsMember && values.includes(fallback!) && optionAllowed?.(fallback!) !== false
	);
	/** The sentinel's row says where it goes: back to the default, or to nothing. */
	const reset = $derived(ghostsMember ? t.strings.enumReset : t.strings.enumClear);
	/** The member the list checks: the pick, or the default that prints while unset. */
	const checked = $derived(unset ? (ghostsMember ? fallback : undefined) : local);
	/** A written blank with no name of its own draws words, and no value. */
	const asks = $derived(!local && !blankTitle);
	/** What the closed trigger shows: the pick, or the ghosted default while unset. */
	const shown = $derived(
		blank && !ghostsMember && !blankTitle
			? t.strings.optionalGhost
			: unset
				? ghostText
				: named(local)
	);

	/** The root to portal into: `document.body` would escape the consumer's dials
	 * along with the editor's subtree. `undefined` falls back to bits-ui's default. */
	let wrapEl = $state<HTMLElement | undefined>(undefined);
	const portalTarget = $derived(wrapEl?.closest<HTMLElement>('[data-qm-root]') ?? undefined);

	const listId = $props.id();
</script>

<span class="qm-select-wrap" bind:this={wrapEl}>
	<!-- `allowDeselect={false}`: the unset sentinel is the clear-to-default
	 affordance, so the primitive's own deselect must stay off. It reports a
	 deselect as `''`, the boundary's blank: a written value, where the sentinel's
	 clear is an absence. -->
	<Select.Root
		type="single"
		allowDeselect={false}
		value={proposing ? PROPOSED : local}
		onValueChange={(v) => {
			if (v == null || v === PROPOSED) return;
			local = v;
			// Sentinel → unset (parent `removeField`, default renders); any real pick
			// (incl. the default value) → a genuine write.
			onCommit(v === UNSET ? undefined : v);
		}}
	>
		<!-- `combobox`, where the primitive leaves a button: a button's name is its label alone, so
		     its value went unsaid, and it takes no `aria-activedescendant`, so the options did too. -->
		<Select.Trigger
			class="qm-select qm-control-box qm-focus-ring"
			role="combobox"
			aria-controls={listId}
			{id}
			aria-label={id ? undefined : label}
			aria-describedby={describedBy}
			data-ghosted={unset && ghostsMember ? 'default' : unset || asks ? '' : undefined}
		>
			<span class="qm-select-shown">{shown}</span>
			<Icon name="chevron-down" class="qm-select-chevron" />
		</Select.Trigger>
		<Select.Portal to={portalTarget}>
			<Select.Content
				id={listId}
				collisionBoundary={portalTarget ?? []}
				strategy="absolute"
				align="start"
				sideOffset={spacePx(wrapEl)}
				aria-labelledby={labelledBy}
				aria-label={labelledBy ? undefined : label}
			>
				<!-- The list portals out of the trigger's DOM but into the nearest
				     `[data-qm-root]`, and carries the marker itself, like FormatPopover.
				     That root is the boundary a flip is measured against too, being the box
				     that clips the surface where the consumer scrolls one; the viewport
				     default knows nothing of that. The pill is this
				     element (not the primitive's) because scoped CSS keys off which
				     component owns the markup: a `class` passed to a primitive is a
				     plain string and never picks up the scoping hash. -->
				<div class="qm-menu-surface qm-select-content" data-qm-root>
					<Select.Viewport>
						<!-- A refused option still draws under `'disable'`, and under either
						     policy when it is the one selected: a listbox whose selected value
						     has no row shows nothing for what the document says, and offers none
						     for the primitive to mark, type-ahead to, or key onto.
						     Off `local`, not `value`: the
						     row that exists is the row the control has selected, through the
						     window where an own pick has not reconciled back. -->
						{#each values as v (v)}
							{@const allowed = optionAllowed?.(v) !== false}
							{#if allowed || enumDisallowed === 'disable' || v === local}
								<Select.Item
									class="qm-menu-item qm-select-item"
									value={v}
									label={named(v)}
									disabled={!allowed}
									data-checked={v === checked ? '' : undefined}
								>
									<span class="qm-select-check" aria-hidden="true">
										{#if v === checked}<Icon name="check" />{/if}
									</span>
									<span class="qm-select-label">{named(v)}</span>
									{#if ghostsMember && v === fallback}
										<span class="qm-select-tag">{t.strings.enumUnsetTag}</span>
									{/if}
								</Select.Item>
							{/if}
						{/each}
						<!-- Unset, the list's check already stands where the sentinel would land. -->
						{#if !unset && !defaultOffered}
							<div class="qm-select-divider" aria-hidden="true"></div>
							<Select.Item
								class="qm-menu-item qm-select-item qm-select-unset"
								value={UNSET}
								label={reset}
							>
								<span class="qm-select-check" aria-hidden="true"></span>
								<span class="qm-select-ghost">{reset}</span>
							</Select.Item>
						{/if}
					</Select.Viewport>
				</div>
			</Select.Content>
		</Select.Portal>
	</Select.Root>
</span>

<style>
	/* A primitive renders its own element, which a scoped selector cannot reach:
	 styled through the wrapper with `:global`. */
	/* The box is `.qm-control-box` (controls.css), carried on the primitive's own
	   element the same way `.qm-focus-ring` is; only what a trigger adds over a typed
	   value's box is here. */
	.qm-select-wrap :global(.qm-select) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--_qm-space);
		width: 100%;
		box-sizing: border-box;
		text-align: left;
		cursor: pointer;
	}
	.qm-select-wrap {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
	}
	/* A value longer than its box wraps, so it is read whole where a cut one reads as another
	   choice's start. `min-width` lets the text shrink to where it wraps, and the glyph beside
	   it keeps its rung. */
	.qm-select-shown {
		align-self: start;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	/* The chevron is chrome, so it takes the label rung the other chrome glyphs take: at
	   `ink` beside a written value it read as part of the value. */
	.qm-select-wrap :global(.qm-select-chevron) {
		flex-shrink: 0;
		color: var(--_qm-ink-label);
		width: var(--_qm-glyph-control);
		height: var(--_qm-glyph-control);
	}
	/* The focus ring rides `.qm-focus-ring` on the trigger (controls.css). */
	/* Shown-never-written: the closed control reads muted while unset, at the rung of
	   what it shows — the default member the render prints, or a word for the blank. */
	.qm-select-wrap :global(.qm-select[data-ghosted]) {
		color: var(--_qm-ink-label);
	}
	.qm-select-wrap :global(.qm-select[data-ghosted='default']) {
		color: var(--_qm-ink-default);
	}
	/* The open list is `.qm-menu-surface` and its rows `.qm-menu-item` (controls.css):
	 the lift, the inset and the highlight are the shared menu recipe. What a listbox
	 adds over a menu is here: it spans its trigger rather than its own content, it
	 scrolls past a screenful, and it marks the value already stored. */
	.qm-select-content {
		box-sizing: border-box;
		min-width: var(--bits-select-anchor-width);
		max-width: var(--bits-select-content-available-width);
		max-height: min(16rem, var(--bits-select-content-available-height));
		overflow-y: auto;
	}
	/* A row is a check track, the member, and the default's tag at the end. */
	.qm-select-content :global(.qm-select-item) {
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
	}
	.qm-select-check {
		flex-shrink: 0;
		display: inline-flex;
		width: var(--_qm-glyph-control);
		height: var(--_qm-glyph-control);
	}
	.qm-select-check :global(svg) {
		width: 100%;
		height: 100%;
	}
	.qm-select-label {
		flex: 1;
		min-width: 0;
	}
	.qm-select-divider {
		height: var(--_qm-border-width);
		margin: var(--_qm-space) var(--_qm-space-2);
		background: var(--_qm-border);
	}
	/* Consumer policy, for a refused option the list still draws: offered, unpickable. */
	.qm-select-content :global(.qm-select-item[data-disabled]) {
		opacity: var(--_qm-opacity-muted);
		cursor: default;
	}
	.qm-select-ghost {
		color: var(--_qm-ink-label);
	}
	/* A step down the size ramp, which is what says this is chrome and the member beside
	   it is the value. The ink is the label rung, there being none under it to take
	   (theme.css, "nothing under the last"). */
	.qm-select-tag {
		flex-shrink: 0;
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
</style>
