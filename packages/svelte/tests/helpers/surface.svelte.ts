// The mounted-surface helpers the visual suites share: jsdom stubs, the mount, and DOM lookups.
// Each file declares `@vitest-environment jsdom` and registers `afterEach(unmountAll)` itself: a
// hook registered here would bind to the first importer.
import { chordInit } from './chord.js';
import { mount, unmount, flushSync, tick, type Component } from 'svelte';
import type { Document, Quill, QuillCardSchema } from '@quillmark/wasm';
import type { EditorView } from 'prosemirror-view';
import type { EditorError } from '$lib/core';
import type {
	ActiveLeaf,
	EditorChange,
	ReviewDrawn,
	ReviewEvent,
	ReviewItem,
	VisualEditorVerbs
} from '$lib/visual';
import { proposalsBetween } from '$lib/visual';
import type { ActiveProse } from '$lib/visual/leaves';
import type { VisualEditorProps } from '$lib/visual/props';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { fieldTitle, groupLabel } from '$lib/visual/structure';
import VisualEditor from '$lib/visual/VisualEditor.svelte';
import VisualEditorInner from '$lib/visual/VisualEditorInner.svelte';
import { example } from './fixtures.js';

/**
 * What jsdom lacks and a mount reaches: scroll, animation (the arrival wash notes its host), caret
 * rects, pointer capture and a dialog's opening. Every mount calls it; `??=` keeps a file's own stub.
 */
export function stubLayout(): void {
	Element.prototype.scrollIntoView ??= () => {};
	Element.prototype.getAnimations ??= () => [];
	Element.prototype.animate ??= function (this: Element, _frames, options) {
		if (typeof options === 'object' && options.pseudoElement === '::after') washed.add(this);
		return {} as Animation;
	};
	Element.prototype.hasPointerCapture ??= () => false;
	Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.open = false;
		this.dispatchEvent(new Event('close'));
	};
	Range.prototype.getBoundingClientRect ??= () => new DOMRect();
}

/** `VisualEditorInner` also holds the active prose leaf. */
export interface InnerRef extends VisualEditorVerbs {
	getActiveLeaf(): ActiveProse | undefined;
}

export interface Mounted<E = VisualEditorVerbs> {
	target: HTMLElement;
	editor: E;
	/** The props the surface mounted over, reactive: a write re-renders it. */
	props: VisualEditorProps;
	changes: EditorChange[];
	errors: EditorError[];
	active: ActiveLeaf[];
	unmount(): void;
}

const live = new Set<() => void>();
/** Every host a wash has played on since the last unmount. */
const washed = new Set<Element>();

/** Unmount every surface still mounted. */
export function unmountAll(): void {
	for (const off of [...live]) off();
	washed.clear();
}

function mountWith<E extends object>(
	component: Component<VisualEditorProps, E>,
	q: Quill,
	doc: Document,
	extra: Partial<VisualEditorProps>
): Mounted<E> {
	stubLayout();
	const target = document.createElement('div');
	document.body.appendChild(target);
	const changes: EditorChange[] = [];
	const errors: EditorError[] = [];
	const active: ActiveLeaf[] = [];
	const props: VisualEditorProps = $state({
		doc,
		quill: q,
		onChange: (c: EditorChange) => changes.push(c),
		onError: (e: EditorError) => errors.push(e),
		onActiveLeafChange: (a: ActiveLeaf) => active.push(a),
		...extra
	});
	const app = mount(component, { target, props });
	flushSync();
	const off = () => {
		if (!live.delete(off)) return;
		void unmount(app);
		target.remove();
	};
	live.add(off);
	return { target, editor: app as E, props, changes, errors, active, unmount: off };
}

/** Holds the component to the verbs it documents: one it lacks is a type error. */
const verbs: Component<VisualEditorProps, VisualEditorVerbs> = VisualEditor;

export const mountEditor = (q: Quill, doc: Document, extra: Partial<VisualEditorProps> = {}) =>
	mountWith(verbs, q, doc, extra);

/** Mounted at `VisualEditorInner`, whose `getActiveLeaf` is the door an edit takes: jsdom
 *  drives no contenteditable, so one is a transaction dispatched into the leaf's view. */
