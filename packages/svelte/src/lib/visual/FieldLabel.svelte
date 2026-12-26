<!--
 A field's label plus its guidance chrome.

 It names the control. A real `<label>`, so a click lands the caret in the field:
 the widest, easiest target in a dense row, and the most conventional affordance a
 form has. `for` reaches a labelable control (the inputs, the enum trigger, the
 switch) and the browser does the rest; a control `for` cannot reach (the prose
 leaf's `contenteditable`, the date field's segments, an array's N inputs) leaves
 `controlId` unset, points `aria-labelledby` back at this label's own `id`, and
 hands the click to `onActivate`. Both halves are needed: `for` on a non-labelable
 element is inert and invalid.

 One non-gating label decoration: the `description`, an info marker raising a themed
 popover ({@link FieldHint}), whatever its length.

 The row is the label's: what qualifies a field is said in its box or over the row, so a
 label in half a phone's column has the whole of it to wrap in. That a default is what
 prints is the value's own step off the ink, and in words the control's description alone.
 Once the field is written over a default, the way back stands over the row's end: one
 button for every control, arriving with the field's hover or focus as the guidance marker
 does, and named for its field.

 The description describes, it does not name. It is parked in an
 always-present visually-hidden node here and the control carries `aria-describedby`: name then
 role then description, which is the announcement the markup visually implies. In
 the name it would instead prepend ~110 characters of guidance (the reference
 quill's median) to every field's label on every focus. Parked rather than read off
 the popover because the popover exists only while open, and a dangling
 `aria-describedby` describes nothing.

 Shared by {@link Field} (scalars, object, prose) and {@link ArrayField} so every
 control's label decorates the same way.
-->
<script lang="ts">
	import FieldHint from './FieldHint.svelte';
	import { nearCap } from './structure.js';
	import { guidanceText } from './guidance.js';
	import { wording } from './strings.js';
	import './controls.css';

	const t = wording();

	interface Props {
		label: string;
		/** The label of a title: heard and not drawn, with the kind of card it titles in its place
		 *  where the title does not say it. */
		over?: { kind?: string };
		/** The labelable control this names: a `for` target. Unset for a control
		 * `for` cannot reach, which takes `id` + `onActivate` instead. */
		controlId?: string;
		/** This label's own id: what such a control's `aria-labelledby` points at. */
		id?: string;
		/** Where the description parks for the control's `aria-describedby`. */
		descriptionId?: string;
		/** Focus handoff for a control `for` cannot reach; a label click calls it. */
		onActivate?: () => void;
		/** Schema `description`, or undefined: the affordance renders only when set. */
		description?: string;
		/** A capped field's character count, drawn at the row's end near the cap. */
		count?: number;
		/** The cap the count is of. */
		max?: number;
		/** The count's own id, for the control's `aria-describedby`. */
		countId?: string;
		/** The field is unset and its `default:` is what prints. */
		defaulted?: boolean;
		/** The id of the words that say so, for the control's `aria-describedby`. */
		defaultId?: string;
		/** Unset the field, where it is written over a `default:` that prints. */
		onReset?: () => void;
		/** Put back the value a Reset just took, in the Reset's place. */
		onUndoReset?: () => void;
	}
	let {
		label,
		over,
		controlId,
		id,
		descriptionId,
		onActivate,
		description,
		count,
		max,
		countId,
		defaulted = false,
		defaultId,
		onReset,
		onUndoReset
	}: Props = $props();

	const resetId = $props.id();
	const counted = $derived(count != null && max != null && nearCap(count, max));
</script>

<div
	class={[
		'qm-field-label-row',
		{ 'qm-visually-hidden': over && over.kind === undefined && !counted }
	]}
>
	{#if over?.kind !== undefined}<span class="qm-field-kind">{over.kind}</span>{/if}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
	<!-- The handler stands in for exactly what `for` would have done, on the controls
	     where `for` is inert. It adds no keyboard surface because it needs none: a
	     label is not a tab stop, and the control it hands focus to is already the
	     keyboard's own way in. -->
	<label
		class={[
			'qm-field-label',
			{ targeted: controlId != null || onActivate != null, 'qm-visually-hidden': over }
		]}
		{id}
		for={controlId}
		onclick={onActivate}
	>
		<span>{label}</span>
	</label>
	{#if defaulted}
		<span class="qm-field-default qm-visually-hidden" id={defaultId}>{t.strings.fieldDefault}</span>
	{/if}
	{#if description}
		<!-- Outside the `<label>`, both of them: a trigger inside it would put its own
		 name in the control's, and the parked copy would put all ~110 characters
		 there. A `<button>` in a label is at least safe from the other hazard:
		 the spec makes a label's activation behaviour do nothing for a click
		 targeted at interactive content inside it; but the naming is reason
		 enough to keep both out. -->
		{#if !over}<FieldHint {description} {label} describedBy={descriptionId} />{/if}
		<span class="qm-visually-hidden" id={descriptionId}>{guidanceText(description)}</span>
	{/if}
	{#if onUndoReset || (!defaulted && onReset)}
		<!-- Named by its own word and then the field's: `Reset Font size`. One button that
		 changes its word, so the way back stands where the press was. -->
		<button
			type="button"
			class={['qm-field-reset qm-tap-floor qm-focus-ring', { undo: !!onUndoReset }]}
			id={resetId}
			aria-labelledby={id ? `${resetId} ${id}` : undefined}
			onclick={onUndoReset ?? onReset}
			><span class="qm-field-reset-word"
				>{onUndoReset ? t.strings.undoAction : t.strings.fieldReset}</span
			></button
		>
	{/if}
	{#if counted && count != null && max != null}
		<span class={['qm-field-count', { full: count === max, over: count > max }]} id={countId}
			>{t.strings.textCount(count, max)}</span
		>
	{/if}
</div>

<style>
	/* The row, not the label, is the field's grid child: `Field`'s subgrid counts
	 two tracks and the hint sits beside the label rather than under it.

	 The marker's box is its glyph (`FieldHint`), so this gap is the whole of what
	 stands between it and the label. */
	.qm-field-label-row {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
		min-width: 0;
	}
	/* Out of the flow, so the field's gap does not stand over the control. */
	.qm-field-label-row:global(.qm-visually-hidden) {
		position: absolute;
	}
	.qm-field-kind {
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-tight);
		color: var(--_qm-ink-label);
	}
	.qm-field-label {
		display: inline-flex;
		align-items: center;
		font-size: var(--_qm-text-label);
		font-weight: var(--_qm-weight-mid);
		line-height: var(--_qm-leading-tight);
		color: var(--_qm-ink-label);
		min-width: 0;
	}
	.qm-field-count {
		margin-inline-start: auto;
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
		font-variant-numeric: tabular-nums;
	}
	.qm-field-count.full {
		color: var(--_qm-ink);
	}
	.qm-field-count.over {
		color: var(--_qm-danger);
	}
	/* Words at the label rung and a step under the label's weight, which names the field
	   where this only acts on it, the row's own weight being that step. It stands at the
	   row's end, ahead of a count where both stand. */
	.qm-field-reset {
		flex: none;
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-tight);
		color: var(--_qm-ink-label);
	}
	.qm-field-reset {
		margin-inline-start: auto;
	}
	/* Over the row and not in it, on the page's own tone, so a label never wraps for a word
	   that is not showing. */
	.qm-field-reset:last-child {
		position: absolute;
		inset-inline-end: 0;
		inset-block-start: 0;
	}
	.qm-field-reset + .qm-field-count {
		margin-inline-start: 0;
	}
	/* Unboxed, as a link in a line is: the row is a line of text, and a chip's floor
	   would stand taller than it (`.qm-tap-floor` carries the target). At rest it is
	   absent, as the guidance marker is and for its reason: a card written over its
	   defaults would otherwise stand the word beside every label. The field that owns
	   the row brings it up (`Field.svelte`). */
	.qm-field-reset {
		padding: 0;
		border: 0;
		border-radius: var(--_qm-radius-inner);
		background: none;
		font-family: inherit;
		cursor: pointer;
		pointer-events: none;
	}
	/* The word fades and the button does not (INVARIANTS §"A tap reaches what it lands on"). */
	.qm-field-reset-word {
		background: var(--_qm-page);
		opacity: 0;
		transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-field-reset:is(:focus-visible, .undo) {
		pointer-events: auto;
	}
	.qm-field-reset:is(:focus-visible, .undo) > .qm-field-reset-word {
		opacity: 1;
	}
	.qm-field-reset.undo {
		color: var(--_qm-ink);
		font-weight: var(--_qm-weight-mid);
	}
	.qm-field-reset:hover {
		color: var(--_qm-ink);
		text-decoration: underline;
	}
	/* A label that lands focus says so. Only when it has somewhere to land: an
	   `ObjectField` property's label names a subform, not one control. */
	.qm-field-label.targeted {
		cursor: pointer;
	}
</style>
