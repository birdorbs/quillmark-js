// @vitest-environment jsdom
// The formatting popover over a by-value prose leaf, which registers no controller: it
// announces its views on focus, and a mark toggled at its view commits by value.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { toggleMark } from 'prosemirror-commands';
import { AllSelection, TextSelection } from 'prosemirror-state';
import type { Content, Document, PathStep, TableProps } from '@quillmark/wasm';
import { FIELD_KEYS, hasMarks } from '$lib/core/codec';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { keycap, keyshortcut } from '$lib/visual/strings';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import { mountInner, settle, unmountAll, type InnerRef } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const YAML = `quill:
  name: value_popover
  version: 1.0.0
  backend: typst
  description: By-value prose leaves at every site, a field's own leaf, and a number.
typst:
  plate_file: plate.typ
schema:
  document:
    body:
    fields:
      notes:
        type: array
        items:
          type: richtext
        default: []
      errata:
        type: array
        items:
          type: text
        default: []
      jobs:
        type: array
        items:
          type: object
          properties:
            title:
              type: text
            summary:
              type: richtext
        default: []
      crew:
        type: array
        items:
          type: object
          properties:
            who:
              type: text
            note:
              type: richtext
        ui:
          layout: table
        default: []
      contact:
        type: object
        properties:
          phone:
            type: text
          note:
            type: richtext
            shape: blocks
      intro:
        type: richtext
        shape: blocks
      pages:
        type: integer
`;
const probe = () => quillFromYaml(YAML);
const load = (notes: string[] = ['First note', 'Second note']): Document => {
	const doc = core.Document.parse(
		[
			'~~~',
			'$quill: value_popover@1.0.0',
			'errata:',
			'  - Plain line',
			'jobs:',
			'  - title: Archives',
			'    summary: Old summary',
			'crew:',
			'  - who: Pam',
			'    note: Crew note',
			'contact:',
			'  phone: "555"',
			'  note: Contact note',
			'intro: Intro words',
			'~~~',
			''
		].join('\n')
	);
	doc.unchecked.storeField('notes', notes);
	return doc;
};
const STRONG = [{ type: 'strong', start: 0, end: 3 }];

/** Land the caret in the leaf at `path`, as a preview click does, and hand back the
 *  element that took it. */
async function land(editor: InnerRef, path: string): Promise<HTMLElement> {
	await editor.setCaret({ field: path, pos: 0 });
	await settle();
	const leaf = document.activeElement as HTMLElement;
	expect(leaf.classList.contains('ProseMirror')).toBe(true);
	return leaf;
}

/** Select `[from, to)` of the leaf's first line as a pointer does: a press, the DOM
 *  range and the `selectionchange` both the view and the popover read it through, and the
 *  release. `pointer: false` is the keyboard's selection, the range with no press. */
function select(leaf: HTMLElement, from: number, to: number, pointer = true): void {
	if (pointer) leaf.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
	const text = leaf.querySelector('p')!.firstChild!;
	const range = document.createRange();
	range.setStart(text, from);
	range.setEnd(text, to);
	const sel = window.getSelection()!;
	sel.removeAllRanges();
	sel.addRange(range);
	document.dispatchEvent(new Event('selectionchange'));
	if (pointer) leaf.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
	flushSync();
}

/** The popover once its coalesced check has run, or `null` where it withheld itself. */
async function surface(): Promise<HTMLElement | null> {
	await new Promise<void>((r) => requestAnimationFrame(() => r()));
	flushSync();
	await settle();
	return document.querySelector<HTMLElement>('.qm-format-popover');
}
/** Mod-A at `el`, as the keyboard presses it: the leaf's keymap takes it, and the
 *  `selectionchange` the browser fires follows. */
