// Form view: the page as the editor. Each stop is a real control in the preview's lent layer,
// typed in place in the form's own face at the size and baseline the engine reports, so the raster
// that replaces it on commit draws the same text in the same place.
import type { ChangeSet, Document, FormWidget, LiveSession, Quill, TextFit } from '@quillmark/wasm';
import { mount as mountComponent, unmount, type Component } from 'svelte';
import FieldHintComponent from '../visual/FieldHint.svelte';
import { guidanceText, raiseGuidance } from '../visual/guidance.js';
import { mainFieldName, stopsOf, type Box, type Stop } from './stops.js';

/** The editor's guidance glyph, mounted by hand into a stop the page owns. */
const FieldHint = FieldHintComponent as unknown as Component<{
	description: string;
	label: string;
	describedBy?: string;
}>;

/** CSS px per PDF pt at 100%, as the preview counts it. */
const ACTUAL = 96 / 72;
/** The furthest the preview zooms. */
const MAX_ZOOM = 2;
/** The smallest on-screen size typed text may take before focus zooms the page. */
const READABLE_PX = 16;
/** The debounce between a keystroke and the compile behind the cover. */
const COMPILE_MS = 120;
/** How far the cover stands inside the box, so the form's own rule around it still shows. */
const COVER_INSET_PT = 0.75;

/** The faces a form's value may be set in, as the baked appearance names them. */
export type FormFamily = FormWidget['font'];

/** The family a face is registered under. */
const familyName = (f: FormFamily): string => `QM Form ${f}`;

/**
 * The share of the em above and below the baseline the faces are registered with. The engine's
 * baseline arithmetic and the browser's line box agree only if both are pinned: a line of
 * `leading` holds the glyphs `(leading − size) / 2` below its top, then `ASCENT × size` to the
 * baseline.
 */
const ASCENT = 0.8;
const DESCENT = 0.2;

export interface PreviewHandle {
	layers(): readonly HTMLElement[];
	refresh(change: ChangeSet): void;
	setZoom(zoom: number | undefined): void;
}

export interface FormViewOptions {
	quill: Quill;
	doc: Document;
	session: LiveSession;
	preview: PreviewHandle;
	/** The URL of each form face, to type in what the raster draws with. */
	faces?: Partial<Record<FormFamily, string>>;
	/** After each commit has compiled and painted. */
	onCommit?(): void;
}

export interface FormView {
	/** Lay the stops into `layers`, the preview's planes, replacing any laid before. */
	mount(layers: readonly HTMLElement[]): void;
	/** Re-read the compile's widgets into every resting stop. */
	sync(): void;
	/** Write any pending keystrokes and close the open stop, painting before it lifts. */
	flush(): void;
	destroy(): void;
}

type Schema = Record<
	string,
	{ type?: string; items?: { type?: string }; title?: string; description?: string }
>;

let facesLoaded: Promise<unknown> | undefined;

/** Register the form faces once per page; resolves when each has loaded. */
export function loadFormFaces(faces: Partial<Record<FormFamily, string>>): Promise<unknown> {
	return (facesLoaded ??= Promise.all(
		Object.entries(faces).map(async ([family, url]) => {
			const face = new FontFace(familyName(family as FormFamily), `url(${url})`, {
				ascentOverride: `${ASCENT * 100}%`,
				descentOverride: `${DESCENT * 100}%`,
				lineGapOverride: '0%'
			});
			document.fonts.add(await face.load());
		})
	));
}