export const mountInner = (q: Quill, doc: Document, extra: Partial<VisualEditorProps> = {}) =>
	mountWith<InnerRef>(VisualEditorInner as Component<VisualEditorProps, InnerRef>, q, doc, extra);

export interface Reviewed<E = VisualEditorVerbs> extends Mounted<E> {
	doc: Document;
	events: ReviewEvent[];
	/** Each report of what the surface draws, the last the current one. */
	drawn: ReviewDrawn[];
	/** Each change named current. */
	lit: (string | undefined)[];
}

/** An editor over `doc` under review, with all it tells its host. */
export function mountReview<E = VisualEditorVerbs>(
	q: Quill,
	doc: Document,
	review: ReviewItem[],
	mount: (
		q: Quill,
		doc: Document,
		extra: Partial<VisualEditorProps>
	) => Mounted<E> = mountEditor as never
): Reviewed<E> {
	const events: ReviewEvent[] = [];
	const drawn: ReviewDrawn[] = [];
	const lit: (string | undefined)[] = [];
	const mounted = mount(q, doc, {
		review,
		onReview: (e) => events.push(e),
		onReviewDrawn: (d) => drawn.push(d),
		onReviewFocus: (id) => lit.push(id)
	});
	return { ...mounted, doc, events, drawn, lit };
}

/** `mountReview` over the quill's own example, `seed` written to it first. */
export function reviewExample(
	q: Quill,
	items: (doc: Document) => ReviewItem[],
	seed?: (doc: Document) => void
): Reviewed {
	const doc = example(q);
	seed?.(doc);
	return mountReview(q, doc, items(doc));
}

/** The focused leaf's own view, for a transaction to be dispatched into. */
export const activeView = (editor: InnerRef): EditorView => editor.getActiveLeaf()!.views.view;

/** A field by the text of its own label: the first label inside the field's box, which
 *  for a control that owns its label row (an array, a matrix) is that row's, else the
 *  header of the panel it heads. */
export function field(target: HTMLElement, label: string): HTMLElement {
	const match =
		[...target.querySelectorAll<HTMLElement>('.qm-field')].find(
			(f) => f.querySelector('.qm-field-label span')?.textContent === label
		) ?? headed(target, label);
	if (!match) throw new Error(`no field labelled ${label}`);
	return match;
}

/** The field a panel header names in place of a label of its own: a header carries an
 *  id only where it heads one. */
function headed(target: HTMLElement, label: string): HTMLElement | undefined {
	const header = [...target.querySelectorAll<HTMLElement>('.qm-group-header')].find(
		(h) => h.id && h.textContent?.trim() === label
	);
	const panel = header && document.getElementById(header.getAttribute('aria-controls')!);
	return panel?.querySelector<HTMLElement>('.qm-field') ?? undefined;
}

/** Open the group section whose header reads `label`, as a press does. */
export function openGroup(target: HTMLElement, label: string): void {
	const header = [...target.querySelectorAll<HTMLElement>('.qm-group-header')].find((h) =>
		h.textContent?.includes(label)
	);
	if (!header) throw new Error(`no group header ${label}`);
	if (header.getAttribute('aria-expanded') !== 'true') header.click();
	flushSync();
}

/** The field `name` of `card`, by the label its schema gives it, its group section
 *  opened first. */
export function openField(target: HTMLElement, card: QuillCardSchema, name: string): HTMLElement {
	const schema = card.fields[name];
	if (schema.ui?.group) openGroup(target, groupLabel(card, schema.ui.group));
	return field(target, fieldTitle(name, schema));
}

/** Type into a text control: the input event a text commit rides and the change a
 *  number settles at. */
export function type(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	input.dispatchEvent(new Event('change', { bubbles: true }));
	flushSync();
}

/** The prose leaf `scope` is or holds: what a `text` or `richtext` value mounts. */
export function leaf(scope: HTMLElement): HTMLElement {
	const found = scope.matches('.ProseMirror')
		? scope
		: scope.querySelector<HTMLElement>('.ProseMirror');
	if (!found) throw new Error('no prose leaf in scope');
	return found;
}

