<!--
 The document's bibliography: BibTeX source, edited as the list of its works in a dialog, or in a
 pane where the host gives it a box beside the text. The text opens it, by its `@` menu and its
 citations, and the page draws a button for it only where something in it needs the writer. The list
 names each work as the `@` menu names it. One form both adds a work and edits one: under the list
 for a new one, which an empty list is alone, and in a row for the work it opens. A switch over it
 shows the same work as BibTeX, which for a new one also takes a paste or a file. An entry the form
 cannot say (`readSource`) stands on that side, and the switch says why. BibTeX pasted or dropped
 anywhere is taken without turning to it.

 The value stays the one source. A row is a stretch of it (`bibParts`), so an edit or a
 removal writes that stretch and leaves the rest as it was: the strings, the comments and the
 order. The form writes over the entry as it stood when the row opened, so a field put back is the
 text it was. While a row's text is edited the cut stands, since a brace taken out and not yet put
 back would otherwise run one work into the next.
-->
<script lang="ts">
	import './controls.css';
	import { flushSync, onDestroy, tick, untrack } from 'svelte';
	import type { Diagnostic, QuillFieldSchema } from '@quillmark/wasm';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import {
		bibParts,
		bibStrings,
		editEntry,
		hasStray,
		isWhole,
		NO_SOURCE,
		readSource,
		writeEntry,
		type BibPart,
		type SourceFields
	} from '../core/codec/bibtex.js';
	import { entryName } from '../core/codec/refs.js';
	import { openLineMenu, type LineMenu } from '../core/linemenu.js';
	import { byPointer } from '../core/modality.js';
	import { createLifespan } from '../core/teardown.js';
	import type { DeepDiagnostic } from './diagnostics.js';
	import DiagnosticList from './DiagnosticList.svelte';
	import Icon from './icons/Icon.svelte';
	import LineHandle from './LineHandle.svelte';
	import { reorder, reorderArm } from './motion.js';
	import ObjectField from './ObjectField.svelte';
	import { paper } from './paper.js';
	import { rowDrag } from './rowdrag.svelte.js';
	import { wording } from './strings.js';
	import { IdSeq } from './structure.js';
	import { isRestoring, removalNotice, type Removal } from './undo.svelte.js';
	import UndoToast from './UndoToast.svelte';

	const CHEVRON = 16;

	interface Props {
		value: string | undefined;
		/** What it is called: the dialog's heading, and the name of the list in it. */
		label: string;
		/** The button's DOM id. */
		id?: string;
		/** The parked `description` (FieldLabel): announced after the name. */
		describedBy?: string;
		/** Nothing on the page opens it: the text does, by its `@` menu and its citations. */
		quiet?: boolean;
		/** What the engine says of the source, marked on the button and said in the dialog, where it can
		 *  be mended. */
		diagnostics?: Diagnostic[];
		onCommit: (v: string | undefined) => void;
	}
	let { value, label, id, describedBy, quiet = false, diagnostics, onCommit }: Props = $props();

	type Part = BibPart & { id: string };

	const t = wording();
	const notice = removalNotice();
	const papers = paper();
	const span = createLifespan();
	const uid = $props.id();
	const noteId = `qm-${uid}-note`;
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
	 *  source is the one `was` joins to, so does a work edited in its place. One written from
	 *  elsewhere, as an undo writes it, is told by its key. */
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
		for (const part of next) {
			if (part.id || !part.entry) continue;
			const same = [...left].find((p) => p.entry?.key === part.entry!.key);
			if (!same) continue;
			part.id = same.id;
			left.delete(same);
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
	/** Text in the field that names no work and defines nothing for one. The box shows it until it
	 *  is typed in, where it can be read and mended. */
	const stray = $derived(!works.length && hasStray(held) ? held : '');
	const draft = $derived(typed ?? stray);
	let note = $state('');
	/** What was given reads as no work, which the note says. */
	const refused = $derived(note === t.strings.bibliographyRefused);
	/** The side of the box that was turned to. Text in the field that names no work is on the
	 *  BibTeX side, where it can be mended. */
	let turned = $state<'form' | 'code'>();
	const coding = $derived((turned ?? (stray ? 'code' : 'form')) === 'code');
	let fields = $state.raw<SourceFields>(NO_SOURCE);
	/** The BibTeX the form was read from, and what it read as. */
	let from = $state.raw<{ text: string; was: SourceFields }>();
	/** The BibTeX the form was last shown as. */
	let shownAs: string | undefined;
	let wrong = $state.raw<DeepDiagnostic[]>([]);
	const unfilled = $derived(Object.values(fields).every(blank));

	/** An open row's form: the entry `base` read as `was`, and `text`, what it is with `now` in it. */
	interface Editing {
		base: string;
		was: SourceFields;
		now: SourceFields;
		text: string;
		wrong?: DeepDiagnostic[];
	}
	const editings = new SvelteMap<string, Editing>();
	/** The rows turned to BibTeX. */
	const coded = new SvelteSet<string>();
	const strings = $derived(bibStrings(held));
	/** The form over `part`, read again where anything else has written it. */
	function editingOf({ id, text }: Part): Editing | undefined {
		const editing = editings.get(id);
		if (editing?.text === text) return editing;
		const was = readSource(text, strings);
		return was && { base: text, was, now: was, text };
	}

	/** The form as an object's properties, those that `now` has a use for. The type is one no schema
	 *  has, which draws the plain text input. */
	function propertiesOf(now: SourceFields, was = NO_SOURCE): Record<string, QuillFieldSchema> {
		const part = !blank(now.journal);
		const drawn: Partial<Record<keyof SourceFields, boolean>> = {
			volume: part,
			issue: part,
			pages: part,
			publisher: !part || !!now.publisher || !!was.publisher,
			doi: !!was.doi
		};
		return Object.fromEntries(
			Object.entries(t.strings.bibliographyFields)
				.filter(([name]) => drawn[name as keyof SourceFields] ?? true)
				.map(([name, title]) => [
					name,
					{ type: 'line', title, ui: { compact: !['title', 'authors', 'journal'].includes(name) } }
				])
		) as unknown as Record<string, QuillFieldSchema>;
	}
	/** What `now` cannot be written with, of what it does not have from `was`. */
	function faultsOf(now: SourceFields, was?: SourceFields): DeepDiagnostic[] {
		const fault = (name: keyof SourceFields, message: string): DeepDiagnostic[] =>
			now[name] === was?.[name]
				? []
				: [{ steps: [name], diagnostic: { severity: 'error', message } }];
		return [
			...(blank(now.title) ? fault('title', t.strings.bibliographyUntitled) : []),
			...(/^(\d{4})?$/.test(now.year.trim()) ? [] : fault('year', t.strings.bibliographyYear))
		];
	}
	const boxed = $derived(adding || !works.length);

	/** The form can show what the box holds. */
	const formable = $derived(blank(draft) || !!readSource(draft, strings));

	let buttonEl: HTMLButtonElement | undefined = $state();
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
	/** Take the focus on the button, the dialog staying shut, or where none is drawn in the dialog. */
	export function focus(): void {
		if (buttonEl) buttonEl.focus();
		else show();
	}
	/** What a work added now is wanted for: the text it was asked for from. */
	let wanted: ((key: string) => void) | undefined;
	/** Open the list on the form for a new work. The list shuts once one is added, and `added` is
	 *  told its key. */
	export function open(added: (key: string) => void): void {
		wanted = added;
		turned = undefined;
		flushSync(() => (adding = true));
		show();
		(formEl ?? boxEl)?.focus();
	}
	/** Open the list with the work `key` names unfolded. */
	export function edit(key: string): void {
		wanted = undefined;
		show();
		const part = works.find((p) => p.entry?.key === key);
		if (!part) return;
		flushSync(() => unfolded.add(part.id));
		const row = rowButton(part);
		row?.focus({ preventScroll: true });
		row?.scrollIntoView?.({ block: 'start' });
	}
	/** Open the list, on the form where it holds no work. The browser gives the focus back to
	 *  whatever had it once the dialog shuts, a caret in the text included. */
	function show(): void {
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
	/** Shut the dialog. A work filled in or typed and not yet added is added; what names none waits
	 *  in the box, as a form that is not done waits in its fields. */
	function shut(): void {
		if (boxed && !coding && !unfilled) addFields();
		else if (boxed && coding && typed !== undefined && !blank(typed)) take(typed, true);
		if (dialogEl?.open) hide();
	}
	function hide(): void {
		wanted = undefined;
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
		if (unfilled && blank(typed ?? '')) {
			adding = false;
			turned = undefined;
		}
		unfolded.clear();
		coded.clear();
		editings.clear();
		menu?.close();
		hovered = focused = undefined;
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
	const rest = (): void => (addEl ?? formEl ?? boxEl ?? buttonEl)?.focus();

	// ── Adding ──────────────────────────────────────────────────────────────────
	async function openBox(): Promise<void> {
		adding = true;
		note = '';
		await tick();
		(formEl ?? boxEl)?.focus();
	}
	/** Give the work just added to the text that asked for it, or say how a text cites one. */
	function added(source: string, want: typeof wanted): void {
		const works = bibParts(source).filter((p) => p.work);
		const key = works.length === 1 ? works[0]!.entry?.key : undefined;
		if (!want || !key) return void (note = t.strings.bibliographyCite);
		hide();
		want(key);
	}
	async function closeBox(): Promise<void> {
		wanted = undefined;
		adding = false;
		turned = undefined;
		fields = NO_SOURCE;
		from = undefined;
		shownAs = undefined;
		wrong = [];
		typed = undefined;
		mends = false;
		note = '';
		await tick();
		if (shown) rest();
	}
	/** The form as BibTeX: over the text it was read from, or a new entry. */
	function written(): string {
		if (from) return editEntry(from.text, from.was, fields, strings);
		if (unfilled) return '';
		// A field no longer drawn is not written.
		const drawn = propertiesOf(fields);
		const source = { ...fields };
		for (const name of Object.keys(source) as (keyof SourceFields)[])
			if (!Object.hasOwn(drawn, name)) source[name] = '';
		return writeEntry(source, held);
	}
	/** Show the new work as BibTeX, or back as the form. */
	function turn(code: boolean): void {
		if (code === coding) return;
		note = '';
		wrong = [];
		if (code) {
			shownAs = written();
			mends &&= !!from;
			typed = shownAs || typed;
		} else {
			// Text left as the form wrote it is the form as it stood, a year half typed included.
			// What the form cannot show waits on its side.
			const waits = formable ? undefined : draft;
			if (blank(draft) || waits) {
				fields = NO_SOURCE;
				from = undefined;
			} else if (draft !== shownAs) {
				fields = readSource(draft, strings)!;
				from = { text: draft, was: fields };
			}
			typed = waits;
		}
		turned = code ? 'code' : 'form';
	}
	/** Add the source the form holds. One it cannot write says what is missing. */
	function addFields(): void {
		wrong = faultsOf(fields, from?.was).slice(0, 1);
		if (wrong[0]) return void formEl?.focusPath(wrong[0].steps);
		take(written(), true);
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
		const mended = own && stray && (mends || typed === undefined);
		const base = mended ? '' : held.trimEnd();
		commit([base, joined(fresh).trim()].filter(Boolean).join('\n\n') + '\n');
		const want = wanted;
		if (own || (blank(typed ?? '') && unfilled)) void closeBox();
		else adding = true;
		added(joined(fresh), want);
		return true;
	}
	function onBoxInput(e: Event & { currentTarget: HTMLTextAreaElement }): void {
		if (typed === undefined) mends = !!stray;
		// A paste into an entry edits it.
		const editing = isWork(draft);
		typed = e.currentTarget.value;
		note = '';
		const how = (e as unknown as InputEvent).inputType;
		if (!editing && (how === 'insertFromPaste' || how === 'insertFromDrop')) take(typed, true);
		else if (mends && stray && blank(typed)) commit('');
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
		show();
		if (take(texts.filter((text) => !/\x00/.test(text)).join('\n\n'), false)) return;
		adding = true;
	}
	async function chosen(e: Event & { currentTarget: HTMLInputElement }): Promise<void> {
		const files = [...(e.currentTarget.files ?? [])];
		e.currentTarget.value = '';
		await add(files);
	}

	/** A paste anywhere but in a box of text or a field is a work to add, and so is BibTeX pasted in
	 *  a field of the form for one. */
	function pasted(e: ClipboardEvent): void {
		if (e.target instanceof HTMLTextAreaElement) return;
		const text = e.clipboardData?.getData('text/plain') ?? '';
		const into = e.target instanceof HTMLInputElement;
		if (into ? !(e.target as Element).closest('.qm-bib-box') || !isWork(text) : blank(text)) return;
		e.preventDefault();
		show();
		if (into || !unfilled || !blank(typed ?? '')) return void take(text, false);
		adding = true;
		turned = 'code';
		typed = text;
		take(text, true);
	}

	// ── A row ───────────────────────────────────────────────────────────────────
	function toggle(part: Part): void {
		if (!unfolded.delete(part.id)) return void unfolded.add(part.id);
		coded.delete(part.id);
		editings.delete(part.id);
		settle();
	}
	/** Show a row's work as its entry's own text, or back as the form. */
	function turnRow({ id }: Part, code: boolean): void {
		if (code) coded.add(id);
		else coded.delete(id);
	}
	/** Write what a row's form holds over its entry, less what it cannot be written with. */
	function fill(part: Part, { base, was }: Editing, given: Partial<SourceFields>): void {
		const now = { ...NO_SOURCE, ...given };
		const sound = { ...now };
		for (const { steps } of faultsOf(now, was)) {
			const name = steps[0] as keyof SourceFields;
			sound[name] = was[name];
		}
		const text = editEntry(base, was, sound, strings);
		editings.set(part.id, { base, was, now, text });
		if (text !== part.text) rewrite(part, text);
	}
	function onFormKey(e: KeyboardEvent, part: Part): void {
		if (e.key !== 'Enter' || e.isComposing) return;
		e.preventDefault();
		rowButton(part)?.focus();
		toggle(part);
	}
	/** Cut the source again once a row's edit is over. */
	function settle(): void {
		parts = cut(joined(parts), parts);
	}
	function rewrite(part: Part, text: string): void {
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
		offered = notice?.say(t.strings.undoDeleted(name));
		void tick().then(() => {
			const row = rowButton(next);
			if (row) row.focus();
			else rest();
			// The row that went took the last press with it.
			focused = next?.id;
		});
	}
	/** Stand work `k` at place `to` among the works. What is between them, a comment or a string,
	 *  keeps its place. */
	function move(k: number, to: number, trip = true): void {
		if (!movable || to === k || to < 0 || to >= works.length) return;
		const pressed = document.activeElement;
		const order = works.slice();
		const [part] = order.splice(k, 1);
		order.splice(to, 0, part!);
		if (trip) arm.arm();
		let n = 0;
		parts = parts.map((p) => (p.work ? order[n++]! : p));
		commit(joined(parts));
		// A node moved in the DOM is a node the browser blurred.
		void tick().then(() => {
			if (pressed instanceof HTMLElement && rowEls[part!.id]?.contains(pressed)) pressed.focus();
			else if (trip) rowButton(part)?.focus({ preventScroll: true });
			focused = part!.id;
		});
	}
	/** A work not read to its end would run into whatever came to stand after it. */
	const movable = $derived(works.length > 1 && works.every((p) => isWhole(p.text)));
	const arm = reorderArm();
	span.onEnd(arm.cancel);
	const rowEls: Record<string, HTMLElement | undefined> = {};
	let handleEl: HTMLElement | undefined = $state();
	const drag = rowDrag({
		count: () => works.length,
		box: (k) => rowEls[works[k]!.id]?.getBoundingClientRect(),
		carry(k, by) {
			const row = rowEls[works[k]!.id];
			if (row) row.style.translate = by ? `0 ${by}px` : '';
		},
		// A finger has carried the row there, so it makes no trip of its own.
		move: (k, to, touch) => move(k, to, !touch)
	});
	onDestroy(drag.release);

	/** The row the pointer is on, the one last pressed or reached by the keyboard, and the one
	 *  whose menu is up. */
	let hovered = $state<string>();
	let focused = $state<string>();
	let menuRow = $state<string>();
	let menu: LineMenu | undefined;
	const handled = $derived(
		works.find((_, k) => drag.lifted(k))?.id ?? menuRow ?? hovered ?? focused
	);
	onDestroy(() => menu?.close());
	function pressHandle(part: Part): void {
		if (drag.travelled()) return;
		if (menu) return menu.close();
		const row = rowButton(part);
		if (!handleEl || !row) return;
		menuRow = part.id;
		menu = openLineMenu({
			trigger: handleEl,
			label: nameOf(part),
			beside: () => row.getBoundingClientRect(),
			items: [{ label: t.strings.tableDeleteLine, run: () => remove(part) }],
			closed: () => {
				menu = undefined;
				menuRow = undefined;
			}
		});
	}
	function onMoveKey(e: KeyboardEvent, k: number): void {
		if (!e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || e.isComposing) return;
		if (e.defaultPrevented || drag.held() || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
		e.preventDefault();
		move(k, e.key === 'ArrowUp' ? k - 1 : k + 1);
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
	class={['qm-bibliography', { over, quiet }]}
	ondragover={dragged}
	ondragleave={() => (over = false)}
	ondrop={dropped}
	onpaste={pasted}
>
	{#if !quiet}<button
			bind:this={buttonEl}
			type="button"
			class="qm-focus-ring qm-bib-button"
			{id}
			aria-haspopup="dialog"
			aria-describedby={describedBy}
			onclick={show}
		>
			<span>{label}</span>
			{#if works.length}<span class="qm-bib-count">{works.length}</span>{/if}
			{#if diagnostics?.length}
				<span class="qm-flag" aria-hidden="true"></span>
				<span class="qm-visually-hidden">{t.strings.groupFlagged}</span>
			{/if}
		</button>{/if}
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

{#snippet sides(
	id: string,
	words: string,
	code: boolean,
	text: string | undefined,
	onTurn: (code: boolean) => void,
	refused = false
)}
	{@const form = text === undefined || refused}
	<div class="qm-bib-over">
		<span class="qm-bib-why" {id}>
			{form
				? words
				: isWhole(text!)
					? t.strings.bibliographyFormless
					: t.strings.bibliographyUnfinished}
		</span>
		<div class="qm-bib-sides">
			<button
				type="button"
				class="qm-focus-ring"
				aria-pressed={!code}
				aria-disabled={!form}
				aria-describedby={form ? undefined : id}
				onclick={() => form && onTurn(false)}><span>{t.strings.bibliographyForm}</span></button
			>
			<button type="button" class="qm-focus-ring" aria-pressed={code} onclick={() => onTurn(true)}
				><span>{t.strings.bibliographyCode}</span></button
			>
		</div>
	</div>
{/snippet}

{#snippet list()}
	<div class="qm-bib-list" role="group" aria-label={label}>
		<div class={{ 'qm-tile': works.length }}>
			{#each works as part, k (part.id)}
				{@const unfold = unfolded.has(part.id)}
				{@const name = nameOf(part)}
				{@const title = titleOf(part)}
				<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
				<div
					class={[
						'qm-bib-row',
						{ held: part.id === menuRow, lifted: drag.lifted(k), carried: drag.carried(k) }
					]}
					data-qm-part={part.id}
					data-drop={drag.dropSide(k)}
					bind:this={rowEls[part.id]}
					animate:reorder={arm.armed}
					onpointerenter={(e) => {
						if (e.pointerType !== 'touch') hovered = part.id;
					}}
					onpointerleave={() => (hovered = undefined)}
					onfocusin={(e) => {
						if (!byPointer(e.currentTarget.closest<HTMLElement>('[data-qm-root]') ?? undefined))
							focused = part.id;
					}}
					onfocusout={(e) => {
						if (!e.currentTarget.contains(e.relatedTarget as Node | null)) focused = undefined;
					}}
					onclick={() => (focused = part.id)}
					onkeydown={(e) => onMoveKey(e, k)}
				>
					<div class="qm-bib-head">
						<button
							type="button"
							id={`qm-${uid}-${part.id}`}
							class="qm-control-box qm-focus-ring qm-bib-summary"
							aria-expanded={unfold}
							aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Meta+Backspace Control+Backspace"
							onclick={() => toggle(part)}
							onkeydown={(e) => onRowKey(e, part)}
						>
							<Icon name="chevron-right" size={CHEVRON} class="qm-disclosure" />
							<span class="qm-bib-words">
								{name}{#if title}{' '}<span class="qm-bib-title">{title}</span>{/if}
							</span>
						</button>
						{#if handled === part.id}
							<LineHandle
								bind:el={handleEl}
								{drag}
								{k}
								label={t.strings.arrayRowAction(t.strings.arrayRowMenu, name)}
								{movable}
								open={menuRow === part.id}
								onpress={() => pressHandle(part)}
								onlift={() => menu?.close()}
							/>
						{/if}
					</div>
					{#if unfold}
						{@const editing = editingOf(part)}
						{@const code = !editing || coded.has(part.id)}
						<div class="qm-bib-entry">
							{@render sides(
								`qm-${uid}-${part.id}-why`,
								'',
								code,
								editing ? undefined : part.text,
								(code) => turnRow(part, code)
							)}
							{#if editing && !code}
								<!-- svelte-ignore a11y_no_static_element_interactions -->
								<div
									onfocusout={() => {
										const faults = faultsOf(editing.now, editing.was);
										if (faults.length) editings.set(part.id, { ...editing, wrong: faults });
									}}
								>
									<ObjectField
										value={{ ...editing.now }}
										properties={propertiesOf(editing.now, editing.was)}
										flat
										placed
										labelledBy={`qm-${uid}-${part.id}`}
										idBase={`qm-${uid}-${part.id}-source`}
										contentAt={() => undefined}
										onCommit={(v) => fill(part, editing, v)}
										onCellKey={(e) => onFormKey(e, part)}
										diagnostics={editing.wrong}
									/>
								</div>
							{:else}
								<textarea
									class="qm-input qm-focus-ring qm-bib-source"
									rows={Math.min(14, Math.max(3, part.text.split('\n').length))}
									spellcheck="false"
									autocapitalize="off"
									dir="auto"
									aria-label={name}
									value={part.text}
									oninput={(e) => {
										coded.add(part.id);
										rewrite(part, e.currentTarget.value);
									}}
									onblur={settle}></textarea>
							{/if}
						</div>
					{/if}
				</div>
			{/each}
			{#if boxed}
				<div class="qm-bib-box">
					{@render sides(
						`qm-${uid}-why`,
						t.strings.refNew,
						coding,
						!coding || formable ? undefined : draft,
						turn,
						refused
					)}
					{#if !coding}<ObjectField
							bind:this={formEl}
							value={{ ...fields }}
							properties={propertiesOf(fields, from?.was)}
							flat
							placed
							idBase={`qm-${uid}-source`}
							contentAt={() => undefined}
							onCommit={(v) => {
								fields = { ...NO_SOURCE, ...v };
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
							aria-invalid={refused || undefined}
							value={draft}
							oninput={onBoxInput}
							onkeydown={onBoxKey}></textarea>{/if}
					<div class="qm-bib-foot">
						{#if !coding || !blank(draft)}
							<button
								type="button"
								class="qm-chip qm-focus-ring"
								onclick={() => (coding ? take(draft, true) : addFields())}
							>
								{t.strings.arrayAdd}
							</button>
						{/if}
						{#if coding}
							<button type="button" class="qm-chip qm-focus-ring" onclick={() => fileEl?.click()}>
								{t.strings.bibliographyFile}
							</button>
						{/if}
						{#if works.length}
							<button type="button" class="qm-chip qm-focus-ring" onclick={closeBox}>
								{t.strings.bibliographyCancel}
							</button>
						{/if}
					</div>
				</div>
			{/if}
		</div>
		{#if !boxed}
			<div class="qm-add-below">
				<button
					bind:this={addEl}
					type="button"
					class="qm-chip qm-focus-ring qm-tap-floor"
					aria-label={t.strings.arrayAddTo(label)}
					onclick={openBox}>+ {t.strings.arrayAdd}</button
				>
			</div>
		{/if}
		<p id={noteId} class={['qm-bib-note', { refused }]} role="status">{note}</p>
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
	.qm-bibliography.over > .qm-bib-button,
	.qm-bibliography.over > .qm-bib-dialog {
		outline: var(--_qm-ring);
	}
	/* As tall as a shut section's pill (`Card`), and drawn as a reference is in the text
	 (`core/codec/prose.css`): one opens a work and this opens them all. */
	.qm-bib-button {
		display: flex;
		align-items: center;
		gap: var(--_qm-space-2);
		max-width: 100%;
		border: none;
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-surface-hover);
		padding: calc(var(--_qm-space) + var(--_qm-space-half)) var(--_qm-nest);
		font: inherit;
		font-size: var(--_qm-text-body);
		font-weight: var(--_qm-weight-mid);
		line-height: var(--_qm-leading-tight);
		color: var(--_qm-ink-default);
		cursor: pointer;
		transition: color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	@media (hover: hover) {
		.qm-bib-button:hover {
			color: var(--_qm-ink);
		}
	}
	/* The press takes the row's height, which is a finger's. */
	.qm-bibliography {
		position: relative;
		display: flex;
		align-items: center;
		width: fit-content;
		max-width: 100%;
		min-height: max(
			var(--_qm-tap-min),
			calc(var(--_qm-text-body) * var(--_qm-leading-tight) + 5 * var(--_qm-space))
		);
	}
	.qm-bibliography.quiet {
		min-height: 0;
	}
	.qm-bib-button::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.qm-bib-count {
		font-variant-numeric: tabular-nums;
		color: var(--_qm-ink-label);
	}
	/* The switch stands over what it turns, so it holds still as the height under it changes. */
	.qm-bib-over {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--_qm-space-3);
	}
	.qm-bib-why {
		min-width: 0;
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-tight);
		color: var(--_qm-ink-label);
	}
	.qm-bib-box .qm-bib-why {
		font-weight: var(--_qm-weight-mid);
	}
	.qm-bib-sides {
		position: relative;
		display: flex;
		flex-shrink: 0;
		align-items: center;
		min-height: var(--_qm-tap-min);
	}
	/* The track, drawn short of the finger's height the two halves keep. */
	.qm-bib-sides::before {
		content: '';
		position: absolute;
		inset-inline: 0;
		height: calc(7 * var(--_qm-space));
		border-radius: var(--_qm-radius-pill);
		background: var(--_qm-surface-pill);
	}
	.qm-bib-sides > button {
		position: relative;
		display: flex;
		align-items: center;
		align-self: stretch;
		border: none;
		border-radius: var(--_qm-radius-pill);
		background: none;
		padding: 0 var(--_qm-space-half);
		font: inherit;
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
		cursor: pointer;
	}
	.qm-bib-sides > button > span {
		display: flex;
		align-items: center;
		height: calc(6 * var(--_qm-space));
		padding-inline: var(--_qm-space-2);
		border-radius: var(--_qm-radius-pill);
	}
	.qm-bib-sides > button[aria-pressed='true'] {
		color: var(--_qm-ink);
	}
	.qm-bib-sides > button[aria-pressed='true'] > span {
		background: var(--_qm-bg);
		box-shadow: 0 0 0 var(--_qm-border-width) var(--_qm-well-edge);
	}
	.qm-bib-sides > button[aria-disabled='true'] {
		opacity: var(--_qm-opacity-idle);
		cursor: default;
	}
	@media (forced-colors: active) {
		.qm-bib-button {
			border: var(--_qm-border-width) solid;
		}
		.qm-bib-sides > button[aria-pressed='true'] > span {
			outline: var(--_qm-border-width) solid Highlight;
		}
	}
	/* Over the page in the browser's top layer, so no pane clips it, and still the root's child, so
	   it draws by the root's dials. The dialog scrolls inside, under its heading. */
	.qm-bib-dialog {
		box-sizing: border-box;
		width: min(42rem, 100vw - 2 * var(--_qm-space-3));
		max-width: none;
		max-height: min(48rem, 100dvh - 2 * var(--_qm-space-5));
		padding: 0;
		border: var(--_qm-border-width) solid var(--_qm-border-raised);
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
	.qm-bib-row + .qm-bib-box {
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
		padding-inline: var(--_qm-nest);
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
	/* A list's row under its menu and its drag (`ArrayField`). */
	.qm-bib-row {
		position: relative;
	}
	.qm-bib-row.held > .qm-bib-head {
		background: color-mix(in oklab, var(--_qm-accent) 12%, var(--_qm-surface));
		border-radius: var(--_qm-radius);
	}
	.qm-bib-row.carried {
		z-index: 3;
		border-radius: var(--_qm-radius);
		background: var(--_qm-surface-raised);
		box-shadow:
			inset 0 0 0 var(--_qm-border-width) var(--_qm-well-edge),
			var(--_qm-rise);
	}
	.qm-bib-row.lifted:not(.carried) > .qm-bib-head > .qm-bib-summary {
		opacity: var(--_qm-opacity-muted);
	}
	.qm-bib-row[data-drop]::before {
		content: '';
		position: absolute;
		inset-inline: 0;
		z-index: 4;
		height: var(--_qm-ring-width);
		border-radius: var(--_qm-radius-pill);
		background: var(--_qm-accent);
		pointer-events: none;
	}
	.qm-bib-row[data-drop='before']::before {
		top: calc(-0.5 * var(--_qm-ring-width));
	}
	.qm-bib-row[data-drop='after']::before {
		bottom: calc(-0.5 * var(--_qm-ring-width));
	}
	.qm-bibliography textarea[aria-invalid] {
		box-shadow: inset 0 0 0 var(--_qm-ring-width) var(--_qm-danger);
		background-image: linear-gradient(var(--_qm-danger-tint), var(--_qm-danger-tint));
	}
	.qm-bibliography textarea {
		display: block;
		resize: vertical;
	}
	.qm-bib-entry {
		padding-inline: var(--_qm-nest) var(--_qm-space-3);
		padding-block-end: var(--_qm-space-3);
	}
	.qm-bib-source {
		width: 100%;
		font-family: var(--_qm-font-mono);
		font-size: var(--_qm-text-label);
	}
	/* Under 16px, iOS zooms the page to a box as it takes the caret. */
	@media (pointer: coarse) {
		.qm-bibliography :is(textarea, :is(.qm-bib-box, .qm-bib-entry) :global(input)) {
			font-size: var(--_qm-text-body);
		}
	}
	.qm-tile > .qm-bib-box {
		padding: var(--_qm-space-3);
		padding-block-end: 0;
	}
	/* As a section's fields stand (`Card`). */
	.qm-bib-list {
		--row-gap: var(--_qm-space-3);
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
	.qm-bib-list > .qm-add-below {
		margin-block-start: var(--_qm-space);
	}
	.qm-bib-note {
		margin: 0;
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
	.qm-bib-note.refused {
		color: var(--_qm-danger);
	}
	.qm-bib-note:not(:empty) {
		padding-block: var(--_qm-space) var(--_qm-space-2);
	}
</style>
