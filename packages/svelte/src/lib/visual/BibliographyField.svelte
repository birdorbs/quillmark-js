<!--
 A `bibliography` field: BibTeX source, drawn as a list of the works in it, each named as the `@`
 menu names it. A row opens onto its entry's own text. A work comes in through a box under the
 list, which takes a paste, a file dropped on the field or one chosen from the disk, and an empty
 list is that box alone.

 The field's value stays the one source. A row is a stretch of it (`bibParts`), so an edit or a
 removal writes that stretch and leaves the rest as it was: the strings, the comments and the
 order. While a row's text is edited the cut stands, since a brace taken out and not yet put back
 would otherwise run one work into the next.
-->
<script lang="ts">
	import './controls.css';
	import { tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { bibParts, type BibPart } from '../core/codec/bibtex.js';
	import { entryName } from '../core/codec/refs.js';
	import { createLifespan } from '../core/teardown.js';
	import Icon from './icons/Icon.svelte';
	import { listHistory, sameValues, undoChord, type ListStep } from './listhistory.js';
	import { wording } from './strings.js';
	import { IdSeq } from './structure.js';
	import { structuralUndo } from './undo.svelte.js';

	/** How many works a list draws before it asks to draw them all: the field stands over the
	 *  body a writer is in. */
	const SHOWN = 5;
	const CHEVRON = 16;

	interface Props {
		value: string | undefined;
		/** The resolved `default:` where it prints: the text an unset field holds. */
		fallback?: string;
		/** The field's name, for the list and the buttons under it. */
		label?: string;
		/** `<label for>` target: the box, or the button that opens it. */
		id?: string;
		/** The parked `description` (FieldLabel): announced after the name. */
		describedBy?: string;
		onCommit: (v: string | undefined) => void;
	}
	let { value, fallback, label = '', id, describedBy, onCommit }: Props = $props();

	type Part = BibPart & { id: string };

	const t = wording();
	const undo = structuralUndo();
	const span = createLifespan();
	const uid = $props.id();
	const noteId = `qm-${uid}-note`;
	const held = $derived(value ?? fallback ?? '');
	const defaulted = $derived(value == null && !!fallback);

	const seq = new IdSeq();
	const isWork = (text: string): boolean => bibParts(text).some((p) => p.work);
	/** `source` cut into works and the text between, each of `lost` that text holds on a line of
	 *  its own a row still: a row whose text no longer reads as a work stays where it can be
	 *  mended. */
	function rowsOf(source: string, lost: readonly Part[]): BibPart[] {
		const left = [...lost];
		return bibParts(source).flatMap((part) => {
			if (part.work) return [part];
			const out: BibPart[] = [];
			let rest = part.text;
			for (let i = 0; i < left.length;) {
				const text = left[i]!.text;
				const at = rest.startsWith(text) ? 0 : rest.indexOf('\n' + text) + 1;
				if (!at && !rest.startsWith(text)) {
					i++;
					continue;
				}
				if (at) out.push({ text: rest.slice(0, at), work: false });
				out.push({ text, work: true });
				rest = rest.slice(at + text.length);
				left.splice(i, 1);
			}
			if (rest) out.push({ text: rest, work: false });
			return out;
		});
	}
	/** `source` cut again. A part whose text stands keeps its id and so its row, and where the
	 *  source is the one `was` joins to, so does a work edited in its place. */
	function cut(source: string, was: readonly Part[]): Part[] {
		const left = new Set(was);
		const next: (BibPart & { id?: string })[] = rowsOf(
			source,
			was.filter((p) => p.work && !blank(p.text) && !isWork(p.text))
		);
		for (const part of next) {
			const same = [...left].find((p) => p.text === part.text);
			if (!same) continue;
			part.id = same.id;
			left.delete(same);
		}
		if (joined(was) === source) {
			const ends = new Map<Part, number>();
			let end = 0;
			for (const p of was) ends.set(p, (end += p.text.length));
			let from = 0;
			for (const part of next) {
				const to = from + part.text.length;
				const over = [...left].find(
					(p) => p.work && ends.get(p)! > from && ends.get(p)! - p.text.length < to
				);
				if (part.work && !part.id && over) {
					part.id = over.id;
					left.delete(over);
				}
				from = to;
			}
		}
		return next.map((part) => ({ ...part, id: part.id ?? seq.next() }));
	}
	const blank = (source: string): boolean => !source.trim();
	const joined = (list: readonly BibPart[]): string => list.map((p) => p.text).join('');

	/** What was typed in the box, and whether it was typed over the field's own text. */
	let typed = $state<string>();
	let mends = false;

	// svelte-ignore state_referenced_locally
	let parts = $state.raw<Part[]>(cut(held, []));
	$effect.pre(() => {
		const source = held;
		untrack(() => {
			const drawn = joined(parts);
			// A source cleared to blank is stored as none, under the row it was cleared in.
			if (drawn === source || (blank(drawn) && blank(source))) return;
			if (mends && !blank(source)) typed = undefined;
			parts = cut(source, parts);
		});
	});
	const works = $derived(parts.filter((p) => p.work));
	const open = new SvelteSet<string>();
	let all = $state(false);
	const drawn = $derived(all || works.length <= SHOWN + 1 ? works : works.slice(0, SHOWN));

	let adding = $state(false);
	/** What the box shows until it is typed in: text in the field that names no work, where it
	 *  can be read and mended. */
	const draft = $derived(typed ?? (works.length ? '' : held));
	let note = $state('');
	const boxed = $derived(adding || !works.length);

	let root: HTMLElement | undefined = $state();
	let boxEl: HTMLTextAreaElement | undefined = $state();
	let fileEl: HTMLInputElement | undefined = $state();
	let addEl: HTMLButtonElement | undefined = $state();
	let over = $state(false);

	const nameOf = ({ entry, text }: BibPart): string =>
		(entry && entryName(entry, t.strings)) || text.trim().split('\n', 1)[0]!;
	const titleOf = (part: BibPart): string | undefined =>
		part.entry?.title === nameOf(part) ? undefined : part.entry?.title;

	// ── The list's own undo ─────────────────────────────────────────────────────
	const history = listHistory(sameValues);
	/** An emptied field prints its default unless it is written empty. */
	function commit(source: string): void {
		onCommit(blank(source) ? (fallback ? '' : undefined) : source);
	}
	/** Commit a change to the works as one step. */
	function step(source: string): ListStep {
		const before = { ids: [], values: [held], unset: value == null };
		undo.withdraw();
		commit(source);
		const made = { before, after: { ids: [], values: [blank(source) ? '' : source] } };
		history.record(made);
		return made;
	}
	function takeStep(redo: boolean): boolean {
		const to = history.take(redo, [held]);
		if (!to) return false;
		undo.withdraw();
		if (to.unset) onCommit(undefined);
		else commit(to.values[0] as string);
		void tick().then(() => (addEl ?? boxEl)?.focus());
		return true;
	}
	/** A box of text keeps the key for what was typed in it. */
	function onChord(e: KeyboardEvent): void {
		const chord = undoChord(e);
		if (!chord || (e.target instanceof HTMLTextAreaElement && e.target.value)) return;
		if (!takeStep(chord === 'redo')) return;
		e.preventDefault();
		e.stopPropagation();
	}

	// ── Adding ──────────────────────────────────────────────────────────────────
	async function openBox(): Promise<void> {
		adding = true;
		await tick();
		boxEl?.focus();
	}
	async function closeBox(): Promise<void> {
		adding = false;
		typed = undefined;
		note = '';
		await tick();
		(addEl ?? boxEl)?.focus();
	}
	/** Add the works `text` holds after the list's own, less those the list holds word for word.
	 *  `own` where it is the box's text, which goes with it. */
	function take(text: string, own: boolean): boolean {
		const given = bibParts(text.replace(/\r\n?/g, '\n'));
		if (!given.some((p) => p.work)) {
			note = t.strings.bibliographyRefused;
			return false;
		}
		const known = new Set(works.map((p) => p.text.trim()));
		const fresh = given.filter((p) => {
			if (!p.work) return true;
			const work = p.text.trim();
			if (known.has(work)) return false;
			known.add(work);
			return true;
		});
		if (!fresh.some((p) => p.work)) {
			note = t.strings.bibliographyHeld;
			return false;
		}
		// The box's text stands in for the text it was typed over.
		const mended = own && !works.length && (mends || typed === undefined);
		const base = mended ? '' : held.trimEnd();
		step([base, joined(fresh).trim()].filter(Boolean).join('\n\n') + '\n');
		all = true;
		if (own || blank(typed ?? '')) void closeBox();
		else {
			adding = true;
			note = '';
		}
		return true;
	}
	function onBoxInput(e: Event & { currentTarget: HTMLTextAreaElement }): void {
		if (typed === undefined) mends = !works.length && !blank(held);
		typed = e.currentTarget.value;
		note = '';
		const how = (e as unknown as InputEvent).inputType;
		if (how === 'insertFromPaste' || how === 'insertFromDrop') take(typed, true);
		else if (mends && !works.length && held && blank(typed)) commit('');
	}
	function onBoxKey(e: KeyboardEvent): void {
		if (e.key !== 'Escape' || !works.length) return;
		e.preventDefault();
		e.stopPropagation();
		void closeBox();
	}
	async function add(files: Iterable<File>): Promise<void> {
		// A dropped folder is listed as a file and reads as none.
		const texts = await Promise.all([...files].map((f) => f.text().catch(() => '')));
		if (!texts.length || !span.alive) return;
		if (take(texts.filter((text) => !/\x00/.test(text)).join('\n\n'), false)) return;
		adding = true;
	}
	async function chosen(e: Event & { currentTarget: HTMLInputElement }): Promise<void> {
		const files = [...(e.currentTarget.files ?? [])];
		e.currentTarget.value = '';
		await add(files);
	}

	// ── A row ───────────────────────────────────────────────────────────────────
	function toggle(part: Part): void {
		if (open.delete(part.id)) settle();
		else open.add(part.id);
	}
	/** Cut the source again once a row's edit is over. */
	function settle(): void {
		parts = cut(joined(parts), parts);
	}
	function edit(part: Part, text: string): void {
		const read = bibParts(text).find((p) => p.work);
		parts = parts.map((p) =>
			p.id === part.id
				? { id: p.id, text, work: true, ...(read?.entry && { entry: read.entry }) }
				: p
		);
		commit(joined(parts));
	}
	function remove(part: Part): void {
		const at = works.findIndex((p) => p.id === part.id);
		const next = works[at + 1] ?? works[at - 1];
		const from = parts.findIndex((p) => p.id === part.id);
		// The blank line after a work goes with it.
		const gap = parts[from + 1];
		const until = gap && !gap.work && blank(gap.text) ? from + 2 : from + 1;
		const name = nameOf(part);
		open.delete(part.id);
		const taken = joined(parts.slice(from, until));
		const made = step(joined([...parts.slice(0, from), ...parts.slice(until)]));
		undo.offer(t.strings.undoRemoved(name), () => restore(taken, from, made));
		void tick().then(() => {
			const row = next && root?.querySelector<HTMLElement>(`[data-qm-part="${next.id}"] button`);
			(row || addEl || boxEl)?.focus();
			undo.hand(document.activeElement);
		});
	}
	/** A removal's undo: its step back, or where the source was edited since, `text` in again
	 *  before the part that is `at` now. */
	function restore(text: string, at: number, made: ListStep): void {
		if (!span.alive || (history.latest() === made && takeStep(false))) return;
		const ahead = joined(parts.slice(0, at));
		const after = joined(parts.slice(at));
		const gap = (a: string, b: string) => (blank(a) || blank(b) || a.endsWith('\n') ? '' : '\n\n');
		step(ahead + gap(ahead, text) + text + gap(text, after) + after);
		void tick().then(() => (addEl ?? boxEl)?.focus());
	}
	function onRowKey(e: KeyboardEvent, part: Part): void {
		if (e.key !== 'Backspace' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
		e.preventDefault();
		remove(part);
	}

	const carries = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');
	/** Taken ahead of the editor's own refusal of a dropped file. */
	function dragged(e: DragEvent): void {
		if (!carries(e)) return;
		e.preventDefault();
		e.stopPropagation();
		e.dataTransfer!.dropEffect = 'copy';
		over = true;
	}
	function dropped(e: DragEvent): void {
		if (!carries(e)) return;
		e.preventDefault();
		e.stopPropagation();
		over = false;
		void add(e.dataTransfer!.files);
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	bind:this={root}
	class={['qm-bibliography', { over, 'qm-tile': works.length }]}
	role="group"
	aria-label={label}
	ondragover={dragged}
	ondragleave={() => (over = false)}
	ondrop={dropped}
	onkeydown={onChord}
>
	{#each drawn as part (part.id)}
		{@const shown = open.has(part.id)}
		{@const name = nameOf(part)}
		{@const title = titleOf(part)}
		<div class="qm-bib-row" data-qm-part={part.id}>
			<div class="qm-bib-head">
				<button
					type="button"
					class="qm-control-box qm-focus-ring qm-bib-summary"
					data-default={defaulted ? '' : undefined}
					aria-expanded={shown}
					aria-keyshortcuts="Meta+Backspace Control+Backspace"
					onclick={() => toggle(part)}
					onkeydown={(e) => onRowKey(e, part)}
				>
					<Icon name="chevron-right" size={CHEVRON} class="qm-disclosure" />
					<span class="qm-bib-words">
						{name}{#if title}{' '}<span class="qm-bib-title">{title}</span>{/if}
					</span>
				</button>
				<button
					type="button"
					class="qm-icon-btn qm-focus-ring qm-bib-remove"
					data-qm-tip={t.strings.arrayRemove}
					aria-label={t.strings.arrayRowAction(t.strings.arrayRemove, name)}
					tabindex="-1"
					onclick={() => remove(part)}><Icon name="x" /></button
				>
			</div>
			{#if shown}
				<textarea
					class="qm-input qm-focus-ring qm-bib-source"
					rows={Math.min(14, Math.max(3, part.text.split('\n').length))}
					spellcheck="false"
					autocapitalize="off"
					dir="auto"
					aria-label={name}
					value={part.text}
					oninput={(e) => edit(part, e.currentTarget.value)}
					onblur={settle}></textarea>
			{/if}
		</div>
	{/each}
	{#if boxed}
		<div class="qm-bib-box">
			<textarea
				bind:this={boxEl}
				class="qm-input qm-focus-ring"
				rows="2"
				spellcheck="false"
				autocapitalize="off"
				dir="auto"
				placeholder={t.strings.bibliographyGhost}
				{id}
				aria-describedby={[describedBy, note && noteId].filter(Boolean).join(' ') || undefined}
				value={draft}
				oninput={onBoxInput}
				onkeydown={onBoxKey}></textarea>
			<div class="qm-bib-foot">
				{#if !blank(draft)}
					<button type="button" class="qm-chip qm-focus-ring" onclick={() => take(draft, true)}>
						{t.strings.arrayAdd}
					</button>
				{/if}
				<button type="button" class="qm-chip qm-focus-ring" onclick={() => fileEl?.click()}>
					{t.strings.bibliographyFile}
				</button>
				{#if works.length}
					<button type="button" class="qm-chip qm-focus-ring" onclick={closeBox}>
						{t.strings.bibliographyCancel}
					</button>
				{/if}
			</div>
			<p id={noteId} class="qm-bib-note" role="status">{note}</p>
		</div>
	{:else}
		<div class="qm-bib-foot">
			<button
				bind:this={addEl}
				type="button"
				class="qm-chip qm-focus-ring"
				{id}
				aria-label={t.strings.arrayAddTo(label)}
				aria-describedby={describedBy}
				onclick={openBox}>+ {t.strings.arrayAdd}</button
			>
			{#if drawn.length < works.length}
				<button type="button" class="qm-chip qm-focus-ring" onclick={() => (all = true)}>
					{t.strings.bibliographyAll(works.length)}
				</button>
			{/if}
		</div>
	{/if}
	<input
		bind:this={fileEl}
		class="qm-visually-hidden"
		type="file"
		tabindex="-1"
		accept=".bib,.bibtex,.txt,text/plain"
		multiple
		aria-label={t.strings.bibliographyFile}
		onchange={chosen}
	/>
</div>

<style>
	.qm-bibliography {
		position: relative;
		display: flex;
		flex-direction: column;
	}
	.qm-bibliography.over {
		outline: var(--_qm-ring);
		border-radius: var(--_qm-radius);
	}
	.qm-bib-row + .qm-bib-row,
	.qm-bib-row + :is(.qm-bib-foot, .qm-bib-box) {
		border-block-start: var(--_qm-border-width) solid var(--_qm-well-edge);
	}
	.qm-bib-head {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
	}
	/* A record's row (`ArrayField`), one line however long its title runs. */
	.qm-bib-summary {
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
		width: 100%;
		min-height: max(var(--_qm-tap-min), var(--_qm-box-line));
		box-sizing: border-box;
		padding-block: 0;
		padding-inline: var(--_qm-nest) var(--_qm-tap-min);
		border-radius: var(--_qm-radius);
		background: transparent;
		box-shadow: none;
		text-align: start;
		cursor: pointer;
	}
	.qm-bib-words {
		flex: 1 1 0;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--_qm-ink);
	}
	.qm-bib-summary[data-default] > .qm-bib-words {
		color: var(--_qm-ink-default);
	}
	.qm-bib-title {
		margin-inline-start: var(--_qm-space);
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
	.qm-bib-remove {
		position: absolute;
		inset-block: 0;
		inset-inline-end: 0;
		width: var(--_qm-tap-min);
		padding: 0;
		color: var(--_qm-ink-label);
		opacity: 0;
		transition: opacity var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	.qm-bib-head:hover > .qm-bib-remove,
	.qm-bib-row:focus-within > .qm-bib-head > .qm-bib-remove {
		opacity: 1;
	}
	@media (hover: none) {
		.qm-bib-remove {
			opacity: 1;
		}
	}
	.qm-bib-remove:hover {
		background: var(--_qm-danger-tint);
		color: var(--_qm-danger);
	}
	.qm-bibliography textarea {
		display: block;
		resize: vertical;
	}
	.qm-bib-source {
		width: calc(100% - var(--_qm-nest) - var(--_qm-space-3));
		margin-inline-start: var(--_qm-nest);
		margin-block-end: var(--_qm-space-3);
		font-family: var(--_qm-font-mono);
		font-size: var(--_qm-text-label);
	}
	/* Under 16px, iOS zooms the page to a box as it takes the caret. */
	@media (pointer: coarse) {
		.qm-bibliography textarea {
			font-size: var(--_qm-text-body);
		}
	}
	.qm-tile > .qm-bib-box {
		padding: var(--_qm-space-3);
		padding-block-end: 0;
	}
	/* A chip's words stand on the line the text over them starts on. */
	.qm-bib-foot {
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
		min-height: var(--_qm-box-line);
		margin-inline-start: calc(-1 * var(--_qm-space));
	}
	.qm-bib-foot > button {
		font-weight: var(--_qm-weight-mid);
	}
	.qm-tile > .qm-bib-foot {
		margin-inline-start: 0;
		padding-inline: calc(var(--_qm-space-3) - var(--_qm-space));
	}
	.qm-bib-note {
		margin: 0;
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
	.qm-bib-note:not(:empty) {
		padding-block-end: var(--_qm-space-2);
	}
</style>
