<!--
 One card, a stretch of the page: its title, its top-level objects (or legacy `ui.group`s)
 as an accordion, its fields packed by `ui.compact`, and its body. `document` takes no controls,
 and a title only where its quill declares one. Every prose leaf takes a parent-built live address, so a card
 reorder re-targets its commits without a remount.
-->
<script lang="ts">
	import { wording } from './strings.js';

	// Ambient from the editor root, with the package's English off-tree, so this
	// component renders standalone too.
	const t = wording();
	import type { Document, Quill, Addr, Diagnostic, PathStep } from '@quillmark/wasm';
	import type { Wrote } from '../core/codec/field.js';
	import type { EditorErrorHandler } from '../core/errors.js';
	import { schemaOf } from '../core/schema.js';
	import type { LeafRegistry } from './leaves.js';
	import type { CardModel, FieldModel, FieldSpan, RunTail } from './structure.js';
	import {
		placeFields,
		humanize,
		initialExpandedGroup,
		kindTitle,
		mountKey,
		titleOf
	} from './structure.js';
	import { holdStill } from './hold.js';
	import { glide, still } from './glide.js';
	import { stuckHeader } from './stuck.svelte.js';
	import type { FieldDomIds } from './domid.js';
	import Field, { type FieldHeading } from './Field.svelte';
	import FieldHint from './FieldHint.svelte';
	import { guidanceText } from './guidance.js';
	import ProseField from './ProseField.svelte';
	import CardControls from './CardControls.svelte';
	import DiagnosticList from './DiagnosticList.svelte';
	import { review } from './review.svelte.js';
	import type { CardKind, KindCut, SectionCut } from '../core/codec/index.js';

	/** The per-card operation bundle the VisualEditor builds (all resolve id→index lazily). */
	interface CardOps {
		makeAddr: (field?: string) => Addr;
		leafKey: (field?: string) => string;
		domIds: (field?: string) => FieldDomIds;
		panelId: (group: string) => string;
		commit: (name: string, value: unknown) => void;
		/** Whether `value`, the field's as it draws, is a draft the document does not hold. */
		drafted: (name: string, value: unknown) => boolean;
		/** `held`: the control a pointer pressed, which the move keeps in place. */
		move: (dir: -1 | 1, held?: HTMLElement) => void;
		remove: (pressed: boolean) => void;
		/** Start a card at the paragraph `cut` names; false where the document's cards are no
		 *  sections. */
		split: (cut: SectionCut) => boolean;
		sectionKind: string | undefined;
		/** The kinds of card `#` offers in the body. */
		offered: readonly CardKind[];
		/** Start a card of `kind` where `cut` parts this one's body. */
		start: (kind: string, cut: KindCut) => boolean;
		/** Go from the title to the card's text, or its first field without one. */
		past: () => void;
		/** Take this card into the one before it; false where that has no body, or this one holds a
		 *  field the text could not keep. */
		join: () => boolean;
		retype: (kind: string) => void;
		diagFor: (field?: string) => Diagnostic[] | undefined;
		/** Consumer enum-option policy for a field, or for an enum `steps` down inside it;
		 *  true when no hook set. */
		enumAllowed: (field: string, value: string, steps?: readonly PathStep[]) => boolean;
	}

	interface Props {
		card: CardModel;
		doc: Document;
		quill: Quill;
		isFirst: boolean;
		isLast: boolean;
		kinds: string[];
		ops: CardOps;
		enumDisallowed?: 'hide' | 'disable';
		onFocus?: (addr: Addr, steps?: readonly PathStep[]) => void;
		onCaretMove?: (addr: Addr, pos: number) => void;
		onChange?: (addr: Addr, wrote: Wrote) => void;
		onError?: EditorErrorHandler;
		/** Every field in this card registers its landing handle here, which is what the
		 *  editor's `focusField`/`setCaret` resolve a `DocPath` to. */
		leaves?: LeafRegistry;
		/** Words the header carries beside its controls, as a review's tag on a card it would
		 *  take out. */
		tag?: string;
		/** The body is the last thing on the page, and the room under it is its to click into. */
		last?: boolean;
	}
	let {
		card,
		doc,
		quill,
		isFirst,
		isLast,
		kinds,
		ops,
		enumDisallowed,
		onFocus,
		onCaretMove,
		onChange,
		onError,
		leaves,
		tag,
		last = false
	}: Props = $props();

	const reviewing = review();

	/** What names the card to assistive tech, on its section and its controls. */
	const named = $derived(card.unschemable ? humanize(card.kind) : card.title.trim() || card.name);

	/** Whether the header names the card's kind over its title: where the quill has others to tell
	 *  it from, unless the title says it. A blank title the page does not print stands as the
	 *  kind's name. */
	const kindName = $derived(kindTitle(schemaOf(quill)[card.kind], card.kind));
	const kindApart = $derived.by(() => {
		if (card.isDocument || kinds.length < 2) return false;
		const says = card.title.trim() || (card.printsTitle ? '' : kindName);
		return says.toLowerCase() !== kindName.toLowerCase();
	});
	/** The same as the caret entered the title, held until it leaves, so the line stands still
	 *  under what is typed. */
	let entered = $state<boolean>();
	const kindShown = $derived(entered ?? kindApart);
	function onHeaderFocusout(e: FocusEvent & { currentTarget: HTMLElement }): void {
		const to = e.relatedTarget;
		if (!(to instanceof Node && e.currentTarget.contains(to))) entered = undefined;
	}
	// A press beside a short title's words, in the width that is the title's, enters it.
	function onHeaderMousedown(e: MouseEvent & { currentTarget: HTMLElement }): void {
		if (e.button !== 0 || (e.target as HTMLElement).closest('.ProseMirror, button')) return;
		e.preventDefault();
		e.currentTarget.querySelector<HTMLElement>("[contenteditable='true']")?.focus();
	}
	function onHeaderKeydown(e: KeyboardEvent): void {
		if (!title || e.isComposing || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
		if (!(e.target as HTMLElement).closest('.ProseMirror')) return;
		if (e.key === 'Enter') {
			e.preventDefault();
			e.stopPropagation();
			ops.past();
		} else if (e.key === 'Backspace') {
			const at = leaves?.prose(ops.leafKey(title.name))?.selectionRange();
			if (!at || at.from !== 0 || at.to !== 0 || !ops.join()) return;
			e.preventDefault();
			e.stopPropagation();
		}
	}
	let bodyField = $state<ProseField | undefined>(undefined);
	const intoEnd = (e: MouseEvent): void => {
		if (e.button !== 0) return;
		e.preventDefault();
		leaves?.prose(ops.leafKey(undefined))?.arrive(-1);
	};
	// A press in the body's margin, the region's own padding or the leaf's wrapper, lands a
	// caret at the nearest text, so the whole region past the fields is the body's target.
	function onBodyMousedown(e: MouseEvent): void {
		if (e.button !== 0) return;
		const leaf = e.currentTarget as HTMLElement;
		if (e.target !== leaf && e.target !== leaf.firstElementChild) return;
		e.preventDefault();
		bodyField?.focusAt(e.clientX, e.clientY);
	}
	const title = $derived(titleOf(card.sections));
	/** The bibliography, a button after the sections where it draws one (`BibliographyField`). */
	const works = $derived(
		card.sections.flatMap((s) => s.fields).find((f) => f.control === 'bibliography')
	);
	const ungrouped = $derived(
		card.sections
			.filter((s) => s.group == null && s.fields[0] !== title)
			.map((s) => ({ ...s, fields: s.fields.filter((f) => f !== works) }))
			.filter((s) => s.fields.length)
	);
	const grouped = $derived(card.sections.filter((s) => s.group != null));

	// A schema that declares no fields still gets a body, and an empty payload block would
	// stand the card's gap twice.
	const hasMeta = $derived(ungrouped.length > 0 || grouped.length > 0 || !!works);

	// The open section, one to a card, seeded once at the mount (`initialExpandedGroup`).
	// Card is keyed by stable id, so it survives the VisualEditor re-derive that reassigns
	// `card` and resets only on a remount.
	// svelte-ignore state_referenced_locally
	let open = $state(initialExpandedGroup(card.sections, card.hasBody, card.values));
	let headers = $state<Record<string, HTMLButtonElement | undefined>>({});
	let panels = $state<Record<string, HTMLElement | undefined>>({});
	let groupsEl = $state<HTMLElement | undefined>(undefined);
	$effect(() => {
		const root = groupsEl;
		return () => root && still(root);
	});
	/**
	 * Open `group` in place of the open one, or none. A closing panel goes `inert` with
	 * whatever it held still focused, and `inert` does not say where focus should go (the
	 * browser drops it on the body), so the close hands focus to its header, which is what
	 * reopens the section.
	 */
	function openOnly(group: string | null): void {
		if (open !== null && open !== group && panels[open]?.contains(document.activeElement))
			headers[open]?.focus();
		open = group;
	}
	/** The last pointer press on a header. */
	let lastPress: { group: string; x: number; y: number; at: number } | undefined;
	/** Whether `e` is the second half of a double tap whose first half reflowed the pills and
	 *  put another one under the finger. */
	function strayed(group: string, e: MouseEvent): boolean {
		// `detail` is 0 for a press no pointer made.
		if (e.detail === 0) return false;
		const was = lastPress;
		lastPress = { group, x: e.clientX, y: e.clientY, at: e.timeStamp };
		return (
			was !== undefined &&
			was.group !== group &&
			e.timeStamp - was.at < 500 &&
			Math.hypot(e.clientX - was.x, e.clientY - was.y) < 16
		);
	}
	/** A header press opens its section alone or closes it. The header is the anchor: a section
	 *  closing above it would otherwise carry it out from under the pointer (`hold.ts`). The
	 *  sections are laid out as they end at once, and drawn there from where they stood
	 *  (`glide.ts`); the hold is outside, so what it first measures is the header as drawn. */
	function toggleGroup(group: string, e: MouseEvent): void {
		if (strayed(group, e)) return;
		holdStill(headers[group], () => glide(groupsEl, () => openOnly(open === group ? null : group)));
	}

	/**
	 * Open the group holding leaf `key`: a caret placed in a collapsed panel does not
	 * land at all. `VisualEditor.setCaret` calls this on every card and then waits a
	 * flush before landing, since `inert` clears when the panel renders open, not when
	 * the state is written.
	 *
	 * The move is instant, and ends one still under way, because that same flush is when the
	 * landing measures its target: a section mid-flight is not yet where it ends, and the trip
	 * would be computed against it. The motion explains a header click, and a click in the
	 * preview is not one.
	 *
	 * A call, not a prop: a reveal is an event, and modelling it as state needs a
	 * fresh-identity wrapper to re-fire and an `untrack` to keep the per-keystroke
	 * re-derive from reopening a panel under the user.
	 */
	export function revealLeaf(key: string): void {
		const section = grouped.find((s) => s.fields.some((f) => ops.leafKey(f.name) === key));
		if (!section?.group) return;
		if (groupsEl) still(groupsEl);
		openOnly(section.group);
	}

	let el = $state<HTMLElement | undefined>(undefined);
	/**
	 * Bring this card into view after the structure mutation that placed it: `center` for
	 * an insert, `nearest` for a reorder. The reduced-motion guard is JS rather than the
	 * CSS the panels use: a scroll's behaviour is an argument, not a transition a
	 * media query can cancel.
	 *
	 * The caller is what waits out a reorder's own trip before asking: the run holds the
	 * slot this card sits in, and the slot is the stack's (`VisualEditorInner`).
	 */
	export function scrollIntoViewCard(block: ScrollLogicalPosition): void {
		const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block });
	}
	/** Focus the title, or the header's first live control on a recovery shell, which has no title
	 *  to focus. */
	export function focusHeader(): void {
		const [title, control] = [
			"[contenteditable='true']",
			"button:not(.qm-field-hint, :disabled, [aria-disabled='true'])"
		].map((live) =>
			[...(el?.querySelectorAll<HTMLElement>(`.qm-card-header ${live}`) ?? [])].find(
				(c) => c.checkVisibility?.() ?? true
			)
		);
		(title ?? control)?.focus();
	}
