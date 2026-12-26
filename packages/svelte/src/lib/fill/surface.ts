// Fill: the page as the place a reader answers. Every box the session's backend reports is a
// real control in the plane the preview lends, opened by the door `model.ts` gives it and
// written through `binding.ts`. Text is typed in the box in the face, at the size and on the
// baseline the engine reports (`session.fit`), over a cover the page repaints under, so the
// raster that replaces it on close draws the same words in the same place. Framework-free.
import type { ChangeSet, Document, LiveSession, Quill, TextFit, Widget } from '@quillmark/wasm';
import type { DocPath, Landing } from '../core/address.js';
import { errorMessage, reportError, type EditorErrorHandler } from '../core/errors.js';
import { applyPercentRect, rectToPercent } from '../preview/geometry.js';
import { ACTUAL, MAX_ZOOM } from '../preview/zoom.js';
import { guidanceText, renderGuidance } from '../visual/guidance.js';
import { schemaOf } from '../core/schema.js';
import { fieldTitle, humanize, kindTitle } from '../visual/structure.js';
import { createBinding, type Bound } from './binding.js';
import { ASCENT, familyOf, FILL_FACES, loadFaces, type FillFaces } from './faces.js';
import { adds, shapeOf, stopsOf, textOf, valueOf, type Box, type Stop } from './model.js';
import { mergeFillStrings, type FillStringsInput } from './strings.js';

/** How far the cover stands inside the box, so the form's own rule around it still shows. */
const COVER_INSET_PT = 0.75;
/** The least size, in CSS px, a box's text may take before opening it zooms the page. */
const READABLE_PX = 13;
/** The same, under a finger: below it iOS zooms the whole host page itself as the box takes the
 *  focus, and never zooms it back. */
const READABLE_TOUCH_PX = 16;
/** The room, in CSS px, an open box keeps around it in the pane, for the caption beside it. */
const CAPTION_ROOM_PX = 40;
/** The room, in CSS px, an open box keeps over the edge of what an on-screen keyboard leaves. */
const KEYBOARD_ROOM_PX = 12;
/** The most of the screen's height, as a fraction of it, an opened note takes before it scrolls. */
const NOTE_REACH = 0.4;
/** How far down the pane, as a fraction of it, an open box may stand under a finger: an
 *  on-screen keyboard rising over the rest would hide it. */
const TOUCH_REACH = 0.4;

const coarse = (): boolean =>
	typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** The preview verbs Fill calls: a mounted `<Preview>` and a `PreviewController` carry them. */
export interface FillPreview {
	refresh(change: ChangeSet): void;
	setZoom(zoom: number | undefined): void;
	zoom(): number | undefined;
	paperAt(page: number, x: number, y: number): string | undefined;
	keepClear(strip: { top: number; bottom: number } | undefined): void;
}

/** @experimental */
export interface FillOptions {
	/** Borrowed: Fill frees neither. */
	quill: Quill;
	doc: Document;
	preview: FillPreview;
	/** Lay no box: the page is the preview's alone ({@link FillController.setReadOnly}). */
	readOnly?: boolean;
	/**
	 * Fill wrote `field` in the document. A host with another surface over the document re-reads
	 * it there, and a host that compiles ({@link settle}) schedules one.
	 *
	 * @example Beside an editor, on a workspace whose `preview` getter answers this Fill and
	 * whose `flush` is `settle`:
	 * ```ts
	 * onWrite: (field) => {
	 * 	editor.refresh();
	 * 	editor.applyExternal(field);
	 * 	ws.wrote();
	 * }
	 * ```
	 */
	onWrite?(field: DocPath): void;
	/**
	 * The host compiles: resolves once the page shows the document as written, after the host has
	 * called {@link FillController.sync}. A workspace's `flush` is one. Without it Fill compiles
	 * the session itself and refreshes the preview.
	 */
	settle?(): Promise<void>;
	/**
	 * A box whose value is edited through the schema's control was activated: the editor's
	 * `setCaret` takes it. Without it such a box is inert.
	 */
	onPick?(at: Landing): void;
	/** Whether Fill has a write of its own to take back, and one to put back, after each change. */
	onHistory?(can: FillHistory): void;
	onError?: EditorErrorHandler;
	/** Where the form faces are, for a host that serves them itself; unset takes the package's. */
	faces?: Partial<FillFaces>;
	strings?: FillStringsInput;
}

export interface FillHistory {
	undo: boolean;
	redo: boolean;
}

export interface FillController {
	/** Lay the stops into `layers`, the preview's planes, in place of any laid before. */
	lay(layers: readonly HTMLElement[]): void;
	/** The session compiled: read its widgets and the document again. */
	sync(): void;
	/**
	 * Read `next` from here on, `over` another quill and document where given. Called before the
	 * preview shows `next`, whose planes `lay` then takes. An open box is dropped, what it wrote
	 * standing in the document it wrote, and another document starts with no history.
	 */
	setSession(next: LiveSession, over?: { quill: Quill; doc: Document }): void;
	/** Take every box off the page, or lay them again. The open box closes, and `undo` and `redo`
	 *  take nothing until the boxes are back. */
	setReadOnly(on: boolean): void;
	/** Close the open box. Resolves once the page under it is current. */
	close(): Promise<void>;
	/**
	 * Take back Fill's newest write, a box's typing since it opened being one: the field rests as
	 * the document held it before. `false` where there is none. `Mod-Z` on a resting box is this.
	 */
	undo(): boolean;
	/** Put back the write `undo` took last, until Fill writes again. */
	redo(): boolean;
	destroy(): void;
}

/** One write of Fill's, as the document held the field before it and after. */
interface Step {
	field: DocPath;
	before: unknown;
	after: unknown;
	/** The open box still writing it, so its keystrokes are one step. */
	live?: Open;
}