function modA(el: Element): void {
	el.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true })
	);
	document.dispatchEvent(new Event('selectionchange'));
	flushSync();
}
/** Press the surface's Bold button. */
function bold(popover: HTMLElement | null): void {
	popover!
		.querySelector<HTMLButtonElement>(`[aria-label="${DEFAULT_VISUAL_STRINGS.formatBold}"]`)!
		.click();
	flushSync();
}
const labels = (popover: HTMLElement): (string | null)[] =>
	[...popover.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
const SIX = [
	DEFAULT_VISUAL_STRINGS.formatBold,
	DEFAULT_VISUAL_STRINGS.formatEmphasis,
	DEFAULT_VISUAL_STRINGS.formatUnderline,
	DEFAULT_VISUAL_STRINGS.formatStrikethrough,
	DEFAULT_VISUAL_STRINGS.formatCode,
	DEFAULT_VISUAL_STRINGS.formatLink
];

describe('the formatting popover over a by-value prose leaf', () => {
	const SITES = [
		['an array element', 'document.notes[0]', 'notes', [0], 'First note'],
		['an open row cell', 'document.jobs[0].summary', 'jobs', [0, 'summary'], 'Old summary'],
		['a subform cell', 'document.contact.note', 'contact', ['note'], 'Contact note'],
		['a table cell', 'document.crew[0].note', 'crew', [0, 'note'], 'Crew note']
	] as const;

	for (const [site, path, name, at, text] of SITES) {
		it(`hands back ${site}'s view, and bold toggled at it lands in the store`, async () => {
			const q = probe();
			const doc = load();
			const mounted = mountInner(q, doc);
			const read = (path: PathStep[]): Content | undefined =>
				q.reader(doc).getContentAt({ field: name }, path);
			const leaf = await land(mounted.editor, path);
			expect(leaf.textContent).toBe(text);
			select(leaf, 0, 3);

			const active = mounted.editor.getActiveLeaf();
			const view = active!.views.focusedView();
			expect(view.dom).toBe(leaf);
			expect(view.hasFocus()).toBe(true);
			expect(hasMarks(view.state.schema)).toBe(true);

			// The popover's own `toggle`: the command straight at the view.
			toggleMark(view.state.schema.marks.strong)(view.state, view.dispatch);
			flushSync();
			expect(read([...at])?.marks).toEqual(STRONG);
			expect(read([...at])?.text).toBe(text);
			expect(mounted.changes.at(-1)?.path).toBe(`document.${name}`);
		});
	}

	it('rises over an element’s selection, and its bold commits', async () => {
		const q = probe();
		const doc = load();
		const { editor } = mountInner(q, doc);
		select(await land(editor, 'document.notes[0]'), 0, 3);

		const popover = await surface();
		expect(popover).not.toBeNull();
		expect(labels(popover!)).toEqual(SIX);
		// A button's name is its name alone: the chord is stated beside it, and drawn in its tip.
		const strong = popover!.querySelector<HTMLButtonElement>(
			`[aria-label="${DEFAULT_VISUAL_STRINGS.formatBold}"]`
		)!;
		expect(strong.getAttribute('aria-keyshortcuts')).toBe(keyshortcut(FIELD_KEYS.bold));
		expect(strong.getAttribute('data-qm-tip-keys')).toBe(keycap(FIELD_KEYS.bold));
		expect(strong.hasAttribute('title')).toBe(false);
		strong.click();
		flushSync();
		expect(q.reader(doc).getContentAt({ field: 'notes' }, [0])?.marks).toEqual(STRONG);
	});

	it('writes its link prompt to the element it rose over, the prompt holding the focus', async () => {
		const q = probe();
		const doc = load();
		const { editor } = mountInner(q, doc);
		const leaf = await land(editor, 'document.notes[0]');
		select(leaf, 0, 3);
		(await surface())!
			.querySelector<HTMLButtonElement>(`[aria-label="${DEFAULT_VISUAL_STRINGS.formatLink}"]`)!
			.click();
		flushSync();

		const input = document.querySelector<HTMLInputElement>('.qm-link-input')!;
		expect(document.activeElement).toBe(input);
		expect(input.getAttribute('aria-label')).toBe(DEFAULT_VISUAL_STRINGS.linkAddress);
		input.value = 'example.com';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.form!.requestSubmit();
		flushSync();
		const marks = q.reader(doc).getContentAt({ field: 'notes' }, [0])?.marks;
		expect(marks?.map((m) => [m.type, m.start, m.end])).toEqual([['link', 0, 3]]);
	});
});

describe('the formatting popover over a field’s own leaf', () => {
	it('numbers the selected line, and the list lands in the store', async () => {
		const q = probe();
		const doc = load();
		const { editor } = mountInner(q, doc);
		const intro = await land(editor, 'document.intro');
		select(intro, 0, 3);
		(await surface())!
			.querySelector<HTMLButtonElement>(
				`[aria-label="${DEFAULT_VISUAL_STRINGS.formatNumberedList}"]`
			)!
			.click();
		flushSync();
		expect(intro.querySelector('ol > li')?.textContent).toBe('Intro words');
		expect(q.reader(doc).getContentAt({ field: 'intro' }, [])?.blocks[0].path).toHaveLength(2);
		expect(document.activeElement).toBe(intro);
	});

	it('rises over a select-all once it stands still, and its bold covers the leaf', async () => {
		const q = probe();
		const doc = load();
		const { editor } = mountInner(q, doc);
		const intro = await land(editor, 'document.intro');
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			modA(intro);
			expect(editor.getActiveLeaf()!.views.view.state.selection).toBeInstanceOf(AllSelection);
			expect(await surface()).toBeNull();
			vi.advanceTimersByTime(450);
			bold(await surface());
		} finally {
			vi.useRealTimers();
		}
		expect(q.reader(doc).getContent({ field: 'intro' })?.marks).toEqual([
			{ type: 'strong', start: 0, end: 'Intro words'.length }
		]);
	});
});