export function createFormView(opts: FormViewOptions): FormView {
	const { quill, doc, preview } = opts;
	let session = opts.session;
	const writer = quill.writer(doc);
	const reader = quill.reader(doc);
	const schema = (quill.schema as unknown as { main: { fields: Schema } }).main.fields;

	let widgets: FormWidget[] = [];
	let stops: Stop[] = [];
	let layers: readonly HTMLElement[] = [];
	const elements = new Map<number, HTMLElement>();
	const hints: Record<string, unknown>[] = [];
	let open: OpenStop | undefined;
	let zoomedFrom: number | undefined;

	interface OpenStop {
		box: Box;
		el: HTMLElement;
		control: HTMLElement;
		pending?: ReturnType<typeof setTimeout>;
		text: string;
	}

	function compile(): void {
		const change = session.update(doc);
		preview.refresh(change);
		widgets = session.widgets();
		opts.onCommit?.();
	}

	/** The text a box's field types as, or `undefined` where no exact inverse exists. */
	function textOf(field: string): string | undefined {
		const name = mainFieldName(field);
		if (!name) return undefined;
		const decl = schema[name];
		const value = reader.get(name);
		switch (decl?.type) {
			case 'text':
			case 'date':
			case 'number':
			case 'integer':
				return value == null ? '' : String(value);
			case 'array':
				return decl.items?.type === 'text' && Array.isArray(value) ? value.join('\n') : undefined;
			case 'richtext': {
				const content = reader.getContent(name) as { text: string; marks?: unknown[] } | undefined;
				if (content?.marks?.length) return undefined;
				return content?.text ?? '';
			}
			default:
				return undefined;
		}
	}

	/** Write typed `text` back as the field's value. */
	function write(field: string, text: string): void {
		const name = mainFieldName(field);
		if (!name) return;
		const decl = schema[name];
		switch (decl?.type) {
			case 'array':
				// Stand-in for the engine's own inverse: one element per line.
				writer.set(name, text === '' ? [] : text.split('\n'));
				return;
			case 'richtext':
				writer.set(name, text.replace(/[\\`*_[\]<>#!|~]/g, '\\$&'));
				return;
			case 'number':
			case 'integer': {
				const n = Number(text);
				writer.set(name, text.trim() === '' || Number.isNaN(n) ? null : n);
				return;
			}
			default:
				writer.set(name, text);
		}
	}

	function place(el: HTMLElement, w: FormWidget): void {
		const { widthPt, heightPt } = session.pageSize(w.page);
		const [x0, y0, x1, y1] = w.rect;
		Object.assign(el.style, {
			position: 'absolute',
			left: `${(x0 / widthPt) * 100}%`,
			top: `${((heightPt - y1) / heightPt) * 100}%`,
			width: `${((x1 - x0) / widthPt) * 100}%`,
			height: `${((y1 - y0) / heightPt) * 100}%`,
			pointerEvents: 'auto'
		});
		el.style.setProperty('--qm-pt', `calc(100cqw / ${widthPt})`);
	}

	const pt = (n: number): string => `calc(var(--qm-pt) * ${n})`;

	function unanswered(field: string | undefined): boolean {
		const name = field && mainFieldName(field);
		return !!name && doc.getStored(name) == null;
	}

	function helpFor(stop: Stop): string {
		const name = stop.field && mainFieldName(stop.field);
		const decl = name ? schema[name] : undefined;
		return decl?.description ?? stop.boxes[0].widget.tooltip ?? '';
	}

	function mount(next: readonly HTMLElement[]): void {
		layers = next;
		for (const hint of hints.splice(0)) void unmount(hint);
		for (const el of elements.values()) el.remove();
		elements.clear();
		widgets = session.widgets();
		stops = stopsOf(widgets);
		for (const stop of stops) {
			for (const box of stop.boxes) {
				const layer = layers[box.widget.page];
				if (!layer) continue;
				const el = resting(stop, box);
				layer.appendChild(el);
				elements.set(box.index, el);
			}
		}
	}

	function resting(stop: Stop, box: Box): HTMLElement {
		const w = box.widget;
		const label = stop.field ?? 'signer';
		let el: HTMLElement;
		if (stop.door === 'toggle') {
			el = document.createElement('button');
			el.className = 'qm-form-box qm-form-toggle';
			el.setAttribute('role', w.kind === 'radio' ? 'radio' : 'checkbox');
			el.setAttribute('aria-checked', String(w.checked));
			el.addEventListener('click', (e) => {
				e.stopPropagation();
				toggle(box);
			});
		} else if (stop.door === 'closed') {
			el = document.createElement('div');
			el.className = 'qm-form-box qm-form-closed';
			el.title = w.kind === 'signature' ? 'Signed in the PDF' : 'Filled by the signer in the PDF';
		} else {
			el = document.createElement('div');
			el.className = 'qm-form-box qm-form-field';
			el.tabIndex = 0;
			el.setAttribute('role', w.kind === 'choice' ? 'combobox' : 'textbox');
			el.addEventListener('focus', () => openStop(stop, box));
			el.addEventListener('click', (e) => e.stopPropagation());
		}
		el.setAttribute('aria-label', label);
		el.dataset.field = label;
		el.dataset.index = String(box.index);
		if (unanswered(stop.field)) el.dataset.unanswered = '';
		place(el, w);
		const help = helpFor(stop);
		if (help && stop.door !== 'closed') hintFor(el, help, label, box.index);
		return el;
	}

	/**
	 * The editor's own guidance glyph at the box's corner: hidden until the box is hovered or
	 * open, and the description only on the glyph's hover, a tap, or `Mod-/` in the box. The
	 * description is parked beside it, so a reader hears it on focus whether it is raised or not.
	 */
	function hintFor(el: HTMLElement, help: string, label: string, index: number): void {
		const id = `qm-form-help-${index}`;
		const parked = document.createElement('span');
		parked.id = id;
		parked.hidden = true;
		parked.textContent = guidanceText(help);
		el.setAttribute('aria-describedby', id);
		const corner = document.createElement('span');
		corner.className = 'qm-form-hint';
		// A press would take focus off the open control and close it.
		corner.addEventListener('pointerdown', (e) => e.preventDefault());
		corner.addEventListener('click', (e) => e.stopPropagation());
		el.append(parked, corner);
		el.addEventListener('keydown', raiseGuidance);
		hints.push(
			mountComponent(FieldHint, {
				target: corner,
				props: { description: help, label, describedBy: id }
			})
		);
	}

	function toggle(box: Box): void {
		const w = widgets[box.index];
		const name = w.field && mainFieldName(w.field);
		if (!name) return;
		if (w.kind === 'checkbox') {
			const decl = schema[name];
			if (decl?.type === 'boolean') writer.set(name, !w.checked);
		} else if (w.kind === 'radio') {
			writer.set(name, w.checked ? null : (w.option ?? null));
		}
		compile();
		sync();
	}

	/** The style that sets typed text where the appearance will: same face, size, origin, lines. */
	function setStyle(control: HTMLElement, w: FormWidget, fit: TextFit): void {
		const h = w.rect[3] - w.rect[1];
		const top = h - fit.baseline - ((fit.leading - fit.size) / 2 + ASCENT * fit.size);
		Object.assign(control.style, {
			fontFamily: `'${familyName(w.font)}'`,
			fontSize: pt(fit.size),
			lineHeight: pt(fit.leading),
			paddingLeft: pt(fit.x - COVER_INSET_PT),
			paddingRight: pt(fit.x - COVER_INSET_PT),
			paddingTop: pt(top - COVER_INSET_PT)
		});
	}

	/**
	 * Correct the first baseline by what the browser's line layout rounds away. Chromium floors the
	 * half-leading and rounds the ascent to whole pixels, so the computed baseline lands up to a pixel
	 * off the engine's; a zero-height probe on the first line reads where it actually sits.
	 */
	function calibrate(control: HTMLElement, w: FormWidget, fit: TextFit): void {
		const box = control.parentElement;
		if (!box) return;
		const probe = document.createElement('div');
		probe.className = control.className;
		probe.style.cssText = control.style.cssText;
		probe.style.visibility = 'hidden';
		const mark = document.createElement('span');
		Object.assign(mark.style, { display: 'inline-block', width: '1px', height: '0' });
		probe.append('x', mark);
		box.appendChild(probe);
		const { widthPt } = session.pageSize(w.page);
		const k = (layers[w.page]?.getBoundingClientRect().width ?? 0) / widthPt;
		const h = w.rect[3] - w.rect[1];
		const drift =
			(h - fit.baseline) * k - (mark.getBoundingClientRect().top - box.getBoundingClientRect().top);
		probe.remove();
		control.style.paddingTop = `calc(${control.style.paddingTop} + ${drift}px)`;
	}

	function coverColor(w: FormWidget): string {
		const canvas = layers[w.page]?.parentElement?.querySelector('canvas');
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) return 'white';
		const { widthPt, heightPt } = session.pageSize(w.page);
		const k = canvas.width / widthPt;
		const [x0, , , y1] = w.rect;
		const px = ctx.getImageData(
			Math.round((x0 + 1) * k),
			Math.round((heightPt - y1 + 1) * k),
			1,
			1
		).data;
		return `rgb(${px[0]} ${px[1]} ${px[2]})`;
	}

	function openStop(stop: Stop, box: Box): void {
		if (open?.box.index === box.index) {
			open.control.focus({ preventScroll: true });
			return;
		}
		close();
		const w = widgets[box.index];
		const el = elements.get(box.index);
		if (!el || !w.field) return;
		const field = w.field;
		let control: HTMLElement;
		let text: string;
		if (w.kind === 'choice') {
			const select = document.createElement('select');
			const current =
				(reader.get(mainFieldName(field) ?? '') as string | undefined) ?? w.fit?.lines[0] ?? '';
			for (const option of w.options ?? [])
				select.add(new Option(option, option, false, option === current));
			select.addEventListener('change', () => {
				const name = mainFieldName(field);
				if (name) writer.set(name, select.value === '' ? null : select.value);
				compile();
				fitTo(select, select.value);
			});
			control = select;
			text = current;
		} else {
			const typed = textOf(field);
			if (typed === undefined) return;
			// An editable block rather than a `textarea`: Chromium lays a textarea's line out apart
			// from a block's, so its baseline cannot be calibrated by a probe beside it.
			const area = document.createElement('div');
			area.contentEditable = 'plaintext-only';
			area.textContent = typed;
			area.spellcheck = false;
			area.setAttribute('role', 'textbox');
			area.setAttribute('aria-multiline', String(w.multiline));
			area.addEventListener('input', () => {
				fitTo(area, textOfControl(area));
				schedule();
			});
			area.addEventListener('keydown', (e) => {
				if (!w.multiline && e.key === 'Enter') e.preventDefault();
				if (e.key === 'Escape') area.blur();
			});
			control = area;
			text = typed;
		}
		control.className = 'qm-form-control';
		control.dataset.multiline = String(w.multiline);
		control.style.inset = pt(COVER_INSET_PT);
		control.style.background = coverColor(w);
		control.setAttribute('aria-label', el.getAttribute('aria-label') ?? '');
		control.addEventListener('blur', () => queueMicrotask(close));
		control.addEventListener('click', (e) => e.stopPropagation());
		el.dataset.open = '';
		el.tabIndex = -1;
		el.appendChild(control);
		open = { box, el, control, text };
		fitTo(control, text);
		zoomTo(box.index, text);
		fitTo(control, text);
		control.focus({ preventScroll: true });
		if (!(control instanceof HTMLSelectElement)) {
			const range = document.createRange();
			range.selectNodeContents(control);
			range.collapse(false);
			getSelection()?.removeAllRanges();
			getSelection()?.addRange(range);
		}
	}

	function textOfControl(control: HTMLElement): string {
		return control instanceof HTMLSelectElement
			? control.value
			: (control.innerText ?? '').replace(/\n$/, '');
	}

	function fitTo(control: HTMLElement, text: string): void {
		if (!open) return;
		const w = widgets[open.box.index];
		const fit = session.fit(open.box.index, text);
		if (fit) {
			setStyle(control, w, fit);
			calibrate(control, w, fit);
		}
		open.el.dataset.overflows = String(!!fit?.overflows);
	}

	function schedule(): void {
		if (!open) return;
		clearTimeout(open.pending);
		open.pending = setTimeout(commit, COMPILE_MS);
	}

	function commit(): void {
		if (!open) return;
		clearTimeout(open.pending);
		open.pending = undefined;
		const w = widgets[open.box.index];
		if (open.control instanceof HTMLSelectElement) return;
		const value = textOfControl(open.control);
		if (w.field && value !== open.text) {
			write(w.field, value);
			open.text = value;
			compile();
		}
	}

	/**
	 * Close the open stop. The commit before it compiles and paints synchronously, so the cover
	 * lifts in the same task the raster holding the committed value lands: no frame shows the
	 * stale ink.
	 */
	function close(): void {
		if (!open) return;
		if (document.activeElement === open.control) return;
		commit();
		const { el, control } = open;
		open = undefined;
		control.remove();
		delete el.dataset.open;
		el.tabIndex = 0;
		sync();
		const inForm = document.activeElement?.closest('.qm-form-box');
		if (!inForm) unzoom();
	}

	function zoomTo(index: number, text: string): void {
		const w = widgets[index];
		const layer = layers[w.page];
		const fit = session.fit(index, text);
		if (!layer || !fit) return;
		const { widthPt } = session.pageSize(w.page);
		const pxPerPt = layer.clientWidth / widthPt;
		if (fit.size * pxPerPt >= READABLE_PX) return;
		zoomedFrom ??= pxPerPt / ACTUAL;
		preview.setZoom(Math.min(MAX_ZOOM, READABLE_PX / (fit.size * ACTUAL)));
		elements.get(index)?.scrollIntoView({ block: 'center', inline: 'center' });
	}

	function unzoom(): void {
		if (zoomedFrom === undefined) return;
		preview.setZoom(zoomedFrom);
		zoomedFrom = undefined;
	}

	function sync(): void {
		widgets = session.widgets();
		for (const [index, el] of elements) {
			const w = widgets[index];
			if (!w) continue;
			if (el.getAttribute('role') === 'checkbox' || el.getAttribute('role') === 'radio')
				el.setAttribute('aria-checked', String(w.checked));
			if (unanswered(w.field)) el.dataset.unanswered = '';
			else delete el.dataset.unanswered;
		}
	}

	return {
		mount,
		sync,
		flush() {
			if (!open) return;
			open.control.blur();
			close();
		},
		destroy() {
			if (open) clearTimeout(open.pending);
			for (const hint of hints.splice(0)) void unmount(hint);
			for (const el of elements.values()) el.remove();
			elements.clear();
			session = undefined as unknown as LiveSession;
		}
	};
}