</script>

<!-- `data-qm-card` names the island for a floating surface that has to stay inside one
 ({@link FieldHint}): a surface portals to `[data-qm-root]`, so the card is not its
 ancestor and nothing else marks the box its guidance belongs in. Its value is the card's
 kind, `document` for the document card, which is the one schema-named hook a host's stylesheet
 is promised (THEMING §"What a stylesheet may aim at"). Named, the section is a region,
 so a reader moving by landmark hears each card by the title its header shows; `document`
 shows none and stays the unnamed form the regions follow. -->
<section
	bind:this={el}
	class={[
		'qm-card',
		{
			'qm-document': card.isDocument,
			'qm-unschemable': card.unschemable,
			'qm-last': last
		}
	]}
	data-qm-card={card.kind}
	aria-label={card.isDocument ? undefined : named}
>
	{#if card.unschemable}
		{@render recoveryShell()}
	{:else}
		{#if !card.isDocument}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<header
				class={['qm-card-header', { 'qm-card-header-kind': kindShown }]}
				onfocusin={() => (entered ??= kindApart)}
				onfocusout={onHeaderFocusout}
				onmousedown={onHeaderMousedown}
				onkeydowncapture={onHeaderKeydown}
				{@attach stuckHeader}
			>
				<!-- Before the title, so Tab from it goes on to what the card holds. -->
				{@render controls(named)}
				{#if title}{@render titleLeaf(title)}{/if}
			</header>
		{:else if title}
			<div class="qm-page-title">{@render titleLeaf(title)}</div>
		{/if}

		<div class="qm-card-body">
			{#if hasMeta}
				<div class="qm-card-meta">
					{#each ungrouped as section (section.group ?? '_ungrouped')}
						<div class="qm-section">
							{@render sectionFields(section.fields)}
						</div>
					{/each}

					<!-- One open at a time. Rendered only when a card has groups or a bibliography, so an
				     empty stack does not stand a gap under the ungrouped fields. -->
					{#if grouped.length || works}
						<div class="qm-groups" bind:this={groupsEl}>
							{#each grouped as section (section.group)}
								{@const group = section.group as string}
								{@const isOpen = open === group}
								{@const flagged =
									!isOpen && section.fields.some((f) => ops.diagFor(f.name)?.length)}
								{@const reviewed =
									!isOpen && section.fields.some((f) => reviewing.marks(ops.leafKey(f.name)))}
								{@const panelId = ops.panelId(group)}
								{@const headIds = section.head ? ops.domIds(section.head.name) : undefined}
								{@const headHint = section.head?.description}
								<div class={['qm-group', { 'qm-open': isOpen }]}>
									<!-- A panel's object, or an object alone in its section, is named by the
								     header, which takes its label id and parks its description: the field
								     draws no label of its own to say the section's name twice. -->
									<div class="qm-group-head">
										<button
											type="button"
											class="qm-group-header qm-focus-ring"
											id={headIds?.label}
											bind:this={headers[group]}
											aria-expanded={isOpen}
											aria-controls={panelId}
											aria-describedby={headHint ? headIds?.description : undefined}
											onclick={(e) => toggleGroup(group, e)}
										>
											{section.label}
											{#if flagged}
												<!-- A closed panel draws none of its fields, so what they would say is
												     marked on the header that opens them. -->
												<span class="qm-flag" aria-hidden="true"></span>
												<span class="qm-visually-hidden">{t.strings.groupFlagged}</span>
											{/if}
											{#if reviewed}
												<span class="qm-flag qm-flag-reviewed" aria-hidden="true"></span>
												<span class="qm-visually-hidden">{t.strings.groupReviewed}</span>
											{/if}
										</button>
										{#if headIds && headHint}
											<!-- Not beside a pill, whose end the marker's target would take. -->
											{#if isOpen}
												<FieldHint
													description={headHint}
													label={section.label}
													describedBy={headIds.description}
												/>
											{/if}
											<span class="qm-visually-hidden" id={headIds.description}
												>{guidanceText(headHint)}</span
											>
										{/if}
									</div>
									<!-- The panel is clipped, not unmounted, so without `inert` every field
								     in a hidden section keeps its place in the tab order and in the a11y
								     tree, under a header announcing `aria-expanded="false"`. -->
									<div
										class="qm-group-panel"
										id={panelId}
										inert={!isOpen}
										bind:this={panels[group]}
									>
										<div class="qm-group-panel-inner">
											{@render sectionFields(section.fields, section.head)}
										</div>
									</div>
								</div>
							{/each}
							{#if works}
								<div class="qm-works">
									{#key mountKey(works.name, works.schema)}{@render leaf(works, 'full')}{/key}
								</div>
							{/if}
						</div>
					{/if}
				</div>
			{/if}

			<!-- Unframed: the body lies on the page where every other typed value is raised off it,
		 which is what makes it read as the document instead of as one more field. -->
			{#if card.hasBody}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div class="qm-body-leaf" onmousedown={onBodyMousedown}>
					<ProseField
						bind:this={bodyField}
						{doc}
						{quill}
						addr={ops.makeAddr(undefined)}
						onSection={ops.split}
						sectionKind={ops.sectionKind}
						cardKinds={ops.offered}
						onKind={ops.start}
						unframed
						label={t.strings.bodyLabel}
						placeholder={card.bodyGhost}
						placeholderInvites
						leafKey={ops.leafKey(undefined)}
						{onFocus}
						{onCaretMove}
						{onChange}
						{onError}
						{leaves}
					/>
					<DiagnosticList diagnostics={ops.diagFor(undefined)} />
				</div>
				{#if last}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div class="qm-body-rest" onmousedown={intoEnd}></div>
				{/if}
			{/if}
		</div>
	{/if}
</section>

{#snippet leaf(
	f: FieldModel,
	span: FieldSpan,
	tail?: RunTail,
	headed = false,
	heading?: FieldHeading
)}
	<Field
		field={f}
		{span}
		{tail}
		{headed}
		{heading}
		value={card.values[f.name]}
		drafted={ops.drafted(f.name, card.values[f.name])}
		provenance={card.provenance[f.name]}
		{doc}
		{quill}
		addr={ops.makeAddr(f.name)}
		leafKey={ops.leafKey(f.name)}
		domIds={ops.domIds(f.name)}
		onCommitScalar={(v) => ops.commit(f.name, v)}
		optionAllowed={(v, steps) => ops.enumAllowed(f.name, v, steps)}
		{enumDisallowed}
		{onFocus}
		{onCaretMove}
		{onChange}
		{onError}
		{leaves}
		diagnostics={ops.diagFor(f.name)}
	/>
{/snippet}

{#snippet sectionFields(fields: FieldModel[], head?: FieldModel)}
	<div class="qm-fields qm-tracks">
		{#each placeFields(fields) as { field: f, span, tail } (mountKey(f.name, f.schema))}
			{@render leaf(f, span, tail, f === head)}
		{/each}
	</div>
{/snippet}

{#snippet titleLeaf(f: FieldModel)}
	{#key mountKey(f.name, f.schema)}
		{@render leaf(f, 'full', undefined, false, {
			label: card.isDocument ? t.strings.documentTitle : t.strings.cardTitle,
			standIn: card.printsTitle ? t.strings.cardTitle : card.name,
			prints: card.printsTitle,
			kind: kindShown ? kindName : undefined
		})}
	{/key}
{/snippet}

{#snippet controls(name: string)}
	<div class="qm-card-header-right">
		{#if tag}<span class="qm-card-tag">{tag}</span>{/if}
		<CardControls {isFirst} {isLast} {name} onMove={ops.move} onDelete={ops.remove} />
	</div>
{/snippet}

<!-- A card whose `kind` has no schema stays visible and removable, its fields, body and
 `$ext` intact in the Document, so it is never a data trap. A retype swaps the kind and
 leaves payload and body untouched, so it drops no field; with no kinds to offer, delete
 is the only exit. -->
{#snippet recoveryShell()}
	<header class="qm-card-header">
		<span class="qm-card-title-static">{humanize(card.kind)}</span>
		{@render controls(humanize(card.kind))}
	</header>
	<div class="qm-card-recovery">
		<p class="qm-recovery-note">
			{t.strings.unknownKind(card.kind)}
		</p>
		{#if kinds.length}
			<label class="qm-recovery-retype">
				{t.strings.retypeLabel}
				<select
					class="qm-control-box qm-focus-ring"
					onchange={(e) => {
						const el = e.currentTarget as HTMLSelectElement;
						if (el.value) ops.retype(el.value);
					}}
				>
					<option value="" disabled selected>{t.strings.retypePlaceholder}</option>
					{@render kindOptions()}
				</select>
			</label>
		{/if}
	</div>
{/snippet}

{#snippet kindOptions()}
	{#each kinds as k (k)}
		<option value={k}>{kindTitle(schemaOf(quill)[k], k)}</option>
	{/each}
{/snippet}

<style>
	/* A stretch of the page and no plane of its own: the rule over it and its title are what
	 say a card starts here (`VisualEditorInner` draws the rule), and everything in it starts
	 and ends on the page's one column. The ground is inherited down to the header, which
	 rides over what scrolls under it. */
	.qm-card {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space);
		background: inherit;
	}
	.qm-page-title {
		margin-block-end: var(--_qm-space);
	}
	/* The title takes the width and wraps in it; the controls stand on its first line. So a
	 long name is read whole at any width, and no control moves as it is typed. The header is
	 the container its controls read (`CardControls`): what they fold for is its width.

	 In a pane (`--title-hold`, `VisualEditorInner`) the name holds the top while its card is
	 read, on one line however many it wraps to at rest (`stuck.svelte.ts`), and a caret in it
	 opens it whole again. A page the host scrolls may hold chrome of its own there, so its
	 headers scroll with it. The block pad is the room the ring and the letters' descenders keep
	 off what slides under, and the margin takes it back. */
	.qm-card-header {
		position: var(--title-hold, relative);
		top: 0;
		/* Over a list's own lines, which are raised off its rows. */
		z-index: 3;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--_qm-space-2);
		padding-block: var(--_qm-space);
		margin-block: calc(-1 * var(--_qm-space));
		background: inherit;
		container-type: inline-size;
		/* What the title gives up to the controls set over its row. */
		--controls-room: calc(var(--_qm-tap-min) + var(--_qm-space-2));
	}
	/* The rule over a card says where it starts, so its title stands close to what it titles: what a
	 tap target is taller than the title's line overhangs both. */
	.qm-card-header:not(.qm-card-header-kind) {
		margin-block: calc(
			-1 * var(--_qm-space) -
				max(0px, (var(--_qm-tap-min) - var(--_qm-text-title) * var(--_qm-leading-tight)) / 2)
		);
	}
	/* What follows here is a sentence, which the header would cover. */
	.qm-card-header:has(+ .qm-card-recovery) {
		margin-block-end: calc(-1 * var(--_qm-space));
	}
	.qm-card-header + .qm-card-body > .qm-card-meta {
		margin-block-start: var(--_qm-space);
	}
	.qm-card-header + .qm-card-body > .qm-body-leaf:first-child {
		padding-block-start: var(--_qm-space);
	}
	/* The title's first line and a control's floor are centred on each other, and whichever is
	 the shorter takes the difference: the title as its block pad, the controls as their drop. */
	.qm-card-header > :global(*) {
		--title-line: calc(var(--_qm-text-title) * var(--_qm-leading-tight));
		--title-pad: max(0px, calc((var(--_qm-tap-min) - var(--title-line)) / 2));
		--controls-drop: max(0px, calc((var(--title-line) - var(--_qm-tap-min)) / 2));
	}
	.qm-card-header::after {
		content: '';
		position: absolute;
		inset-inline: 0;
		inset-block-start: 100%;
		height: var(--_qm-space-3);
		border-image: linear-gradient(var(--_qm-page), transparent) 0 fill / 0 / 0 100vw;
		opacity: 0;
		pointer-events: none;
	}
	/* Held, its ground and the fade under it run to the pane's edges, as a wide table under them
	 does, each drawn as an outset, which adds no width to scroll. */
	.qm-card-header:global([data-stuck]) {
		border-image: linear-gradient(var(--_qm-page), var(--_qm-page)) 0 fill / 0 / 0 100vw;
	}
	.qm-card-header:global([data-stuck])::after {
		opacity: 1;
	}
	.qm-card-tag {
		font-size: var(--_qm-text-label);
		font-weight: var(--_qm-weight-mid);
		color: var(--_qm-ink-label);
	}
	.qm-card-header-right {
		display: flex;
		flex: none;
		order: 1;
		/* Over the kind's line, which runs under them. */
		z-index: 1;
		align-items: center;
		gap: var(--_qm-space-2);
		margin-block-start: var(--controls-drop);
		/* The overhang is the tap target's own centring given back, so the last glyph ends on
		 the page's column rather than the pad around it. */
		margin-inline-end: calc(-1 * (var(--_qm-tap-min) - var(--_qm-glyph-control)) / 2);
	}
	@media (pointer: coarse) {
		.qm-card-header-right {
			--_qm-glyph-control: 18px;
		}
	}
	.qm-card-header > :global(.qm-field) {
		flex: 1;
		align-self: stretch;
		padding-block: var(--title-pad);
		cursor: text;
	}
	/* Under its kind, the title has the whole width and the controls stand centred on the
	 kind's line. */
	.qm-card-header-kind > :global(.qm-field) {
		padding-block: 0;
	}
	.qm-card-header-kind > .qm-card-header-right {
		position: absolute;
		inset-inline-end: 0;
		margin-block-start: calc(
			(var(--_qm-text-label) * var(--_qm-leading-tight) - var(--_qm-tap-min)) / 2
		);
	}
	.qm-card-header-kind > :global(.qm-field > .qm-field-label-row) {
		padding-inline-end: var(--controls-room);
	}
	/* Held at the top it is the title alone, one line of it beside the controls. */
	.qm-card-header:global([data-stuck]):not(:focus-within) > :global(.qm-field) {
		min-width: 0;
		padding-block: var(--title-pad);
	}
	.qm-card-header-kind:global([data-stuck]):not(:focus-within) > :global(.qm-field) {
		padding-inline-end: var(--controls-room);
	}
	.qm-card-header-kind:global([data-stuck]):not(:focus-within) > .qm-card-header-right {
		margin-block-start: var(--controls-drop);
	}
	.qm-card-header:global([data-stuck]):not(:focus-within)
		> :global(.qm-field > .qm-field-label-row) {
		display: none;
	}
	.qm-card-header:global([data-stuck]):not(:focus-within) > :global(.qm-field .ProseMirror) {
		max-height: calc(1em * var(--_qm-leading-tight));
		overflow: hidden;
	}
	.qm-card-header:global([data-stuck]):not(:focus-within) > :global(.qm-field .ProseMirror > *) {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.qm-card-body {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space-2);
	}
	.qm-card-meta {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space-2);
	}
	/* Shut sections stand side by side and wrap; the open one takes the row whole. The lines
	 need no gap, a head standing taller than its pill. */
	.qm-groups {
		display: flex;
		flex-wrap: wrap;
		column-gap: calc(var(--_qm-space) + var(--_qm-space-half));
	}
	/* Two query containers, one per kind of section, so capacity follows the width the
	 fields actually get. */
	.qm-section,
	.qm-group-panel-inner {
		container-type: inline-size;
	}
	/* The count is the ladder's (`.qm-tracks`, controls.css), stepped by the container
	 above; what this block owns is the grid the count fills. */
	.qm-fields {
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		column-gap: var(--_qm-space-2);
		--row-gap: var(--_qm-space-3);
		row-gap: var(--row-gap);
	}
	/* A shut section is as wide as its name: the panel under it contributes no width, being
	 a size container. */
	.qm-group {
		--name-line: calc(var(--_qm-text-body) * var(--_qm-leading-tight));
		--line: calc(2 * var(--_qm-border-width)) solid var(--_qm-ink-label);
		--head: max(var(--_qm-tap-min), calc(var(--name-line) + 5 * var(--_qm-space)));
		position: relative;
		max-width: 100%;
	}
	.qm-group.qm-open {
		flex: 0 0 100%;
	}
	.qm-works {
		max-width: 100%;
	}
	/* A bibliography that draws no button takes no room, and neither does what holds it alone. */
	.qm-works:has(:global(.qm-bibliography.quiet)),
	:is(.qm-card-meta, .qm-groups):not(:has(.qm-section, .qm-group, :global(.qm-bib-button))) {
		position: absolute;
	}
	/* The open section's line, from its name to its last field's foot. On the group, whose
	 height its panel gives, so it draws out and back with the fields; a border, which forced
	 colours keep. A shut section holds it undrawn, for the glide to draw as the section
	 shuts. */
	.qm-group::before {
		content: '';
		position: absolute;
		inset-block: calc((var(--head) - var(--name-line)) / 2) var(--_qm-space-3);
		inset-inline-start: 0;
		border-inline-start: var(--line);
		pointer-events: none;
		opacity: 0;
	}
	.qm-group.qm-open::before {
		opacity: 1;
	}
	/* A pill while shut and a plain name while open. Both set the name in by one step, so it
	 stands on the edge its fields keep. */
	.qm-group-header {
		display: flex;
		align-items: center;
		gap: var(--_qm-space-2);
		min-width: 0;
		overflow-wrap: anywhere;
		/* The open section's line, drawn round the name. */
		border: var(--line);
		/* A pill on one line, and the same corner once a long name wraps. */
		border-radius: calc((var(--name-line) + var(--_qm-space-3)) / 2);
		background: transparent;
		padding: calc(var(--_qm-space) + var(--_qm-space-half) - 2 * var(--_qm-border-width))
			calc(var(--_qm-nest) - 2 * var(--_qm-border-width));
		font: inherit;
		font-size: var(--_qm-text-body);
		font-weight: var(--_qm-weight-mid);
		line-height: var(--_qm-leading-tight);
		cursor: pointer;
		text-align: start;
		transition:
			color var(--_qm-duration-fast) var(--_qm-ease-reverse),
			background-color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-group:not(.qm-open) .qm-group-header {
		color: var(--_qm-ink-default);
	}
	@media (hover: hover) {
		.qm-group:not(.qm-open) .qm-group-header:hover {
			background: var(--_qm-surface-hover);
			color: var(--_qm-ink);
		}
	}
	/* The header row: the press target, and beside it the guidance marker a headed
	 section carries (`FieldHint`), which is its own control and so not inside the
	 button. The button sizes to its text so the marker follows the name, and its
	 `::after` spans the row so the whole row still presses it; the marker, positioned
	 by its tap floor and later in the row, stands over that plane. */
	.qm-group-head {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
		box-sizing: border-box;
		min-height: var(--head);
		padding-block: var(--_qm-space);
	}
	.qm-group-header::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	/* The outline goes and comes at once, and keeps its width so the name holds still. */
	.qm-group.qm-open .qm-group-header {
		border-color: transparent;
		color: var(--_qm-ink);
	}
	.qm-group-panel {
		display: grid;
		grid-template-rows: 0fr;
	}
	/* No transition: the stylesheet states where a section ends, and the way there is drawn
	 over it (`glide.ts`). */
	.qm-group.qm-open .qm-group-panel {
		grid-template-rows: 1fr;
	}
	/* Two boxes because the panel's height is the only thing about the fields that moves: a
	 field sits at its open position from the first frame of the reveal. The block inset goes on
	 the content, where a `0fr` track clips it: declared one box out it would stand under a shut
	 header as dead space.

	 Cut at the edge and never a scroller: `hidden` scrolls to a focused control that stands
	 past it, and nothing slides it back. Open, the cut keeps the reach a ring and a field's
	 shadow need; shut, it keeps none, or the first field's edge shows under the header. */
	.qm-group-panel-inner {
		min-height: 0;
		overflow: clip;
		/* What a section holds stands one step in from its name, as an object's cells do from
		 theirs, so the card's own fields and body are told from it. */
		padding-inline-start: var(--_qm-nest);
		/* What the section's line leaves of that step to a list's handle. */
		--_handle-room: calc(var(--_qm-nest) - var(--_qm-vertical-width));
	}
	.qm-group.qm-open .qm-group-panel-inner {
		overflow-clip-margin: calc(2 * var(--_qm-ring-reach));
	}
	.qm-group-panel-inner > .qm-fields {
		padding-block: var(--_qm-space-half) var(--_qm-space-3);
	}
	/* The body: the page's own text, on the page's own column. Its foot pad is room for the ring,
	 handed back so the text ends where a field would. */
	.qm-body-leaf {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space);
		padding-block: var(--_qm-space-2);
		margin-block-end: calc(-1 * var(--_qm-space-2));
	}
	/* The page under the document's last body, down to the pane's foot. Its own box and not the
	 leaf's, so the keyboard's ring stays round the text. */
	.qm-last,
	.qm-last > .qm-card-body {
		flex: 1 0 auto;
	}
	.qm-body-rest {
		flex: var(--tail-room, 0 0 0);
		cursor: text;
	}
	/* A reading measure, held by the end padding so the strip past it still lands a
	 caret. A box runs the column's width because its box says where it ends; a line of
	 paper has only its length. */
	.qm-body-leaf :global(.ProseMirror) {
		--past-measure: max(0px, calc(100% - var(--_qm-measure)));
		padding-inline-end: var(--past-measure);
	}
	/* The body's focus: a ring round the text, set off it, and only when the keyboard brought
	 the focus (`core/modality.ts`), as a box's is. The paper itself stays unboxed. */
	.qm-body-leaf::before {
		content: '';
		position: absolute;
		inset: 0 calc(-1 * var(--_qm-space-2));
		border-radius: var(--_qm-radius);
		box-shadow: inset 0 0 0 var(--_qm-ring-width) var(--_qm-accent);
		opacity: 0;
		pointer-events: none;
	}
	:global([data-qm-root]:not([data-qm-pointer]))
		.qm-body-leaf:has(> :global(.qm-prose > .ProseMirror:focus))::before {
		opacity: 1;
	}
	/* One typographic role with a title. */
	.qm-card-title-static {
		padding-block: var(--title-pad);
		font-size: var(--_qm-text-title);
		font-weight: var(--_qm-weight-strong);
		line-height: var(--_qm-leading-tight);
		color: var(--_qm-ink-label);
	}
	.qm-card-recovery {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space-2);
	}
	.qm-recovery-note {
		margin: 0;
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
	.qm-recovery-retype {
		display: inline-flex;
		align-items: center;
		gap: var(--_qm-space-2);
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
	@media (forced-colors: active) {
		/* Forced colours paint a transparent border. */
		.qm-group.qm-open .qm-group-header {
			border-color: Canvas;
		}
		.qm-body-leaf::before {
			border: var(--_qm-ring-width) solid Highlight;
		}
		.qm-body-leaf:has(> :global(.qm-prose > .ProseMirror:focus))::before {
			opacity: 1;
		}
	}
</style>
