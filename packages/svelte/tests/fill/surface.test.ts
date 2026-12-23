// @vitest-environment jsdom
// Fill over a real acroform session: jsdom lays nothing out, so what is asserted is what a box
// is to the keyboard and a screen reader, and what a gesture on it writes.
import { describe, it, expect, vi, afterAll, afterEach, beforeAll } from 'vitest';
import { Engine, type Document, type LiveSession, type Quill, type Widget } from '@quillmark/wasm';
import {
	createFill,
	type FillController,
	type FillOptions,
	type FillPreview
} from '$lib/fill/surface';
import type { EditorError } from '$lib/core';
import { core, literal, loadFixtureTree } from '../helpers/fixtures.js';

let quill: Quill;
let doc: Document;
let session: LiveSession;
let layer: HTMLElement;
let fill: FillController | undefined;
const written: string[] = [];
const picked: string[] = [];

async function open(name: 'sample_form' | 'fill_lab'): Promise<void> {
	quill = core.Quill.fromTree(loadFixtureTree(name));
	doc = quill.seedDocument();
	session = await new Engine().open(quill, doc);
}
function free(): void {
	session.free();
	doc.free();
	quill.free();
}
beforeAll(() => open('sample_form'));
afterAll(free);
afterEach(() => {
	fill?.destroy();
	fill = undefined;
	layer.remove();
	written.length = picked.length = 0;
});

const still: FillPreview = {
	refresh: () => {},
	setZoom: () => {},
	zoom: () => undefined,
	paperAt: () => undefined,
	keepClear: () => {}
};

function mount(opts: Partial<FillOptions> = {}): void {
	layer = document.createElement('div');
	document.body.appendChild(layer);
	fill = createFill(session, {
		quill,
		doc,
		preview: still,
		onWrite: (field) => written.push(field),
		onPick: (at) => picked.push(at.field),
		...opts
	});
	fill.lay([layer]);
}

const stop = (field: string): HTMLElement => {
	const el = layer.querySelector<HTMLElement>(`[data-field="${field}"]`);
	if (!el) throw new Error(`no stop at ${field}`);
	return el;
};
const value = (field: string): unknown => quill.reader(doc).get(field);

function type(control: HTMLElement, text: string): void {
	control.textContent = text;
	control.dispatchEvent(new Event('input'));
}