/** The text of the leaf `scope` is or holds. */
export const leafText = (scope: HTMLElement): string => leaf(scope).textContent ?? '';

/** Replace a leaf's whole text as a hand does: select all, then paste `text` over the
 *  selection, or Backspace it away for the empty answer. Each step is a DOM event PM
 *  handles, so the commit is the leaf's own. */
export function typeLeaf(scope: HTMLElement, text: string): void {
	const el = leaf(scope);
	press(el, 'a', { ctrlKey: true });
	if (text === '') press(el, 'Backspace');
	else paste(el, text);
}

export function press(el: HTMLElement, key: string, init: KeyboardEventInit = {}): void {
	el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
	flushSync();
}

/** Answer review item `id` as a reader does with the pointer: a press on the change makes it
 *  current, and the answer card's button answers it. */
export function answerOn(target: HTMLElement, id: string, action: 'accept' | 'dismiss'): void {
	const at = target.querySelector<HTMLElement>(`[data-qm-review~="${CSS.escape(id)}"]`);
	if (!at) throw new Error(`no review item ${id} drawn`);
	at.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
	flushSync();
	target.querySelector<HTMLButtonElement>(`.qm-review-card .qm-review-card-${action}`)!.click();
	flushSync();
}

/** A paste as the DOM delivers one: jsdom implements no `DataTransfer`, and `getData`
 *  is all ProseMirror's paste handler reads. */