describe('Mod-K raises the link prompt', () => {
	/** A cancelable Mod-K, so the test reads whether the editor claimed it. */
	function modK(el: Element): KeyboardEvent {
		const e = new KeyboardEvent('keydown', {
			key: 'k',
			ctrlKey: true,
			bubbles: true,
			cancelable: true
		});
		el.dispatchEvent(e);
		flushSync();
		return e;
	}
	const prompt = () => document.querySelector<HTMLInputElement>('.qm-link-input');
	function submit(value: string): void {
		const input = prompt()!;
		input.value = value;
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.form!.requestSubmit();
		flushSync();
	}
	const removeArm = () =>
		[...document.querySelectorAll('.qm-link-prompt button')].some(
			(b) => b.textContent === DEFAULT_VISUAL_STRINGS.linkRemove
		);

	it('over a selection, at once and without the browser, as the Link button does', async () => {
		const q = probe();
		const doc = load();
		const { editor } = mountInner(q, doc);
		const intro = await land(editor, 'document.intro');
		select(intro, 0, 5, false);

		const e = modK(intro);
		expect(e.defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(prompt());
		expect(prompt()!.value).toBe('');
		expect(removeArm()).toBe(false);
		submit('example.com');
		const marks = q.reader(doc).getContent({ field: 'intro' })?.marks;
		expect(marks?.map((m) => [m.type, m.start, m.end])).toEqual([['link', 0, 5]]);
		expect(document.activeElement).toBe(intro);

		// Over the link it seeds the href and carries the remove arm.
		const view = editor.getActiveLeaf()!.views.view;
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 6)));
		modK(intro);
		expect(prompt()!.value).toBe('https://example.com');
		expect(removeArm()).toBe(true);
		// A second press inside the prompt is swallowed and keeps what is typed there.
		prompt()!.value = 'typed';
		prompt()!.dispatchEvent(new Event('input', { bubbles: true }));
		expect(modK(prompt()!).defaultPrevented).toBe(true);
		expect(prompt()!.value).toBe('typed');
	});

	it('in a table cell, writing the link into the cell', async () => {
		const q = probe();
		const doc = core.Document.parse(
			[
				'~~~',
				'$quill: value_popover@1.0.0',
				'~~~',
				'',
				'| aa | bb |',
				'|---|---|',
				'| 1 | 2 |',
				''
			].join('\n')
		);
		const mounted = mountInner(q, doc);
		await land(mounted.editor, 'document.body');
		const cell = mounted.target.querySelector<HTMLElement>('.qm-table-cell-host .ProseMirror')!;
		cell.focus();
		flushSync();
		select(cell, 0, 2, false);
		expect(mounted.editor.getActiveLeaf()!.views.focusedView().dom).toBe(cell);

		expect(modK(cell).defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(prompt());
		submit('example.com');
		const island = doc.documentCard.body.islands![0];
		const props = island.props as TableProps;
		const head = island.slots![props.rows[0]!.cells[props.columns[0]!]!]!;
		expect(head.marks?.map((m) => [m.type, m.start, m.end])).toEqual([['link', 0, 2]]);
	});
});