describe('Fill over a form', () => {
	it('lays a control for every box the session reports, each bound one named', () => {
		mount();
		const stops = [...layer.querySelectorAll('.qm-fill-stop')];
		expect(stops).toHaveLength(session.widgets().length);
		for (const el of layer.querySelectorAll('[data-field]'))
			expect(el.getAttribute('aria-label')).toBeTruthy();
	});

	it('keeps a box nothing in the document fills out of the tab order', () => {
		mount();
		const closed = [...layer.querySelectorAll<HTMLElement>('.qm-fill-closed')];
		expect(closed.length).toBeGreaterThan(0);
		for (const el of closed) expect(el.tabIndex).toBe(-1);
	});

	it('names a box nothing in the document fills by why it is closed, and says it at a press', () => {
		mount();
		const box = layer.querySelector<HTMLElement>('.qm-fill-closed')!;
		const why = box.getAttribute('aria-label');
		expect(why).toBeTruthy();
		box.click();
		expect(why).toContain(document.querySelector('.qm-fill-note-body')?.textContent?.trim());
	});

	it('takes the click that ends the press opening a box, wherever the zoom has it land', async () => {
		mount();
		const landed = vi.fn();
		document.body.addEventListener('click', landed);
		const click = (): boolean =>
			document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
		const box = stop('main.full_name');
		box.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		box.focus();
		click();
		expect(landed).not.toHaveBeenCalled();
		click();
		expect(landed).toHaveBeenCalledOnce();
		document.body.removeEventListener('click', landed);
		await fill!.close();
	});

	it('a click on a checkbox is the edit, and the page it compiles says so', () => {
		mount();
		const box = stop('main.agree');
		expect(box.getAttribute('aria-checked')).toBe('false');
		box.click();
		expect(value('agree')).toBe(true);
		expect(written).toEqual(['main.agree']);
		expect(box.getAttribute('aria-checked')).toBe('true');
		box.click();
		expect(value('agree')).toBe(false);
	});

	it('types in the box, writing each input and clearing on empty', async () => {
		mount();
		const box = stop('main.full_name');
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control');
		expect(control?.isContentEditable || control?.contentEditable).toBeTruthy();
		type(control!, 'Ada');
		expect(written.at(-1)).toBe('main.full_name');
		await fill!.close();
		expect(box.querySelector('.qm-fill-control')).toBeNull();
		const drawn = session.widgets().findIndex((w) => w.field === 'main.full_name');
		expect(session.fit(drawn, 'Ada')?.lines).toEqual(['Ada']);
		expect(box.hasAttribute('data-unanswered')).toBe(false);

		// jsdom focuses no editable block, so the focus never left the box.
		box.blur();
		box.focus();
		type(box.querySelector<HTMLElement>('.qm-fill-control')!, '');
		await fill!.close();
		expect(box.hasAttribute('data-unanswered')).toBe(true);
	});

	it('takes what is typed over a session the engine has lost, says so, and goes quietly', () => {
		const errors: EditorError[] = [];
		mount({ onError: (err) => errors.push(err) });
		const box = stop('main.full_name');
		box.focus();
		const lost = vi.spyOn(session, 'fit').mockImplementation(() => {
			throw new Error('trapped');
		});
		type(box.querySelector<HTMLElement>('.qm-fill-control')!, 'Ada');
		expect(literal(value('full_name'))).toBe('Ada');
		expect(errors.at(-1)?.code).toBe('paint-failed');
		expect(() => fill!.destroy()).not.toThrow();
		expect(layer.childElementCount).toBe(0);
		lost.mockRestore();
		doc.removeField('full_name');
	});

	it('compiles the typing in a box once, as it closes, where no host compiles', async () => {
		let compiles = 0;
		mount({
			preview: {
				...still,
				refresh: () => compiles++
			}
		});
		const box = stop('main.full_name');
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control')!;
		type(control, 'A');
		type(control, 'Ad');
		await new Promise((r) => setTimeout(r, 300));
		expect(compiles).toBe(0);
		await fill!.close();
		expect(compiles).toBe(1);
	});

	it('types a list one item a line', async () => {
		mount();
		const box = stop('main.comments');
		box.focus();
		type(box.querySelector<HTMLElement>('.qm-fill-control')!, 'one\ntwo');
		await fill!.close();
		expect(
			quill
				.reader(doc)
				.resolve()
				.main.fields.find((f) => f.name === 'comments')?.value
		).toHaveLength(2);
	});

	it('picks from a choice in the box', async () => {
		mount();
		const box = stop('main.favorite_color');
		box.focus();
		const select = box.querySelector<HTMLSelectElement>('select.qm-fill-control')!;
		const last = select.options[select.options.length - 1].value;
		select.value = last;
		select.dispatchEvent(new Event('change'));
		expect(value('favorite_color')).toBe(last);
		await fill!.close();
	});

	it('hands a box its value outgrows to the host, and is inert without one', () => {
		// A text field drawn as a checkbox, which no typing or tick answers.
		const asCheckbox = ({ field, page, rect }: Widget): Widget => {
			return { field, page, rect, kind: 'checkbox', checked: false };
		};
		const widgets = session.widgets();
		const at = widgets.findIndex((w) => w.field === 'main.headline');
		widgets[at] = asCheckbox(widgets[at]);
		const drawn = vi.spyOn(session, 'widgets').mockReturnValue(widgets);
		mount();
		stop('main.headline').click();
		expect(picked).toEqual(['main.headline']);
		expect(written).toEqual([]);
		fill?.destroy();
		layer.remove();
		mount({ onPick: undefined });
		expect((stop('main.headline') as HTMLButtonElement).disabled).toBe(true);
		expect(stop('main.headline').hasAttribute('data-unanswered')).toBe(false);
		drawn.mockRestore();
	});

	it('waits on a host that compiles before it lifts the cover', async () => {
		let settle = (): void => {};
		mount({ settle: () => new Promise<void>((done) => (settle = done)) });
		const box = stop('main.full_name');
		box.focus();
		type(box.querySelector<HTMLElement>('.qm-fill-control')!, 'Grace');
		const closing = fill!.close();
		expect(box.querySelector('.qm-fill-control')).not.toBeNull();
		settle();
		await closing;
		expect(box.querySelector('.qm-fill-control')).toBeNull();
	});

	it('clears a choice by its blank, which rests blank over a default', async () => {
		mount();
		const box = stop('main.favorite_color');
		box.focus();
		const select = box.querySelector('select')!;
		select.value = '';
		select.dispatchEvent(new Event('change'));
		await fill!.close();
		expect(value('favorite_color')).toBe('');
	});

	it('opens a box resting with the focus again at a press', async () => {
		mount();
		const box = stop('main.full_name');
		box.focus();
		box
			.querySelector<HTMLElement>('.qm-fill-control')!
			.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
			);
		expect(document.activeElement).toBe(box);
		expect(box.hasAttribute('data-open')).toBe(false);
		box.click();
		expect(box.hasAttribute('data-open')).toBe(true);
		await fill!.close();
	});

	it('parks a description beside the box it describes, and shows it under its name while open', async () => {
		mount();
		const box = stop('main.full_name');
		const parked = document.getElementById(box.getAttribute('aria-describedby') ?? '');
		expect(parked?.textContent).toBeTruthy();
		expect(document.querySelector('.qm-fill-note')).toBeNull();
		box.focus();
		const note = document.querySelector<HTMLElement>('.qm-fill-note');
		expect(note?.querySelector('.qm-fill-note-name')?.textContent).toBe(
			box.getAttribute('aria-label')
		);
		expect(note?.textContent).toContain(parked!.textContent);
		expect(note?.getAttribute('aria-hidden')).toBe('true');
		await fill!.close();
		expect(note?.isConnected).toBe(false);
	});

	it('takes its boxes off a read-only page, history and all, and lays them again', async () => {
		const can: boolean[] = [];
		mount({ onHistory: ({ undo }) => can.push(undo) });
		const laid = layer.childElementCount;
		stop('main.agree').click();
		const ticked = value('agree');
		fill!.setReadOnly(true);
		expect(layer.childElementCount).toBe(0);
		fill!.sync();
		expect(layer.childElementCount).toBe(0);
		expect(fill!.undo()).toBe(false);
		expect(value('agree')).toBe(ticked);
		fill!.setReadOnly(false);
		expect(layer.childElementCount).toBe(laid);
		expect(can).toEqual([true, false, true]);
		expect(fill!.undo()).toBe(true);
	});

	it('moves to another document, dropping the open box and the history of the last', async () => {
		mount();
		const next = quill.seedDocument();
		const over = await new Engine().open(quill, next);
		try {
			const box = stop('main.full_name');
			box.focus();
			type(box.querySelector<HTMLElement>('.qm-fill-control')!, 'Ada');
			fill!.setSession(over, { quill, doc: next });
			fill!.lay([layer]);
			expect(layer.querySelector('.qm-fill-control')).toBeNull();
			expect(value('full_name')).toBe('Ada');
			expect(fill!.undo()).toBe(false);
			const before = value('agree');
			stop('main.agree').click();
			expect(quill.reader(next).get('agree')).toBe(true);
			expect(value('agree')).toBe(before);
		} finally {
			fill!.destroy();
			over.free();
			next.free();
		}
	});

	it("takes neither the focus nor the caret at a press on a box's note, and opens it on Mod-/", async () => {
		mount();
		const box = stop('main.full_name');
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control')!;
		const note = document.querySelector<HTMLElement>('.qm-fill-note')!;
		const more = note.querySelector<HTMLElement>('.qm-fill-note-more')!;
		const press = new Event('pointerdown', { bubbles: true, cancelable: true });
		more.dispatchEvent(press);
		expect(press.defaultPrevented).toBe(true);
		more.click();
		expect(note.hasAttribute('data-wide')).toBe(true);
		const toggle = (): boolean =>
			control.dispatchEvent(
				new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true, cancelable: true })
			);
		expect(toggle()).toBe(false);
		expect(note.hasAttribute('data-wide')).toBe(false);
		toggle();
		expect(note.hasAttribute('data-wide')).toBe(true);
		expect(box.hasAttribute('data-open')).toBe(true);
		await fill!.close();
	});
});