interface Open {
	stop: Stop;
	box: Box;
	el: HTMLElement;
	control: HTMLElement;
	/** The text the field holds, so an input that changes nothing writes nothing. */
	text: string;
	/** The text the field held as the box opened. */
	opened: string;
	watch?: ResizeObserver;
	/** The reader has touched or wheeled the page since the box opened: where it stands is theirs. */
	steered?: boolean;
}

/** What can be wrong with a box's text, the first to be said first. */
const WRONGS = ['refused', 'overflows', 'unencodable'] as const;
type Wrong = (typeof WRONGS)[number];

/** A box as its note says it, each part empty where there is none. */
interface About {
	name: string;
	/** How its text is written. */
	format: string;
	description: string;
}

const count = (text: string, ch: string): number => text.split(ch).length - 1;

let serial = 0;

/** @experimental */
export function createFill(initial: LiveSession, opts: FillOptions): FillController {
	let session = initial;
	const { preview } = opts;
	let { quill, doc, readOnly = false } = opts;
	const t = mergeFillStrings(opts.strings);
	let binding = createBinding(quill, doc);
	const id = `qm-fill-${++serial}`;

	let layers: readonly HTMLElement[] = [];
	let widgets: Widget[] = [];
	let stops: Stop[] = [];
	let shape = '';
	const els = new Map<number, HTMLElement>();
	const lifts = new Map<HTMLElement, () => void>();
	let open: Open | undefined;
	/** A stop taking focus without opening: the one a closing box hands the focus back to. */
	let quiet: HTMLElement | undefined;
	let pressed: { x: number; y: number } | undefined;
	/** Typing Fill has written and not compiled: it compiles when its box closes. */
	let pending = false;
	let zoomed: { from: number | undefined; to: number | undefined } | undefined;
	let destroyed = false;

	function fault(what: string, err: unknown, path?: DocPath): void {
		reportError(opts.onError, {
			code: path ? 'commit-refused' : 'paint-failed',
			severity: 'error',
			message: `${what}: ${errorMessage(err)}`,
			cause: err,
			path
		});
	}

	// ── History ──────────────────────────────────────────────────────────────

	const done: Step[] = [];
	const undone: Step[] = [];

	const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

	/** Text a box closed on that its field does not take, and what the field holds in its place. */
	const refusals = new Map<DocPath, { text: string; held: unknown }>();

	/** The refused text `field` still waits on: none once anyone has written the field. */
	function refusalOf(field: DocPath | undefined): string | undefined {
		const refusal = field === undefined ? undefined : refusals.get(field);
		if (!refusal || same(binding.held(field!), refusal.held)) return refusal?.text;
		refusals.delete(field!);
		return undefined;
	}

	const told = (): void =>
		opts.onHistory?.({ undo: !readOnly && done.length > 0, redo: !readOnly && undone.length > 0 });

	/** Write `value` at `field`, as one step or as more of the step `live` is writing. */
	function commit(field: DocPath, value: unknown, live?: Open): void {
		const before = binding.held(field);
		binding.write(field, value);
		const last = done.at(-1);
		if (live && last?.live === live) last.after = binding.held(field);
		else done.push({ field, before, after: binding.held(field), live });
		undone.length = 0;
		told();
	}

	/** Take back what `at` has written since it opened: what stands in it now is no value. */
	function retract(at: Open): void {
		const last = done.at(-1);
		if (!last || last.live !== at || !same(binding.held(last.field), last.after)) return;
		try {
			binding.put(last.field, last.before);
		} catch (err) {
			return fault(`writing ${last.field} was refused`, err, last.field);
		}
		done.pop();
		at.text = at.opened;
		told();
		wrote(last.field, false);
	}

	function step(from: Step[], to: Step[], side: 'before' | 'after'): boolean {
		if (readOnly) return false;
		void shut();
		const other = side === 'before' ? 'after' : 'before';
		let taken = from.pop();
		// A field written since, by the editor or the host, is no longer the step's to put back.
		while (taken && !same(binding.held(taken.field), taken[other])) taken = from.pop();
		if (!taken) {
			told();
			return false;
		}
		try {
			binding.put(taken.field, taken[side]);
		} catch (err) {
			from.push(taken);
			fault(`writing ${taken.field} was refused`, err, taken.field);
			return false;
		}
		taken.live = undefined;
		to.push(taken);
		told();
		wrote(taken.field, true);
		const land = (): void => {
			const el = [...els.values()].find((e) => e.dataset.field === taken.field);
			if (!el || destroyed) return;
			quiet = el;
			el.focus({ preventScroll: true });
			quiet = undefined;
			el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
		};
		if (opts.settle) void opts.settle().then(land, land);
		else land();
		return true;
	}

	const undo = (): boolean => step(done, undone, 'before');
	const redo = (): boolean => step(undone, done, 'after');

	// ── Compile ──────────────────────────────────────────────────────────────

	function compile(): void {
		pending = false;
		try {
			preview.refresh(session.update(doc));
		} catch (err) {
			fault('compiling the document failed', err);
		}
		sync();
	}

	function wrote(field: DocPath, now: boolean): void {
		opts.onWrite?.(field);
		if (opts.settle) {
			if (now) void opts.settle();
			return;
		}
		// Typing compiles when its box closes, not as it rests: each compile repaints the page
		// whole, which on a phone holds the reader's typing and scrolling for most of a second.
		if (now) compile();
		else pending = true;
	}

	// ── Laying ───────────────────────────────────────────────────────────────

	function read(): Stop[] {
		binding.read();
		widgets = session.widgets();
		return stopsOf(widgets, binding.at);
	}

	function clear(): void {
		lift();
		noteFor(undefined);
		about.clear();
		wrongs.clear();
		for (const el of els.values()) el.remove();
		els.clear();
	}

	function lay(next: readonly HTMLElement[]): void {
		if (destroyed) return;
		shut();
		clear();
		layers = next;
		stops = [];
		shape = '';
		if (readOnly) return;
		try {
			stops = read();
		} catch (err) {
			fault('reading the form failed', err);
		}
		shape = shapeOf(stops);
		for (const stop of stops) {
			const groups = new Map<number, HTMLElement>();
			stop.boxes.forEach((box, nth) => {
				const layer = layers[box.widget.page];
				if (!layer) return;
				const el = rest(stop, box, nth === 0);
				(box.widget.kind === 'radio' ? group(stop, box, layer, groups) : layer).appendChild(el);
				els.set(box.index, el);
			});
			for (const box of stop.boxes) state(stop, box);
		}
	}

	/** The element a field's radio buttons on one page are grouped under, for a screen reader. */
	function group(
		stop: Stop,
		box: Box,
		layer: HTMLElement,
		groups: Map<number, HTMLElement>
	): HTMLElement {
		let el = groups.get(box.widget.page);
		if (!el) {
			el = document.createElement('div');
			el.className = 'qm-fill-group';
			el.setAttribute('role', 'radiogroup');
			const cell = stop.field === undefined ? undefined : binding.at(stop.field);
			if (cell) el.setAttribute('aria-label', fieldTitle(cell.name, cell.schema));
			groups.set(box.widget.page, layer.appendChild(el));
		}
		return el;
	}

	function sync(): void {
		if (destroyed || readOnly) return;
		let next: Stop[];
		try {
			next = read();
		} catch (err) {
			return fault('reading the form failed', err);
		}
		if (shapeOf(next) !== shape) return lay(layers);
		stops = next;
		for (const stop of stops) for (const box of stop.boxes) state(stop, box);
	}

	function place(el: HTMLElement, widget: Widget): void {
		const size = session.pageSize(widget.page);
		applyPercentRect(el, rectToPercent(widget.rect, size));
		el.style.setProperty('--_qm-fill-pt', `calc(100cqw / ${size.widthPt})`);
	}

	const pt = (n: number): string => `calc(var(--_qm-fill-pt) * ${n})`;

	function labelOf(stop: Stop, widget: Widget, cell: Bound | undefined): string {
		if (widget.kind === 'radio') return humanize(widget.option);
		return cell ? fieldTitle(cell.name, cell.schema) : (widget.tooltip ?? '');
	}

	/** The element a box rests as: what it is to a pointer, the keyboard and a screen reader. */
	function rest(stop: Stop, box: Box, lead: boolean): HTMLElement {
		const { widget } = box;
		const cell = stop.field === undefined ? undefined : binding.at(stop.field);
		const label = labelOf(stop, widget, cell);
		let el: HTMLElement;
		if (stop.door === 'toggle') {
			const button = (el = document.createElement('button'));
			button.type = 'button';
			button.setAttribute('role', widget.kind === 'radio' ? 'radio' : 'checkbox');
			button.addEventListener('click', () => toggle(box));
			if (widget.kind === 'radio')
				button.addEventListener('keydown', (e) => {
					const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
					if (!step) return;
					e.preventDefault();
					const at = stop.boxes.findIndex((b) => b.index === box.index);
					const next = stop.boxes[(at + step + stop.boxes.length) % stop.boxes.length];
					els.get(next.index)?.focus();
					if (!checked(next)) toggle(next);
				});
		} else if (stop.door === 'pop-out') {
			const button = (el = document.createElement('button'));
			button.type = 'button';
			button.disabled = !opts.onPick;
			button.addEventListener('click', () => {
				if (stop.field !== undefined) opts.onPick?.({ field: stop.field });
			});
		} else if (stop.door === 'in-place') {
			el = document.createElement('div');
			el.setAttribute('role', widget.kind === 'choice' ? 'combobox' : 'textbox');
			if (widget.kind === 'choice') el.setAttribute('aria-expanded', 'false');
			el.addEventListener('pointerdown', (e) => (pressed = { x: e.clientX, y: e.clientY }));
			el.addEventListener('focus', () => {
				if (quiet === el) {
					quiet = undefined;
					if (wrongs.has(el)) noteFor(el);
				} else {
					if (pressed) ownClick(el);
					unfold(stop.key, box.index);
				}
				pressed = undefined;
			});
			// A box resting with the focus takes none from a press, so the press opens it.
			el.addEventListener('click', () => {
				if (document.activeElement === el) unfold(stop.key, box.index);
				pressed = undefined;
			});
			el.addEventListener('keydown', (e) => {
				if (e.target === el && e.key === 'Enter') {
					e.preventDefault();
					unfold(stop.key, box.index);
				}
			});
		} else {
			el = document.createElement('div');
			el.setAttribute('role', 'note');
			el.title =
				stop.closed === 'vacant' && widget.vacant
					? t.vacant(kindTitle(schemaOf(quill)[widget.vacant.card], widget.vacant.card))
					: stop.closed === 'signature'
						? t.signature
						: t.signer;
		}
		el.addEventListener('keydown', (e) => {
			if (e.target !== el || !(e.ctrlKey || e.metaKey) || e.altKey) return;
			const key = e.key.toLowerCase();
			if (key !== 'z' && key !== 'y') return;
			e.preventDefault();
			if (key === 'y' || e.shiftKey) redo();
			else undo();
		});
		el.className = `qm-fill-stop qm-fill-${stop.door}`;
		el.dataset.kind = widget.kind;
		if (stop.field !== undefined) el.dataset.field = stop.field;
		const named = [label, el.title].filter(Boolean).join('. ');
		if (named) el.setAttribute('aria-label', named);
		el.tabIndex = lead && stop.door !== 'closed' ? 0 : -1;
		el.style.pointerEvents = 'auto';
		place(el, widget);
		const name = cell ? fieldTitle(cell.name, cell.schema) : label;
		const description = cell?.schema.description ?? widget.tooltip ?? '';
		describe(el, box, lead, {
			name,
			format: stop.typed === 'date' ? t.dateFormat : '',
			description: el.title || (adds(description, name) ? description : '')
		});
		return el;
	}

	function checked(box: Box): boolean {
		const widget = widgets[box.index];
		return (widget?.kind === 'checkbox' || widget?.kind === 'radio') && widget.checked;
	}

	/** What the page does to `text` set in the box at `index`. */
	function misfit(
		index: number,
		text: string,
		drawn: TextFit | undefined
	): Pick<Record<Wrong, boolean>, 'overflows' | 'unencodable'> {
		const widget = widgets[index];
		const max = widget?.kind === 'text' ? widget.maxLen : undefined;
		return {
			overflows: !!drawn?.overflows || (max !== undefined && text.length > max),
			unencodable: !!drawn && count(drawn.lines.join(''), '?') > count(text, '?')
		};
	}

	/** Mark a box, open or resting, with what is wrong with its text, and say the first of it. */
	function mark(el: HTMLElement, stop: Stop, is: Record<Wrong, boolean>): void {
		for (const key of WRONGS) el.toggleAttribute(`data-${key}`, is[key]);
		const first = WRONGS.find((key) => is[key]);
		const says = first && (first === 'refused' && stop.typed === 'date' ? t.date : t[first]);
		if (is.refused) el.setAttribute('aria-invalid', 'true');
		else el.removeAttribute('aria-invalid');
		if (wrongs.get(el) === says) return;
		if (says) wrongs.set(el, says);
		else wrongs.delete(el);
		if (note?.for === el) noteFor(says || open?.el === el ? el : undefined, true);
	}

	/** What a compile can change of a resting box. */
	function state(stop: Stop, box: Box): void {
		const el = els.get(box.index);
		const widget = widgets[box.index];
		if (!el || !widget) return;
		if (stop.door === 'toggle' && (widget.kind === 'checkbox' || widget.kind === 'radio'))
			el.setAttribute('aria-checked', String(widget.checked));
		if (widget.kind === 'radio') {
			// One tab stop for the group: the button that is set, or the first where none is.
			const set = stop.boxes.find(checked) ?? stop.boxes[0];
			el.tabIndex = set.index === box.index ? 0 : -1;
		}
		const asks = stop.door === 'in-place' || stop.door === 'pop-out' || widget.kind === 'radio';
		const cell = stop.field === undefined ? undefined : binding.at(stop.field);
		const inert = el instanceof HTMLButtonElement && el.disabled;
		el.toggleAttribute('data-unanswered', asks && !inert && !cell?.answered);
		if (stop.door !== 'in-place' || open?.el === el) return;
		const text = textOf(stop.typed ?? 'text', cell?.value);
		mark(el, stop, {
			refused: refusalOf(stop.field) !== undefined,
			...misfit(box.index, text, text ? measure(box.index, text) : undefined)
		});
	}

	// ── Note ─────────────────────────────────────────────────────────────────

	/** What each box's note says, by the element it rests as. */
	const about = new Map<HTMLElement, About>();
	/** What is wrong with a box's text, in the words its note says it in. */
	const wrongs = new Map<HTMLElement, string>();
	let note:
		| {
				el: HTMLElement;
				body: HTMLElement;
				more: HTMLButtonElement;
				for?: HTMLElement;
				watch?: ResizeObserver;
		  }
		| undefined;
	let frame = 0;

	/**
	 * A box's description: parked beside it, so a reader hears it on focus, and shown in a note
	 * while the box is open or, for a box that does not open, while it has the focus or was last
	 * pressed.
	 */
	function describe(el: HTMLElement, box: Box, lead: boolean, said: About): void {
		about.set(el, said);
		el.addEventListener('keydown', (e) => {
			if (e.key === '/' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.isComposing) {
				if (note?.for === el) widen(!note.el.hasAttribute('data-wide'));
				else noteFor(el);
				if (note?.for === el) e.preventDefault();
			} else if (e.key === 'Escape' && note?.for === el && open?.el !== el) {
				e.stopPropagation();
				noteFor(undefined);
			}
		});
		if (!el.classList.contains('qm-fill-in-place')) {
			el.addEventListener('focus', () => noteFor(el));
			el.addEventListener('click', () => noteFor(el));
		}
		el.addEventListener('blur', () => {
			if (note?.for === el && open?.el !== el) noteFor(undefined);
		});
		const words = [said.format, guidanceText(said.description)].filter(Boolean).join('. ');
		if (!lead || !words || el.classList.contains('qm-fill-closed')) return;
		const parked = document.createElement('span');
		parked.id = `${id}-about-${box.index}`;
		parked.hidden = true;
		parked.textContent = words;
		el.setAttribute('aria-describedby', parked.id);
		el.append(parked);
	}

	/** Open the note to all of its description, or cut it short again. */
	function widen(wide: boolean): void {
		if (!note) return;
		note.el.toggleAttribute('data-wide', wide);
		note.more.textContent = wide ? t.lessNote : t.moreNote;
		position();
		if (open && open.el === note.for) reveal();
	}

	/**
	 * What the note says of the box resting as `el`: what is wrong with its text, or else what it
	 * asks for. Under a finger a box with neither is still named, since the zoom that opens it can
	 * carry its caption off the pane.
	 */
	function noteOf(el: HTMLElement): Node[] {
		const { name, format, description } = about.get(el)!;
		const run = (as: 'strong' | 'span', part: string, text: string): HTMLElement => {
			const said = document.createElement(as);
			said.className = `qm-fill-note-${part}`;
			said.textContent = text;
			return said;
		};
		const wrong = wrongs.get(el);
		const says: Node[] = [];
		if (wrong) says.push(run('span', 'wrong', wrong));
		else {
			if (format) says.push(run('span', 'format', format));
			if (description) says.push(renderGuidance(description));
		}
		if (name && (says.length || coarse())) says.unshift(run('strong', 'name', name));
		return says;
	}

	/**
	 * Show the note for the box resting as `el`, or none; `again` where what it says has changed.
	 * It lies in the top layer, out of the pane's scroll and the page's zoom, and the reader's
	 * press on it takes neither the focus nor the caret from the box.
	 */
	function noteFor(el: HTMLElement | undefined, again = false): void {
		if (!again && note && note.for === el && (!el || note.el.isConnected)) return;
		const says = el ? noteOf(el) : [];
		note?.watch?.disconnect();
		if (!el || !says.length) {
			if (note) {
				note.for = undefined;
				note.el.remove();
			}
			preview.keepClear(undefined);
			return;
		}
		if (!note) {
			const strip = document.createElement('div');
			strip.className = 'qm-fill-note';
			strip.setAttribute('aria-hidden', 'true');
			strip.addEventListener('pointerdown', (e) => e.preventDefault());
			strip.addEventListener('mousedown', (e) => e.preventDefault());
			const body = document.createElement('div');
			body.className = 'qm-fill-note-body';
			const more = document.createElement('button');
			more.type = 'button';
			more.tabIndex = -1;
			more.className = 'qm-fill-note-more';
			more.addEventListener('click', () => widen(!strip.hasAttribute('data-wide')));
			strip.append(body, more);
			note = { el: strip, body, more };
		}
		note.for = el;
		note.body.replaceChildren(...says.flatMap((part) => [part, ' ']));
		note.body.scrollTop = 0;
		note.el.removeAttribute('data-wide');
		note.more.textContent = t.moreNote;
		const pane = el.closest<HTMLElement>('[data-qm-root]');
		if (!note.el.isConnected) {
			(pane ?? document.body).appendChild(note.el);
			if (note.el.popover !== undefined) {
				note.el.popover = 'manual';
				note.el.showPopover();
			}
		}
		// The pane's size moves the note.
		if (typeof ResizeObserver !== 'undefined') {
			note.watch = new ResizeObserver(later);
			note.watch.observe(pane ?? el);
		}
		position();
	}

	function later(): void {
		if (!frame && note?.for) frame = requestAnimationFrame(position);
	}

	/** Where the open box's caret stands on the screen, where the browser says. */
	function caretAt(): DOMRect | undefined {
		const selection = getSelection();
		if (!open || !selection?.rangeCount || !open.control.contains(selection.anchorNode)) return;
		const at = selection.getRangeAt(0).getBoundingClientRect();
		return at.height ? at : undefined;
	}

	/**
	 * Lay the note along the foot of what the reader sees of the pane, whatever the zoom and the
	 * scroll: over an on-screen keyboard, and under the preview's zoom pill, which rises to stand
	 * over it. Cut short, it offers the rest where there is any.
	 */
	function position(): void {
		frame = 0;
		const target = note?.for;
		if (!note || !target?.isConnected) return;
		const pane = target.closest<HTMLElement>('[data-qm-root]') ?? document.documentElement;
		const p = pane.getBoundingClientRect();
		const vv = window.visualViewport;
		const v = {
			left: Math.max(p.left + pane.clientLeft, vv?.offsetLeft ?? 0),
			top: Math.max(p.top + pane.clientTop, vv?.offsetTop ?? 0),
			right: Math.min(
				p.left + pane.clientLeft + pane.clientWidth,
				vv ? vv.offsetLeft + vv.width : innerWidth
			),
			bottom: Math.min(
				p.top + pane.clientTop + pane.clientHeight,
				vv ? vv.offsetTop + vv.height : innerHeight
			)
		};
		const gone = v.right <= v.left || v.bottom <= v.top;
		note.el.toggleAttribute('data-away', gone);
		if (gone) return preview.keepClear(undefined);
		const { style } = note.el;
		style.setProperty('--_qm-fill-note-tall', `${Math.max(0, (v.bottom - v.top) * NOTE_REACH)}px`);
		style.left = `${v.left}px`;
		style.width = `${v.right - v.left}px`;
		const wide = note.el.hasAttribute('data-wide');
		note.more.hidden = !wide && note.body.scrollHeight <= note.body.clientHeight + 1;
		const top = v.bottom - note.el.offsetHeight;
		style.top = `${top}px`;
		preview.keepClear({ top, bottom: v.bottom });
	}

	/** Where the pane's foot stands for the open box: over its note, where that is shown. */
	function footOf(el: HTMLElement, seen: VisualViewport): number {
		const foot = seen.offsetTop + seen.height;
		if (note?.for !== el || !note.el.isConnected || note.el.hasAttribute('data-away')) return foot;
		return Math.min(foot, note.el.getBoundingClientRect().top);
	}

	/** A press anywhere but the note and its box puts away the note of a box that does not open. */
	function elsewhere(e: PointerEvent): void {
		const target = note?.for;
		if (!target || target === open?.el || !(e.target instanceof Node)) return;
		if (!note!.el.contains(e.target) && !target.contains(e.target)) noteFor(undefined);
	}

	// ── Toggle ───────────────────────────────────────────────────────────────

	function toggle(box: Box): void {
		const widget = widgets[box.index];
		const field = widget?.field;
		if (field === undefined) return;
		let value: unknown;
		if (widget.kind === 'checkbox') value = !widget.checked;
		else if (widget.kind === 'radio') value = widget.checked ? undefined : widget.option;
		else return;
		try {
			commit(field, value);
		} catch (err) {
			return fault(`writing ${field} was refused`, err, field);
		}
		wrote(field, true);
	}

	// ── In place ─────────────────────────────────────────────────────────────

	/** The tone of the page inside `widget`'s box, for the cover to stand in. */
	function paper({ page, rect: [x0, , , y1] }: Widget): string {
		return preview.paperAt(page, x0 + 1, y1 - 1) ?? 'white';
	}

	const textIn = (control: HTMLElement): string =>
		control instanceof HTMLSelectElement
			? control.value
			: (control.textContent ?? '').replace(/\n$/, '');

	/** A block's last line shows only with something after its break. */
	const shown = (text: string): string => (text.endsWith('\n') ? `${text}\n` : text);

	/** How the engine sets `text` in the box at `index`: unset where it cannot say, so a box still
	 *  writes what is typed in it, and closes, over a session that is lost. */
	function measure(index: number, text: string): TextFit | undefined {
		try {
			return session.fit(index, text);
		} catch (err) {
			fault('measuring the text failed', err);
			return undefined;
		}
	}

	/** Set `control` as the page would draw `text`: the face, the size, the origin, the lines. */
	function fit(at: Open, text: string): TextFit | undefined {
		const widget = widgets[at.box.index];
		if (!widget || (widget.kind !== 'text' && widget.kind !== 'choice')) return undefined;
		const drawn = measure(at.box.index, text);
		if (!drawn) return undefined;
		const { control, el } = at;
		const height = widget.rect[3] - widget.rect[1];
		const above = (drawn.leading - drawn.size) / 2 + ASCENT * drawn.size;
		const edge = pt(drawn.x - COVER_INSET_PT);
		Object.assign(control.style, {
			fontFamily: `'${familyOf(widget.face)}', sans-serif`,
			fontSize: pt(drawn.size),
			lineHeight: pt(drawn.leading),
			paddingLeft: edge,
			paddingRight: edge
		});
		const drop = (px: number): void => {
			const y = `calc(${pt(height - drawn.baseline - above - COVER_INSET_PT)} + ${px}px)`;
			control.style.paddingTop = `max(0px, ${y})`;
			control.style.marginTop = `min(0px, ${y})`;
		};
		drop(0);
		// A browser's line layout rounds the half-leading and the ascent to whole pixels, so the
		// baseline it sets lands up to a pixel off the engine's. A zero-height mark on a first
		// line set the same way reads where it sits.
		const probe = document.createElement('div');
		probe.className = control.className;
		probe.style.cssText = control.style.cssText;
		probe.style.visibility = 'hidden';
		const mark = document.createElement('span');
		Object.assign(mark.style, { display: 'inline-block', width: '1px', height: '0' });
		probe.append('x', mark);
		el.appendChild(probe);
		const box = el.getBoundingClientRect();
		const k = box.height / height;
		if (k > 0) drop((height - drawn.baseline) * k - (mark.getBoundingClientRect().top - box.top));
		probe.remove();
		return drawn;
	}

	function flag(at: Open, text: string, drawn: TextFit | undefined, refused: boolean): void {
		mark(at.el, at.stop, { refused, ...misfit(at.box.index, text, drawn) });
		const said = wrongs.get(at.el) ?? '';
		const status = at.el.querySelector('.qm-fill-status');
		if (status && status.textContent !== said) status.textContent = said;
		if (refused) at.control.setAttribute('aria-invalid', 'true');
		else at.control.removeAttribute('aria-invalid');
	}

	function typed(at: Open): void {
		const { stop } = at;
		const field = stop.field;
		if (field === undefined) return;
		const text = textIn(at.control);
		const drawn = fit(at, text);
		if (text === at.text) return flag(at, text, drawn, false);
		const written = stop.typed
			? valueOf(stop.typed, text)
			: text
				? { value: text }
				: { clear: true };
		// Text the field does not take is the reader's to finish, not a failure: the box says so, and
		// the field holds none of the text's beginning.
		const refuse = (): void => {
			retract(at);
			flag(at, text, drawn, true);
		};
		if ('refused' in written) return refuse();
		try {
			commit(field, 'clear' in written ? undefined : written.value, at);
		} catch {
			return refuse();
		}
		at.text = text;
		flag(at, text, drawn, false);
		wrote(field, at.control instanceof HTMLSelectElement);
	}

	function editable(widget: Widget & { kind: 'text' }, text: string): HTMLElement {
		// An editable block, not a `textarea`: a browser lays a textarea's first line out apart
		// from a block's, so a probe beside it could not say where its baseline sits.
		const control = document.createElement('div');
		control.contentEditable = 'plaintext-only';
		if (control.contentEditable !== 'plaintext-only') {
			control.contentEditable = 'true';
			control.addEventListener('paste', (e) => {
				e.preventDefault();
				document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '');
			});
		}
		const multiline = widget.multiline || text.includes('\n');
		control.textContent = shown(text);
		control.spellcheck = false;
		control.setAttribute('role', 'textbox');
		control.setAttribute('aria-multiline', String(multiline));
		control.dataset.multiline = String(multiline);
		control.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' && !multiline && !e.isComposing) {
				e.preventDefault();
				fold();
			}
		});
		control.addEventListener('beforeinput', (e) => {
			if (!multiline && (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak'))
				e.preventDefault();
		});
		return control;
	}

	function picker(widget: Widget & { kind: 'choice' }, value: string): HTMLElement {
		const control = document.createElement('select');
		for (const option of widget.options)
			control.add(new Option(option, option, false, option === value));
		return control;
	}

	function caret(control: HTMLElement): void {
		if (control instanceof HTMLSelectElement) return;
		const selection = getSelection();
		if (!selection) return;
		let range: Range | undefined;
		if (pressed) {
			const at = document.caretPositionFromPoint?.(pressed.x, pressed.y);
			if (at && control.contains(at.offsetNode)) {
				range = document.createRange();
				range.setStart(at.offsetNode, at.offset);
				range.collapse(true);
			}
		}
		if (!range) {
			range = document.createRange();
			range.selectNodeContents(control);
			if (pressed) range.collapse(false);
		}
		selection.removeAllRanges();
		selection.addRange(range);
	}

	/**
	 * Hold the click that ends the press opening `el` to `el`: the zoom has moved the page under
	 * the finger, and the click lands on whatever stands there now.
	 */
	function ownClick(el: HTMLElement): void {
		const end = (e: Event): void => {
			document.removeEventListener('pointerdown', end, true);
			document.removeEventListener('click', end, true);
			if (e.type !== 'click' || !(e as MouseEvent).detail) return;
			if (e.target instanceof Node && el.contains(e.target)) return;
			e.preventDefault();
			e.stopPropagation();
		};
		document.addEventListener('pointerdown', end, true);
		document.addEventListener('click', end, true);
	}

	/** Open the box at `index` of the stop `key`: its control over a cover, on the page. */
	function unfold(key: string, index: number): void {
		if (open?.box.index === index) return;
		shut();
		const stop = stops.find((s) => s.key === key);
		const box = stop?.boxes.find((b) => b.index === index);
		const widget = widgets[index];
		const el = els.get(index);
		if (!stop || !box || !el || stop.field === undefined) return;
		lifts.get(el)?.();
		const value = binding.at(stop.field)?.value;
		const refused = refusalOf(stop.field);
		let control: HTMLElement;
		let text: string;
		if (widget.kind === 'choice') {
			text = typeof value === 'string' && widget.options.includes(value) ? value : '';
			control = picker(widget, text);
		} else if (widget.kind === 'text' && stop.typed) {
			text = textOf(stop.typed, value);
			control = editable(widget, refused ?? text);
		} else return;
		control.className = 'qm-fill-control';
		control.style.inset = pt(COVER_INSET_PT);
		control.style.background = paper(widget);
		for (const name of ['aria-label', 'aria-describedby']) {
			const said = el.getAttribute(name);
			if (said) control.setAttribute(name, said);
		}
		const status = document.createElement('span');
		status.className = 'qm-fill-status';
		status.setAttribute('role', 'status');
		const at: Open = { stop, box, el, control, text, opened: text };
		control.addEventListener(control instanceof HTMLSelectElement ? 'change' : 'input', () => {
			typed(at);
			if (open !== at || note?.for === el) return;
			noteFor(el);
			if (note?.for === el && !at.steered) reveal();
		});
		control.addEventListener('keydown', (e) => {
			if (e.key === 'Escape' && !e.defaultPrevented) {
				e.preventDefault();
				if (el.hasAttribute('data-refused')) control.textContent = shown(at.text);
				fold();
			} else if (e.key === 'Tab' && zoomed && !beyond(el, e.shiftKey)) {
				// The focus is leaving Fill, and the zoom it set shows a control of the preview's
				// that the unzoom takes away: put the zoom back first, so the focus cannot land on it.
				void shut();
				unzoom();
			}
		});
		control.addEventListener('blur', () => {
			if (open === at) void close();
		});
		el.setAttribute('data-open', '');
		el.tabIndex = -1;
		el.prepend(control, status);
		open = at;
		const drawn = fit(at, textIn(control));
		if (refused === undefined) flag(at, text, drawn, false);
		else typed(at);
		zoom(at, drawn);
		if (typeof ResizeObserver !== 'undefined') {
			// The page's scale moved under the open box: the pixels the baseline rounds to did too.
			at.watch = new ResizeObserver(() => fit(at, textIn(control)));
			at.watch.observe(el);
		}
		control.focus({ preventScroll: true });
		caret(control);
		noteFor(el);
		reveal(true);
	}

	/** The nearest ancestor of `el` that scrolls it up and down. */
	function scroller(el: HTMLElement): HTMLElement | null {
		let pane = el.parentElement;
		while (
			pane &&
			!(
				pane.scrollHeight > pane.clientHeight &&
				/auto|scroll/.test(getComputedStyle(pane).overflowY)
			)
		)
			pane = pane.parentElement;
		return pane;
	}

	/**
	 * Bring the open box into the pane, and over an on-screen keyboard where one stands. Under a
	 * finger a box that has just opened goes up the pane, out of the way of the keyboard about to
	 * rise over it, as a native reader puts a field it zooms to.
	 */
	function reveal(opening = false): void {
		const el = open?.el;
		if (!el) return;
		// From its start, where the text goes, with room for the caption the form prints by it.
		el.style.scrollMargin = `${CAPTION_ROOM_PX}px`;
		const pane = scroller(el);
		let block: ScrollLogicalPosition = 'nearest';
		if (opening && pane && coarse()) {
			const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top;
			if (top < CAPTION_ROOM_PX || top > pane.clientHeight * TOUCH_REACH) block = 'start';
		}
		el.scrollIntoView?.({ block, inline: 'start' });
		const seen = window.visualViewport;
		if (!seen) return;
		const box = el.getBoundingClientRect();
		const caret = caretAt();
		// A box taller than what the keyboard leaves keeps its caret in view, or else its start.
		const foot = footOf(el, seen);
		const under = caret
			? caret.bottom + KEYBOARD_ROOM_PX - foot
			: Math.min(
					box.bottom + KEYBOARD_ROOM_PX - foot,
					box.top -
						CAPTION_ROOM_PX -
						Math.max(seen.offsetTop, pane?.getBoundingClientRect().top ?? 0)
				);
		if (under <= 0) return;
		const from = pane?.scrollTop ?? 0;
		pane?.scrollBy(0, under);
		const left = under - ((pane?.scrollTop ?? 0) - from);
		if (left > 0) window.scrollBy(0, left);
	}

	/** Whether a stop the keyboard reaches stands after `el`, or before it. */
	function beyond(el: HTMLElement, back: boolean): boolean {
		const all = layers.flatMap((layer) => [
			...layer.querySelectorAll<HTMLElement>('.qm-fill-stop')
		]);
		const at = all.indexOf(el);
		return (back ? all.slice(0, at) : all.slice(at + 1)).some(
			(stop) => stop.tabIndex === 0 && !(stop as HTMLButtonElement).disabled
		);
	}

	/** Close the open box and leave the focus resting on it. */
	function fold(): void {
		const at = open;
		if (!at) return;
		quiet = at.el;
		void close();
		at.el.focus({ preventScroll: true });
		quiet = undefined;
	}

	function lift(): void {
		for (const run of [...lifts.values()]) run();
	}

	/** Close the open box now, the cover standing until the page under it is current. */
	function shut(): Promise<void> {
		const at = open;
		if (!at) return Promise.resolve();
		open = undefined;
		if (!(at.control instanceof HTMLSelectElement)) typed(at);
		if (at.stop.field !== undefined) {
			if (at.stop.typed && at.el.hasAttribute('data-refused'))
				refusals.set(at.stop.field, {
					text: textIn(at.control),
					held: binding.held(at.stop.field)
				});
			else refusals.delete(at.stop.field);
		}
		at.watch?.disconnect();
		if (note?.for === at.el) noteFor(undefined);
		at.el.removeAttribute('data-open');
		at.el.tabIndex = at.stop.boxes[0]?.index === at.box.index ? 0 : -1;
		at.control.setAttribute('inert', '');
		const run = (): void => {
			lifts.delete(at.el);
			at.control.remove();
			at.el.querySelector('.qm-fill-status')?.remove();
		};
		lifts.set(at.el, run);
		setTimeout(unzoom);
		if (!opts.settle) {
			if (pending) compile();
			run();
			return Promise.resolve();
		}
		return opts.settle().then(run, run);
	}

	/** Let go of the open box with nothing read, written or compiled: what it stood over is gone. */
	function drop(): void {
		const at = open;
		if (!at) return;
		open = undefined;
		at.watch?.disconnect();
		at.control.remove();
		setTimeout(unzoom);
	}

	function close(): Promise<void> {
		return shut();
	}

	// ── Focus zoom ───────────────────────────────────────────────────────────

	/**
	 * Draw the page large enough to read what is typed in `at`, at the smaller of the size its
	 * text takes now and the size it takes empty, until the focus leaves Fill. Under a finger the
	 * zoom is the reader's from here on, as a native reader leaves the zoom it sets for a field:
	 * zooming back at each close moves the whole page twice for every box. The size is the
	 * browser's own test, so under a finger it is cleared by a margin, never met.
	 */
	function zoom(at: Open, now: TextFit | undefined): void {
		const widget = widgets[at.box.index];
		const layer = layers[widget.page];
		const sizes = [measure(at.box.index, '')?.size, now?.size].filter((n) => !!n);
		if (!layer || !sizes.length) return;
		const size = Math.min(...(sizes as number[]));
		const drawn = (size * layer.clientWidth) / session.pageSize(widget.page).widthPt;
		const touch = coarse();
		const least = touch ? READABLE_TOUCH_PX : READABLE_PX;
		if (drawn >= (touch ? least : least - 0.5)) return;
		const to = Math.min(MAX_ZOOM, (touch ? least + 0.5 : least) / (size * ACTUAL));
		if (!touch) {
			zoomed ??= { from: preview.zoom(), to };
			zoomed.to = to;
		}
		preview.setZoom(to);
	}

	function unzoom(): void {
		if (!zoomed || open || destroyed) return;
		// A zoom the reader set since is theirs to keep.
		if (preview.zoom() === zoomed.to) preview.setZoom(zoomed.from);
		zoomed = undefined;
	}

	// The visual viewport shrinking is an on-screen keyboard rising, which can cover the box; one
	// growing, or one the reader has scrolled since the box opened, is left alone, since a reveal
	// then pulls the page back from under the reader's finger.
	let tall = window.visualViewport?.height ?? 0;
	function viewed(): void {
		const height = window.visualViewport?.height ?? 0;
		const rose = height < tall - 1;
		tall = height;
		if (rose && open && !open.steered) reveal();
	}
	function steer(): void {
		if (open) open.steered = true;
	}
	window.visualViewport?.addEventListener('resize', viewed);
	for (const type of ['touchstart', 'wheel'])
		document.addEventListener(type, steer, { capture: true, passive: true });
	// The note follows its box through every scroll, zoom and keyboard, and a tall box's caret.
	const follows: [EventTarget | undefined, string][] = [
		[document, 'scroll'],
		[document, 'selectionchange'],
		[window, 'resize'],
		[window.visualViewport ?? undefined, 'resize'],
		[window.visualViewport ?? undefined, 'scroll']
	];
	for (const [on, type] of follows)
		on?.addEventListener(type, later, { capture: true, passive: true });
	document.addEventListener('pointerdown', elsewhere, { capture: true, passive: true });

	void loadFaces(document, { ...FILL_FACES, ...opts.faces }).then(() => {
		if (open) fit(open, textIn(open.control));
	});

	return {
		lay,
		sync,
		setSession(next, over) {
			const moved = over && (over.quill !== quill || over.doc !== doc);
			if (next === session && !moved) return;
			const swapped = next !== session;
			drop();
			session = next;
			if (moved) {
				if (over.doc !== doc) {
					pending = false;
					done.length = undone.length = 0;
					refusals.clear();
				}
				({ quill, doc } = over);
				binding = createBinding(quill, doc);
				told();
			}
			if (swapped) clear();
			else lay(layers);
		},
		setReadOnly(on) {
			if (on === readOnly) return;
			void shut();
			readOnly = on;
			told();
			lay(layers);
		},
		close,
		undo,
		redo,
		destroy() {
			window.visualViewport?.removeEventListener('resize', viewed);
			for (const type of ['touchstart', 'wheel'])
				document.removeEventListener(type, steer, { capture: true });
			for (const [on, type] of follows) on?.removeEventListener(type, later, { capture: true });
			document.removeEventListener('pointerdown', elsewhere, { capture: true });
			cancelAnimationFrame(frame);
			preview.keepClear(undefined);
			void shut();
			destroyed = true;
			clear();
		}
	};
}
