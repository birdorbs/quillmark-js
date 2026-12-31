// @vitest-environment jsdom
// The format bar’s keyboard route: its key enters the surface, which keeps the focus through an
// action until Escape hands it back to the selection.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { FontFace as LibraryFace } from '@quillmark/wasm';
import { FIELD_KEYS } from '$lib/core/codec/index.js';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings.js';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import { mountInner, press, settle, unmountAll } from '../helpers/surface.svelte.js';

afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

const YAML = `quill:
  name: bar_probe
  version: 1.0.0
  backend: typst
  description: One richtext field the format bar rises over.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      intro:
        type: richtext
        shape: blocks
`;
const LIBRARY: LibraryFace[] = [
	{ family: 'Tinos', weight: 400, style: 'normal', index: 0, data: new Uint8Array([1]) }
];

async function open() {
	const q = quillFromYaml(YAML);
	const doc = core.Document.parse(['~~~', '$quill: bar_probe@1.0.0', '~~~', ''].join('\n'));
	doc.unchecked.storeField('intro', 'Set in face');
	const { editor, errors } = mountInner(q, doc, { fonts: LIBRARY });
	await editor.setCaret({ field: 'document.intro', pos: 0 });
	await settle();
	return {
		errors,
		leaf: document.activeElement as HTMLElement,
		marks: () => q.reader(doc).getContentAt({ field: 'intro' }, [])?.marks ?? []
	};
}
/** Select the leaf's first word as the keyboard does: no press behind the range. */
function selectWord(leaf: HTMLElement): void {
	const text = leaf.querySelector('p')!.firstChild!;
	const range = document.createRange();
	range.setStart(text, 0);
	range.setEnd(text, 3);
	window.getSelection()!.removeAllRanges();
	window.getSelection()!.addRange(range);
	document.dispatchEvent(new Event('selectionchange'));
	flushSync();
}
/** The bar's key, in the notation the keymap binds it by, as the event it matches. */
function barKey(leaf: HTMLElement): KeyboardEvent {
	const names = FIELD_KEYS.formatBar.split('-');
	const e = new KeyboardEvent('keydown', {
		key: names.at(-1),
		altKey: names.includes('Alt'),
		bubbles: true,
		cancelable: true
	});
	leaf.dispatchEvent(e);
	flushSync();
	return e;
}
const surface = () => document.querySelector<HTMLElement>('.qm-format-popover');
const named = (label: string) => surface()!.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const controls = () => [...surface()!.querySelectorAll<HTMLElement>('button, select, input')];
/** Enter the bar over a selected word, its surface mounted. */
async function entered(): Promise<Awaited<ReturnType<typeof open>>> {
	const probe = await open();
	selectWord(probe.leaf);
	barKey(probe.leaf);
	await settle();
	return probe;
}