describe('Fill over radio buttons, numbers and dates', () => {
	beforeAll(async () => {
		free();
		await open('fill_lab');
	});

	const radios = (): HTMLElement[] => [...layer.querySelectorAll<HTMLElement>('[role="radio"]')];
	const key = (el: HTMLElement, name: string, mods: KeyboardEventInit = {}): boolean =>
		el.dispatchEvent(
			new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...mods })
		);

	it("groups a field's radio buttons under one tab stop, and walks them by arrow", () => {
		mount();
		const buttons = radios();
		expect(new Set(buttons.map((b) => b.closest('[role="radiogroup"]'))).size).toBe(1);
		expect(buttons.filter((b) => b.tabIndex === 0)).toEqual([buttons[0]]);
		expect(buttons.every((b) => b.hasAttribute('data-unanswered'))).toBe(true);

		buttons[0].focus();
		key(buttons[0], 'ArrowRight');
		expect(document.activeElement).toBe(buttons[1]);
		expect(buttons.map((b) => b.getAttribute('aria-checked'))).toEqual(
			buttons.map((b) => String(b === buttons[1]))
		);
		const set = session.widgets().find((w) => w.kind === 'radio' && w.checked);
		expect(set?.kind === 'radio' && set.option).toBe(value('color'));
		expect(buttons.filter((b) => b.tabIndex === 0)).toEqual([buttons[1]]);
		expect(buttons.some((b) => b.hasAttribute('data-unanswered'))).toBe(false);
	});

	it('flags text a number box does not take, holding none of it, and reports no failure', () => {
		const errors: unknown[] = [];
		mount({ onError: (err) => errors.push(err) });
		const before = value('age');
		const box = stop('main.age');
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control')!;
		type(control, '7');
		expect(value('age')).toBe(7);
		for (const text of ['seven', '7.5']) {
			type(control, text);
			expect(box.hasAttribute('data-refused')).toBe(true);
			expect(value('age')).toBe(before);
		}
		expect(errors).toEqual([]);
	});

	it('closes on refused text with the field as it was, and opens on the text again', async () => {
		mount();
		const box = stop('main.age');
		const before = value('age');
		const control = (): HTMLElement => box.querySelector<HTMLElement>('.qm-fill-control')!;
		box.focus();
		for (const text of ['1', '1,', '1,0', '1,000']) type(control(), text);
		await fill!.close();
		expect(value('age')).toBe(before);
		expect(box.hasAttribute('data-refused')).toBe(true);

		box.blur();
		box.focus();
		expect(control().textContent).toBe('1,000');
		expect(control().getAttribute('aria-invalid')).toBe('true');
		type(control(), '1000');
		await fill!.close();
		expect(value('age')).toBe(1000);
		expect(box.hasAttribute('data-refused')).toBe(false);
	});

	it('says what is wrong in the note in place of the description, while it is', () => {
		mount();
		const box = stop('main.age');
		const about = document.getElementById(box.getAttribute('aria-describedby') ?? '')!.textContent!;
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control')!;
		const note = document.querySelector<HTMLElement>('.qm-fill-note')!;
		const heard = (): string => box.querySelector('.qm-fill-status')!.textContent!;
		type(control, 'seven');
		expect(heard()).not.toBe('');
		expect(note.textContent).toContain(heard());
		expect(note.textContent).not.toContain(about);
		type(control, '7');
		expect(heard()).toBe('');
		expect(note.textContent).toContain(about);
	});

	it('raises a note for what is wrong on a box with nothing else to say', () => {
		mount();
		const box = stop('main.remarks');
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control')!;
		const note = (): Element | null => document.querySelector('.qm-fill-note');
		expect(note()).toBeNull();
		type(control, '漢');
		expect(note()?.textContent).toContain(box.querySelector('.qm-fill-status')!.textContent);
		type(control, 'a');
		expect(note()).toBeNull();
	});

	it('keeps the mark of a text the page cuts off on the closed box until it fits', async () => {
		mount();
		const box = stop('main.tiny');
		const marked = (): boolean => box.hasAttribute('data-overflows');
		box.focus();
		type(box.querySelector<HTMLElement>('.qm-fill-control')!, 'far too long '.repeat(20));
		await fill!.close();
		expect(marked()).toBe(true);
		fill!.lay([layer]);
		expect(stop('main.tiny').hasAttribute('data-overflows')).toBe(true);
		quill.writer(doc).set('tiny', 'a');
		session.update(doc);
		fill!.sync();
		expect(stop('main.tiny').hasAttribute('data-overflows')).toBe(false);
	});

	it('drops refused text on Escape, and once the field is written elsewhere', async () => {
		mount();
		const box = stop('main.age');
		const control = (): HTMLElement => box.querySelector<HTMLElement>('.qm-fill-control')!;
		const before = value('age');
		box.focus();
		type(control(), 'seven');
		key(control(), 'Escape');
		expect(box.hasAttribute('data-refused')).toBe(false);
		expect(value('age')).toBe(before);

		box.blur();
		box.focus();
		type(control(), 'seven');
		await fill!.close();
		expect(box.hasAttribute('data-refused')).toBe(true);
		quill.writer(doc).set('age', 61);
		fill!.sync();
		expect(box.hasAttribute('data-refused')).toBe(false);
	});

	it('empties a box whose field has a default, where removing it would print the default', async () => {
		mount();
		const box = stop('main.office');
		box.focus();
		type(box.querySelector<HTMLElement>('.qm-fill-control')!, '');
		await fill!.close();
		expect(
			quill
				.reader(doc)
				.resolve()
				.main.fields.find((f) => f.name === 'office')?.source
		).toBe('authored');
	});

	it('ticks a matrix member by its checkbox, and unticks it out of the document', () => {
		mount();
		const box = stop('main.quals.alpha');
		expect(box.getAttribute('role')).toBe('checkbox');
		box.click();
		expect(box.getAttribute('aria-checked')).toBe('true');
		expect(value('quals')).toHaveProperty('alpha');
		stop('main.quals.alpha').click();
		expect(value('quals')).toBeUndefined();
	});

	it("types a matrix member's column in its box, which holds the member", async () => {
		mount();
		const box = stop('main.quals.bravo.detail');
		box.focus();
		type(box.querySelector<HTMLElement>('.qm-fill-control')!, '2024');
		await fill!.close();
		expect(value('quals')).toEqual({ bravo: { detail: '2024' } });
		expect(stop('main.quals.bravo').getAttribute('aria-checked')).toBe('true');
		expect(fill!.undo()).toBe(true);
		expect(value('quals')).toBeUndefined();
	});

	it('types a date in its box as the document writes one, and flags what is none', () => {
		mount();
		const box = stop('main.when');
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control')!;
		type(control, 'tomorrow-ish');
		expect(box.hasAttribute('data-refused')).toBe(true);
		expect(value('when')).toBeUndefined();
		type(control, '2026-01-05');
		expect(box.hasAttribute('data-refused')).toBe(false);
		expect(value('when')).toBe('2026-01-05');
	});

	it('opens an unanswered box with what the page draws in it', () => {
		mount();
		const text = (field: string): string | null => {
			const box = stop(field);
			box.focus();
			return box.querySelector<HTMLElement>('.qm-fill-control')!.textContent;
		};
		expect(text('main.count')).toBe('');
		expect(text('main.age')).not.toBe('');
	});

	it("takes back a box's typing as one step, then a toggle, and puts each back", async () => {
		const can: { undo: boolean; redo: boolean }[] = [];
		mount({ onHistory: (now) => can.push(now) });
		const was = { color: value('color'), remarks: value('remarks') };
		const box = stop('main.remarks');
		box.focus();
		const control = box.querySelector<HTMLElement>('.qm-fill-control')!;
		type(control, 'a');
		type(control, 'ab');
		await fill!.close();
		radios()[2].click();
		const picked = value('color');
		expect(can.at(-1)).toEqual({ undo: true, redo: false });

		key(radios()[2], 'z', { ctrlKey: true });
		expect(value('color')).toBe(was.color);
		expect(value('remarks')).toBe('ab');
		expect(fill!.undo()).toBe(true);
		expect(value('remarks')).toBe(was.remarks);
		expect(document.activeElement).toBe(stop('main.remarks'));
		expect(stop('main.remarks').querySelector('.qm-fill-control')).toBeNull();
		expect(fill!.undo()).toBe(false);
		expect(can.at(-1)).toEqual({ undo: false, redo: true });

		expect(fill!.redo()).toBe(true);
		expect(value('remarks')).toBe('ab');
		expect(fill!.redo()).toBe(true);
		expect(value('color')).toBe(picked);
		expect(fill!.redo()).toBe(false);
	});

	it('drops a step whose field another writer has changed since', () => {
		mount();
		stop('main.quals.alpha').click();
		quill.writer(doc).set('quals', { alpha: true, bravo: true });
		expect(fill!.undo()).toBe(false);
		expect(value('quals')).toEqual({ alpha: true, bravo: true });
		doc.removeField('quals');
	});
});