export function paste(el: HTMLElement, text: string): void {
	const event = new Event('paste', { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'clipboardData', {
		value: { getData: (type: string) => (type === 'text/plain' ? text : '') }
	});
	el.dispatchEvent(event);
	flushSync();
}

/** The note a held leaf draws, inside its own box and naming nothing but itself. */
export function heldNote(leaf: HTMLElement): HTMLElement | null {
	const ids = (leaf.getAttribute('aria-describedby') ?? '').split(' ');
	const note = ids
		.map((id) => document.getElementById(id))
		.find((el) => el && !el.matches('.qm-leave-hint'));
	return note && leaf.closest('.qm-control-box')?.contains(note) ? note : null;
}

/** The enum trigger `scope` is or holds. */
export function trigger(scope: HTMLElement): HTMLElement {
	const found = scope.matches('.qm-select')
		? scope
		: scope.querySelector<HTMLElement>('.qm-select');
	if (!found) throw new Error('no enum trigger in scope');
	return found;
}

/** Open an enum's list as a pointer does: the primitive acts on `pointerdown`, and the
 *  click settles it. */
export function openList(scope: HTMLElement): HTMLElement {
	const el = trigger(scope);
	el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
	el.click();
	flushSync();
	return el;
}

/** Pick an option off an enum as a pointer does, the primitive committing on
 *  `pointerup`. `null` presses the selected option, which unselects it. A member is found by its value, which the row
 *  carries as `data-value` where its label draws it humanized. */
export function pick(scope: HTMLElement, text: string | null): void {
	openList(scope);
	const row = [...document.querySelectorAll<HTMLElement>('.qm-select-item')].find((el) =>
		text === null ? 'selected' in el.dataset : el.dataset.value === text
	);
	if (!row) throw new Error(`no option ${text ?? 'selected'} in the open list`);
	row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
	flushSync();
}

/** The handle the list or table under `scope` draws, if a row of it has one. */
export const lineHandle = (scope: HTMLElement): HTMLButtonElement | null =>
	scope.querySelector<HTMLButtonElement>('.qm-line-handle');

/** Row `k`'s handle, which the pointer over the row brings up. */
export function rowHandle(scope: HTMLElement, k: number): HTMLButtonElement {
	const row = scope.querySelectorAll<HTMLElement>('.qm-array-row')[k];
	row.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
	flushSync();
	return lineHandle(scope)!;
}

/** What row `k`'s menu offers, opened. */
export function rowMenu(scope: HTMLElement, k: number): HTMLElement[] {
	rowHandle(scope, k).click();
	flushSync();
	return [...document.querySelectorAll<HTMLElement>('.qm-line-menu-item')];
}

/** Take `label` from row `k`'s menu. */
export const pickRow = (scope: HTMLElement, k: number, label: string): void =>
	rowMenu(scope, k)
		.find((el) => el.textContent === label)!
		.click();

/** Delete row `k` from its menu. */
export const removeRow = (scope: HTMLElement, k: number): void =>
	pickRow(scope, k, DEFAULT_VISUAL_STRINGS.tableDeleteLine);

/** What the menu of the card in `slot` offers, opened. */
export function cardMenu(slot: HTMLElement): HTMLElement[] {
	slot.querySelector<HTMLButtonElement>('.qm-card-menu-btn')!.click();
	flushSync();
	return [...document.querySelectorAll<HTMLElement>('.qm-card-menu [role="menuitem"]')];
}
/** Take `label` from the menu of the card in `slot`: by a key, or with `detail` 1 by a pointer. */
export function pickCard(slot: HTMLElement, label: string, detail = 0): void {
	cardMenu(slot)
		.find((el) => el.textContent === label)!
		.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
	flushSync();
}
export const deleteCard = (slot: HTMLElement): void =>
	pickCard(slot, DEFAULT_VISUAL_STRINGS.cardDelete);

/** The collapsed rows' summary buttons, in DOM order, scoped to the first repeater
 *  under `scope` (or `scope` itself) and to its own rows: a nested list's are under an
 *  open row and read separately. */
export function summaries(scope: HTMLElement): HTMLButtonElement[] {
	const arr = scope.classList.contains('qm-array') ? scope : repeater(scope);
	return [
		...arr.querySelectorAll<HTMLButtonElement>(
			':scope > .qm-array-tile > .qm-array-rows > .qm-array-row > .qm-element-head > .qm-element-summary'
		)
	];
}
/** The rows' accessible names, open or collapsed: the label with the title each draws. */
export const summaryTexts = (arr: HTMLElement): string[] =>
	summaries(arr).map((s) => s.getAttribute('aria-label') ?? '');
/** Opens row `k` where it is collapsed: a list of one record already draws it open. */
export function openRow(scope: HTMLElement, k: number): void {
	const summary = summaries(scope)[k];
	if (summary.getAttribute('aria-expanded') !== 'true') summary.click();
	flushSync();
}

/** The repeater inside a field or a cell: the `.qm-array` box a `Field` or a subform
 *  cell mounts. */
export function repeater(scope: HTMLElement): HTMLElement {
	const found = scope.querySelector<HTMLElement>('.qm-array');
	if (!found) throw new Error('no repeater in scope');
	return found;
}

/** Two ticks, not one: a post-flush hop awaits `span.resumes(tick())`, so it resumes
 *  one microtask deeper than the `tick()` a caller awaits. */
export async function settle(): Promise<void> {
	await tick();
	await tick();
}

/** Where the caret sits, as the DOM reports it: an array element registers no prose
 *  lane, so `onCaretMove` says nothing about one and the selection is the witness. */
export const caret = () => {
	const sel = window.getSelection();
	return { text: sel?.anchorNode?.textContent, offset: sel?.anchorOffset };
};

/** The one host a wash played on: a landing is a discrete act, so a test that lands
 *  once has one. */
export function washHost(target: HTMLElement): HTMLElement | undefined {
	const hosts = [...washed].filter((h): h is HTMLElement => target.contains(h));
	if (hosts.length !== 1) throw new Error(`${hosts.length} washes on the surface`);
	return hosts[0];
}

export { chordInit };

/** Press a whole binding on `el`. */
export function chord(el: HTMLElement, binding: string, init: KeyboardEventInit = {}): void {
	const { key, ...mods } = chordInit(binding);
	press(el, key, { ...mods, ...init });
}

/** The words proposal `id` draws struck and inserted under `root`. */
export const drawnOf = (root: ParentNode, id: string): [string, string] => {
	const words = (selector: string) =>
		[...root.querySelectorAll(`${selector}[data-qm-review~="${id}"]`)]
			.map((el) => el.textContent)
			.join('');
	return [words('.qm-review-del'), words('.qm-review-ins')];
};

/** The proposals from `base` to `answer`, numbered `p0`, `p1`, … */
export const between = (q: Quill, base: Document, answer: Document) => {
	let n = 0;
	return proposalsBetween(q, base, answer, () => `p${n++}`).items;
};