describe('the format bar’s key', () => {
	it('raises the surface over a selection at once, and enters it', async () => {
		const { leaf } = await open();
		selectWord(leaf);
		expect(surface()).toBeNull();

		const e = barKey(leaf);
		await settle();
		expect(e.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(controls()[0]);
	});

	it('keeps the focus through an action, so a second can follow', async () => {
		const { marks, errors } = await entered();
		const [style, first, second, third] = controls();
		press(style, 'ArrowRight');
		expect(document.activeElement).toBe(first);
		first.click();
		flushSync();
		expect(marks()).toHaveLength(1);
		expect(document.activeElement).toBe(first);

		press(first, 'ArrowRight');
		expect(document.activeElement).toBe(second);
		press(second, 'ArrowRight');
		third.click();
		flushSync();
		expect(marks()).toHaveLength(2);
		expect(document.activeElement).toBe(third);
		expect(errors).toEqual([]);
	});

	it('states a mark the whole selection carries, and puts one it carries in part on the rest', async () => {
		const { leaf, marks } = await entered();
		const bold = () => named(DEFAULT_VISUAL_STRINGS.formatBold)!;
		expect(bold().getAttribute('aria-pressed')).toBe('false');
		bold().click();
		flushSync();
		expect(bold().getAttribute('aria-pressed')).toBe('true');

		const p = leaf.querySelector('p')!;
		const range = document.createRange();
		range.selectNodeContents(p);
		leaf.focus();
		window.getSelection()!.removeAllRanges();
		window.getSelection()!.addRange(range);
		document.dispatchEvent(new Event('selectionchange'));
		flushSync();
		barKey(leaf);
		await settle();
		expect(bold().getAttribute('aria-pressed')).toBe('false');
		bold().click();
		flushSync();
		expect(marks()).toHaveLength(1);
		expect(marks()[0]).toMatchObject({ start: 0, end: p.textContent!.length });
		expect(bold().getAttribute('aria-pressed')).toBe('true');
	});

	it('shows its second row on a press of its last button, and walks into it', async () => {
		await entered();
		const { formatMore, formatStrikethrough } = DEFAULT_VISUAL_STRINGS;
		const more = named(formatMore)!;
		expect(named(formatStrikethrough)).toBeNull();
		more.click();
		flushSync();
		more.focus();
		press(more, 'Tab');
		expect(document.activeElement).toBe(named(formatStrikethrough));
	});

	it('says what the selected lines are, and sets them', async () => {
		const { leaf, errors } = await entered();
		const style = () => named(DEFAULT_VISUAL_STRINGS.formatStyle) as HTMLSelectElement;
		const read = () => style().selectedOptions[0]!.textContent;
		const set = (value: string) => {
			style().value = value;
			style().dispatchEvent(new Event('change', { bubbles: true }));
			flushSync();
		};
		expect(read()).toBe(DEFAULT_VISUAL_STRINGS.formatText);
		set('2');
		expect(leaf.querySelector('h2')!.textContent).toBe('Set in face');
		expect(read()).toBe(DEFAULT_VISUAL_STRINGS.slashName('subheading'));
		expect(document.activeElement).toBe(style());
		set('0');
		expect(leaf.querySelector('h2')).toBeNull();
		expect(errors).toEqual([]);
	});

	it('hands the focus back to the selection on Escape, the surface still up', async () => {
		const { leaf } = await entered();
		press(document.activeElement as HTMLElement, 'Escape');
		await settle();
		expect(document.activeElement).toBe(leaf);
		expect(surface()).not.toBeNull();
	});
});

describe('a system that formats a selection itself', () => {
	/** Past the wait a keyboard's selection raises the bar after. */
	const rested = () => new Promise((wake) => setTimeout(wake, 700));
	/** A press of the system's own control. Answers whether the browser's edit was stopped. */
	function system(leaf: HTMLElement, inputType: string): boolean {
		const e = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true });
		leaf.dispatchEvent(e);
		flushSync();
		return e.defaultPrevented;
	}

	it('keeps the bar down over a selection there alone, and the key still raises it', async () => {
		const desktop = await open();
		selectWord(desktop.leaf);
		await rested();
		expect(surface()).not.toBeNull();
		unmountAll();

		vi.spyOn(navigator, 'platform', 'get').mockReturnValue('iPhone');
		const { leaf } = await open();
		selectWord(leaf);
		await rested();
		expect(surface()).toBeNull();
		barKey(leaf);
		await settle();
		expect(surface()).not.toBeNull();
	});

	it('sets and clears the mark its control names, and drops a format no mark holds', async () => {
		const { leaf, marks, errors } = await open();
		selectWord(leaf);
		expect(system(leaf, 'formatBold')).toBe(true);
		expect(marks()).toMatchObject([{ start: 0, end: 3 }]);
		expect(system(leaf, 'formatBold')).toBe(true);
		expect(marks()).toEqual([]);
		expect(system(leaf, 'formatJustifyCenter')).toBe(true);
		expect(marks()).toEqual([]);
		expect(errors).toEqual([]);
	});
});
