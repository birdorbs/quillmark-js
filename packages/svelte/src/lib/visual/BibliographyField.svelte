<!--
 The document's bibliography: BibTeX source, drawn as one line that names the works in it and opens
 the list of them in a dialog, or in a pane where the host gives it a box beside the text. The list names each work as the `@` menu names it, and a row opens
 onto its entry's own text. A work comes in through a box under the list, which takes a paste, a
 file dropped on it or one chosen from the disk, and an empty list is that box alone. The box turns
 into a form for a source that has no BibTeX, which writes one new entry and edits none. The line
 takes a paste and a file too.

 The value stays the one source. A row is a stretch of it (`bibParts`), so an edit or a
 removal writes that stretch and leaves the rest as it was: the strings, the comments and the
 order. While a row's text is edited the cut stands, since a brace taken out and not yet put back
 would otherwise run one work into the next.
-->
<script lang="ts">
	import './controls.css';
	import { flushSync, tick, untrack } from 'svelte';
	import type { Diagnostic, QuillFieldSchema } from '@quillmark/wasm';
	import { SvelteSet } from 'svelte/reactivity';
	import { bibParts, writeEntry, type BibPart, type SourceFields } from '../core/codec/bibtex.js';
	import { entryName } from '../core/codec/refs.js';
	import { createLifespan } from '../core/teardown.js';
	import type { DeepDiagnostic } from './diagnostics.js';
	import DiagnosticList from './DiagnosticList.svelte';
	import Icon from './icons/Icon.svelte';
	import ObjectField from './ObjectField.svelte';
	import { paper } from './paper.js';
	import { wording } from './strings.js';
	import { IdSeq } from './structure.js';
	import { isRestoring, removalNotice, type Removal } from './undo.svelte.js';
	import UndoToast from './UndoToast.svelte';

	const CHEVRON = 16;

	interface Props {
		value: string | undefined;
		/** What it is called: the dialog's heading, and the name of the list in it. */
		label: string;
		/** The line's DOM id. */
		id?: string;
		/** The element naming the line, ahead of the works it names itself. */
		labelledBy?: string;
		/** The parked `description` (FieldLabel): announced after the name. */
		describedBy?: string;
		/** What the engine says of the source, repeated in the dialog, where it can be mended. */
		diagnostics?: Diagnostic[];
		onCommit: (v: string | undefined) => void;
	}
	let { value, label, id, labelledBy, describedBy, diagnostics, onCommit }: Props = $props();

	type Part = BibPart & { id: string };

	const t = wording();
	const notice = removalNotice();
	const papers = paper();
	const span = createLifespan();
	const uid = $props.id();
	const noteId = `qm-${uid}-note`;
	const namesId = `qm-${uid}-names`;
	const titleId = `qm-${uid}-title`;
	const held = $derived(value ?? '');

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
			if (!shown || !isRestoring()) return;
			void tick().then(() => {
				const at = document.activeElement;
				// Beside a pane the text may have the focus, and keeps it.
				if (shown && !dialogEl?.contains(at) && (!pane || at === document.body)) rest();
			});
		});
	});
	const works = $derived(parts.filter((p) => p.work));
	const unfolded = new SvelteSet<string>();

	let adding = $state(false);
	/** What the box shows until it is typed in: text in the field that names no work, where it
	 *  can be read and mended. */
	const draft = $derived(typed ?? (works.length ? '' : held));
	let note = $state('');
	/** The box is the form. */
	let filling = $state(false);
	/** The form as an object's properties. The type is one no schema has, which draws the plain
	 *  text input. */
	const properties = $derived(
		Object.fromEntries(
			Object.entries(t.strings.bibliographyFields).map(([name, title]) => [
				name,
				{ type: 'line', title, ui: { compact: name !== 'title' && name !== 'authors' } }
			])
		) as unknown as Record<keyof SourceFields, QuillFieldSchema>
	);
	let fields = $state.raw<Partial<SourceFields>>({});
	let wrong = $state.raw<DeepDiagnostic[]>([]);
	const boxed = $derived(adding || !works.length);

	let lineEl: HTMLButtonElement | undefined = $state();
	let dialogEl: HTMLDialogElement | undefined = $state();
	let root: HTMLElement | undefined = $state();
	let boxEl: HTMLTextAreaElement | undefined = $state();
	let formEl: ObjectField | undefined = $state();
	let fileEl: HTMLInputElement | undefined = $state();
	let addEl: HTMLButtonElement | undefined = $state();
	let over = $state(false);

	const nameOf = ({ entry, text }: BibPart): string =>
		(entry && entryName(entry, t.strings)) || text.trim().split('\n', 1)[0]!;
	const titleOf = (part: BibPart): string | undefined =>
		part.entry?.title === nameOf(part) ? undefined : part.entry?.title;

	// ── The dialog ──────────────────────────────────────────────────────────────
	/** The dialog's contents are drawn: while it is open. */
	let shown = $state(false);
	/** Take the focus on the line, the dialog staying shut. */
	export function focus(): void {
		lineEl?.focus();
	}
	/** Open the list, on the box where it holds no work. The browser gives the focus back to
	 *  whatever had it once the dialog shuts, a caret in the text included. */
	export function open(): void {
		if (!dialogEl) return;
		if (!shown) {
			const beside = 'showPopover' in dialogEl ? papers?.beside() : undefined;
			flushSync(() => {
				shown = true;
				pane = !!beside;
			});
			if (beside) standOver(beside);
			else dialogEl.showModal();
		} else if (!pane) return;
		(boxEl ?? formEl ?? rowButton(works[0]))?.focus();
	}
	/** Shut the dialog. A work typed in the box and not yet added is added; what names none waits
	 *  in the box, as a form that is not done waits in its fields. */
	function shut(): void {
		if (filling) addFields();
		else if (boxed && typed !== undefined && !blank(typed)) take(typed, true);
		if (!pane) return dialogEl?.close();
		const held = dialogEl!.contains(document.activeElement);
		dialogEl!.hidePopover();
		dialogEl!.close();
		if (held) back?.focus();
	}
	/** The dialog is a pane over the host's box, the text beside it live. */
	let pane = $state(false);
	/** What had the focus as the pane opened, which it goes back to if the pane still has it. */
	let back: HTMLElement | undefined;
	let unpin: (() => void) | undefined;
	/** Draw the dialog over `beside`, or over what holds it while it is not drawn itself. A popover,
	 *  so it stands in the top layer with nothing behind it made inert. */
	function standOver(beside: HTMLElement): void {
		const dialog = dialogEl!;
		const place = (): void => {
			const box = (beside.offsetWidth ? beside : beside.parentElement!).getBoundingClientRect();
			for (const side of ['left', 'top', 'width', 'height'] as const)
				dialog.style[side] = `${box[side]}px`;
		};
		const sizes = new ResizeObserver(place);
		sizes.observe(beside);
		sizes.observe(beside.parentElement!);
		addEventListener('resize', place);
		unpin = () => {
			sizes.disconnect();
			removeEventListener('resize', place);
			dialog.removeAttribute('style');
		};
		back = document.activeElement as HTMLElement;
		place();
		dialog.show();
		dialog.showPopover();
	}
	$effect(() => () => unpin?.());
	function onPaneKey(e: KeyboardEvent): void {
		if (!pane || e.key !== 'Escape' || e.defaultPrevented) return;
		e.preventDefault();
		shut();
	}
	function onShut(): void {
		shown = false;
		pane = false;
		unpin?.();
		unpin = undefined;
		note = '';
		wrong = [];
		unfolded.clear();
		settle();
	}
	/** The press began on the ground around the dialog, so one that ends there shuts it: a
	 *  selection dragged out of a box does not. */
	let pressedOut = false;
	const rowButton = (part: Part | undefined): HTMLElement | undefined | null =>
		part && root?.querySelector<HTMLElement>(`[data-qm-part="${part.id}"] button`);

	// ── Writing the source ──────────────────────────────────────────────────────
	function commit(source: string): void {
		onCommit(blank(source) ? undefined : source);
	}
	/** Where the focus goes once what held it is gone. */
	const rest = (): void => (addEl ?? boxEl ?? formEl ?? lineEl)?.focus();

	// ── Adding ──────────────────────────────────────────────────────────────────
	async function openBox(): Promise<void> {
		adding = true;
		note = '';
		await tick();
		boxEl?.focus();
	}
	async function closeBox(): Promise<void> {
		adding = false;
		filling = false;
		fields = {};
		wrong = [];
		typed = undefined;
		note = '';
		await tick();
		if (shown) rest();
	}
	/** Turn the box into the form, or back, what each holds kept. */
	async function turn(): Promise<void> {
		filling = !filling;
		note = '';
		wrong = [];
		await tick();
		(formEl ?? boxEl)?.focus();
	}
	/** Add the source the form holds. One it cannot write says what is missing. */
	function addFields(): void {
		const source = { title: '', authors: '', year: '', publisher: '', link: '', ...fields };
		const refuse = (name: keyof SourceFields, message: string): void => {
			wrong = [{ steps: [name], diagnostic: { severity: 'error', message } }];
			formEl?.focusPath([name]);
		};
		if (blank(source.title)) return refuse('title', t.strings.bibliographyUntitled);
		if (!/^(\d{4})?$/.test(source.year.trim())) return refuse('year', t.strings.bibliographyYear);
		commit([held.trimEnd(), writeEntry(source, held)].filter(Boolean).join('\n\n') + '\n');
		void closeBox();
		note = t.strings.bibliographyCite;
	}
	function onFieldKey(e: KeyboardEvent): void {
		if (e.key !== 'Enter' || e.isComposing) return onBoxKey(e);
		e.preventDefault();
		addFields();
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
		commit([base, joined(fresh).trim()].filter(Boolean).join('\n\n') + '\n');
		if (own || (blank(typed ?? '') && !filling)) void closeBox();
		else adding = true;
		note = t.strings.bibliographyCite;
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
		open();
		if (take(texts.filter((text) => !/\x00/.test(text)).join('\n\n'), false)) return;
		adding = true;
	}
	async function chosen(e: Event & { currentTarget: HTMLInputElement }): Promise<void> {
		const files = [...(e.currentTarget.files ?? [])];
		e.currentTarget.value = '';
		await add(files);
	}

	/** A paste anywhere but in a box of text or a field is a work to add. */
	function pasted(e: ClipboardEvent): void {
		if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
		const text = e.clipboardData?.getData('text/plain') ?? '';
		if (blank(text)) return;
		e.preventDefault();
		open();
		if (filling || !blank(typed ?? '')) return void take(text, false);
		adding = true;
		typed = text;
		take(text, true);
	}

	// ── A row ───────────────────────────────────────────────────────────────────
	function toggle(part: Part): void {
		if (unfolded.delete(part.id)) settle();
		else unfolded.add(part.id);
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
	/** The last removal's notice, which the dialog draws, the editor's own toast being behind it. */
	let offered = $state.raw<Removal>();
	function remove(part: Part): void {
		const at = works.findIndex((p) => p.id === part.id);
		const next = works[at + 1] ?? works[at - 1];
		const from = parts.findIndex((p) => p.id === part.id);
		// The blank line after a work goes with it.
		const gap = parts[from + 1];
		const until = gap && !gap.work && blank(gap.text) ? from + 2 : from + 1;
		const name = nameOf(part);
		unfolded.delete(part.id);
		commit(joined([...parts.slice(0, from), ...parts.slice(until)]));
		offered = notice?.say(t.strings.undoRemoved(name));
		void tick().then(() => {
			const row = rowButton(next);
			if (row) row.focus();
			else rest();
		});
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

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={root}
	class={['qm-bibliography', { over }]}
	ondragover={dragged}
	ondragleave={() => (over = false)}
	ondrop={dropped}
	onpaste={pasted}
>
	<button
		bind:this={lineEl}
		type="button"
		class="qm-control-box qm-focus-ring qm-bib-line"
		{id}
		aria-haspopup="dialog"
		aria-labelledby={[labelledBy, namesId].filter(Boolean).join(' ')}
		aria-describedby={describedBy}
		onclick={open}
	>
		<span id={namesId} class={['qm-bib-words', { empty: !works.length }]}>
			{works.map(nameOf).join('; ') || t.strings.bibliographyEmpty}
		</span>
		{#if works.length}
			<span class="qm-bib-edit" aria-hidden="true">{t.strings.bibliographyEdit}</span>
		{/if}
	</button>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
	<!-- A press on the dialog itself is on the ground around it: its contents cover its box. Escape
	 is the browser's, and arrives as `cancel`, which the file picker also raises. -->
	<dialog
		bind:this={dialogEl}
		class={['qm-bib-dialog', { pane }]}
		popover={pane ? 'manual' : undefined}
		onkeydown={onPaneKey}
		aria-labelledby={titleId}
		oncancel={(e) => {
			if (e.target !== dialogEl) return;
			e.preventDefault();
			shut();
		}}
		onclose={onShut}
		onpointerdown={(e) => (pressedOut = e.target === dialogEl)}
		onclick={(e) => {
			if (!pane && pressedOut && e.target === dialogEl) shut();
		}}
	>
		{#if shown}
			<div class="qm-bib-sheet">
				<header class="qm-bib-bar">
					<h2 id={titleId} class="qm-bib-heading">{label}</h2>
					<button type="button" class="qm-chip qm-focus-ring qm-bib-done" onclick={shut}>
						{t.strings.bibliographyDone}
					</button>
				</header>
				<div class="qm-bib-scroll">
					<DiagnosticList {diagnostics} />
					{@render list()}
				</div>
				<div class="qm-bib-toast" role="status">
					{#if !pane && notice && offered && notice.current === offered}<UndoToast {notice} />{/if}
				</div>
			</div>
		{/if}
	</dialog>
</div>

{#snippet list()}
	<div class={['qm-bib-list', { 'qm-tile': works.length }]} role="group" aria-label={label}>
		{#each works as part (part.id)}
			{@const unfold = unfolded.has(part.id)}
			{@const name = nameOf(part)}
			{@const title = titleOf(part)}
			<div class="qm-bib-row" data-qm-part={part.id}>
				<div class="qm-bib-head">
					<button
						type="button"
						class="qm-control-box qm-focus-ring qm-bib-summary"
						aria-expanded={unfold}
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
				{#if unfold}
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
				{#if filling}<ObjectField
						bind:this={formEl}
						value={fields}
						{properties}
						flat
						placed
						idBase={`qm-${uid}-source`}
						contentAt={() => undefined}
						onCommit={(v) => {
							fields = v;
							wrong = [];
						}}
						onCellKey={onFieldKey}
						diagnostics={wrong}
					/>{:else}<textarea
						bind:this={boxEl}
						class="qm-input qm-focus-ring"
						rows={works.length ? 4 : 10}
						spellcheck="false"
						autocapitalize="off"
						dir="auto"
						placeholder={t.strings.bibliographyGhost}
						aria-label={t.strings.bibliographyGhost}
						aria-describedby={note ? noteId : undefined}
						value={draft}
						oninput={onBoxInput}
						onkeydown={onBoxKey}></textarea>{/if}
				<div class="qm-bib-foot">
					{#if filling || !blank(draft)}
						<button
							type="button"
							class="qm-chip qm-focus-ring"
							onclick={() => (filling ? addFields() : take(draft, true))}
						>
							{t.strings.arrayAdd}
						</button>
					{/if}
					{#if !filling}
						<button type="button" class="qm-chip qm-focus-ring" onclick={() => fileEl?.click()}>
							{t.strings.bibliographyFile}
						</button>
					{/if}
					<button type="button" class="qm-chip qm-focus-ring" onclick={turn}>
						{filling ? t.strings.bibliographyPaste : t.strings.bibliographyForm}
					</button>
					{#if works.length}
						<button type="button" class="qm-chip qm-focus-ring" onclick={closeBox}>
							{t.strings.bibliographyCancel}
						</button>
					{/if}
				</div>
			</div>
		{:else}
			<div class="qm-bib-foot">
				<button
					bind:this={addEl}
					type="button"
					class="qm-chip qm-focus-ring"
					aria-label={t.strings.arrayAddTo(label)}
					onclick={openBox}>+ {t.strings.arrayAdd}</button
				>
			</div>
		{/if}
		<p id={noteId} class="qm-bib-note" role="status">{note}</p>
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
{/snippet}

<style>
	.qm-bibliography.over > .qm-bib-line,
	.qm-bibliography.over > .qm-bib-dialog {
		outline: var(--_qm-ring);
	}
	/* One line however many works it names, the word that opens it held at its end. */
	.qm-bib-line {
		display: flex;
		align-items: baseline;
		gap: var(--_qm-space-3);
		width: 100%;
		box-sizing: border-box;
		text-align: start;
		cursor: pointer;
	}
	.qm-bib-words.empty,
	.qm-bib-edit {
		color: var(--_qm-ink-label);
	}
	.qm-bib-edit {
		flex-shrink: 0;
		font-size: var(--_qm-text-label);
		font-weight: var(--_qm-weight-mid);
	}
	/* Over the page in the browser's top layer, so no pane clips it, and still the root's child, so
	   it draws by the root's dials. The dialog scrolls inside, under its heading. */
	.qm-bib-dialog {
		box-sizing: border-box;
		width: min(42rem, 100vw - 2 * var(--_qm-space-3));
		max-width: none;
		max-height: min(48rem, 100dvh - 2 * var(--_qm-space-5));
		padding: 0;
		border: var(--_qm-border-width) solid var(--_qm-border);
		border-radius: var(--_qm-radius);
		background: var(--_qm-page);
		box-shadow: var(--_qm-lift);
		color: var(--_qm-ink);
	}
	.qm-bib-dialog[open] {
		display: flex;
	}
	.qm-bib-dialog::backdrop {
		background: var(--_qm-scrim);
	}
	/* Its box is the host's, set inline. It scrolls under its heading, and a hairline parts it. */
	.qm-bib-dialog.pane {
		inset: auto;
		margin: 0;
		max-height: none;
		border-width: 0 0 0 var(--_qm-border-width);
		border-radius: 0;
		box-shadow: none;
	}
	.qm-bib-dialog.pane::backdrop {
		background: none;
	}
	.qm-bib-sheet {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.qm-bib-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--_qm-space-3);
		padding: var(--_qm-space-3) var(--_qm-space-4);
	}
	.qm-bib-heading {
		margin: 0;
		font-size: var(--_qm-text-title);
		font-weight: var(--_qm-weight-strong);
		line-height: var(--_qm-leading-tight);
	}
	.qm-bib-done {
		font-weight: var(--_qm-weight-mid);
		color: var(--_qm-ink);
	}
	.qm-bib-scroll {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space-3);
		overflow: hidden auto;
		overscroll-behavior: contain;
		padding: var(--_qm-space) var(--_qm-space-4) var(--_qm-space-4);
	}
	.qm-bib-list {
		display: flex;
		flex-direction: column;
		flex-shrink: 0;
	}
	.qm-bib-toast {
		position: absolute;
		inset-inline: 0;
		bottom: var(--_qm-space-3);
		display: flex;
		justify-content: center;
		pointer-events: none;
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
		.qm-bibliography :is(textarea, .qm-bib-box :global(input)) {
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
	.qm-tile > .qm-bib-note {
		padding-inline: var(--_qm-space-3);
	}
</style>
