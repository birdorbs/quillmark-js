// @vitest-environment jsdom
// The label row, drawn. An unset field whose
// `default:` prints is tagged beside its label as showing it, and the tag describes its
// control. A field written over such a default holds the way back at the row's end, named
// for the field, and taking it unsets the field and lands the focus on its control.
//
// On its own quill, one cell per case. A commit is read back through `resolve`, whose
// rung says whether anything is written.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill, ResolvedField } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { quillFromYaml } from '../helpers/fixtures.js';
import {
	field,
	leaf,
	mountEditor,
	press,
	settle,
	type,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const QUILL_YAML = `quill:
  name: standing
  version: 1.0.0
  backend: typst
  description: One cell of each standing a field takes against its default.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      heading:
        type: text
      kept:
        type: text
        default: Kept
      skippable:
        type: text
        default: ""
      pages:
        type: integer
        default: 12
      notify:
        type: boolean
        default: true
      ref:
        type: text?
      lines:
        type: array
        items:
          type: text
        default:
          - First line
      contact:
        type: object
        properties:
          desk:
            type: text
            default: B-12
`;

let q: Quill;
let doc: Document;
/** A seed, every field unset, or the document `md` spells. */
function open(md?: string): HTMLElement {
	q = quillFromYaml(QUILL_YAML);
	doc = md == null ? q.seedDocument() : q.parse(md);
	return mountEditor(q, doc).target;
}
const row = (name: string): ResolvedField =>
	q
		.reader(doc)
		.resolve()
		.main.fields.find((r: ResolvedField) => r.name === name)!;
/** A document answering the given main-card lines. */
const answering = (...lines: string[]) =>
	['~~~', '$quill: standing@1.0.0', '$kind: main', ...lines, '~~~', ''].join('\n');

const tag = (scope: HTMLElement) => scope.querySelector<HTMLElement>('.qm-field-default');
const reset = (scope: HTMLElement) => scope.querySelector<HTMLButtonElement>('.qm-field-reset');
/** The text of the nodes an id-list attribute of `el` points at, in its order. */
const referenced = (el: Element, attr: string): string[] =>
	(el.getAttribute(attr) ?? '')
		.split(' ')
		.filter(Boolean)
		.map((id) => document.getElementById(id)?.textContent?.trim() ?? '');
const input = (scope: HTMLElement): HTMLInputElement => scope.querySelector('input')!;

describe('an unset field whose default prints', () => {
	it('is tagged beside its label, and the tag describes its control', () => {
		const target = open();
		for (const [label, control] of [
			['Kept', leaf(field(target, 'Kept'))],
			['Pages', input(field(target, 'Pages'))],
			['Notify', field(target, 'Notify').querySelector('[role="switch"]')!]
		] as const) {
			const scope = field(target, label);
			expect(tag(scope)?.textContent).toBe(DEFAULT_VISUAL_STRINGS.fieldDefault);
			expect(tag(scope)?.previousElementSibling?.classList.contains('qm-field-label')).toBe(true);
			expect(referenced(control, 'aria-describedby')).toContain(
				DEFAULT_VISUAL_STRINGS.fieldDefault
			);
			expect(reset(scope)).toBeNull();
		}
	});

	it('goes untagged where nothing prints, and where the field holds cells', () => {
		const target = open();
		for (const label of ['Heading', 'Skippable', 'Ref', 'Lines', 'Contact']) {
			const scope = field(target, label);
			expect(tag(scope)).toBeNull();
			expect(reset(scope)).toBeNull();
		}
	});
});

describe('a field written over its default', () => {
	it('swaps the tag for a reset named for the field', () => {
		const target = open();
		const pages = field(target, 'Pages');
		type(input(pages), '40');
		expect(tag(pages)).toBeNull();
		expect(referenced(reset(pages)!, 'aria-labelledby')).toEqual([
			DEFAULT_VISUAL_STRINGS.fieldReset,
			'Pages'
		]);
		expect(input(pages).hasAttribute('aria-describedby')).toBe(false);
	});

	it('offers no reset where no default would print', () => {
		const target = open(answering('heading: Written', 'skippable: Written', 'ref: Written'));
		for (const label of ['Heading', 'Skippable', 'Ref']) {
			expect(reset(field(target, label))).toBeNull();
		}
	});

	it('is unset by the reset, which lands the focus on its control', () => {
		const target = open(answering('pages: 40', 'notify: false'));
		const pages = field(target, 'Pages');
		reset(pages)!.click();
		flushSync();
		expect(row('pages').source).toBe('default');
		expect(document.activeElement).toBe(input(pages));
		expect(tag(pages)).not.toBeNull();

		const notify = field(target, 'Notify');
		reset(notify)!.click();
		flushSync();
		expect(row('notify').source).toBe('default');
		expect(document.activeElement).toBe(notify.querySelector('[role="switch"]'));
	});

	it('follows a text field through its own commits, and takes the default back', () => {
		const target = open();
		const kept = field(target, 'Kept');
		const held = leaf(kept).textContent;
		// Emptied, the field holds the empty answer, and only the reset unsets it.
		typeLeaf(kept, '');
		expect(row('kept').source).toBe('authored');
		expect(tag(kept)).toBeNull();
		expect(referenced(leaf(kept), 'aria-describedby')).toEqual([]);

		reset(kept)!.click();
		flushSync();
		expect(row('kept').source).toBe('default');
		expect(leaf(kept).textContent).toBe(held);
		expect(referenced(leaf(kept), 'aria-describedby')).toEqual([
			DEFAULT_VISUAL_STRINGS.fieldDefault
		]);
	});

	it('takes a reset back from the button in its place, until the field is edited or left', () => {
		const target = open(answering('pages: 40'));
		const pages = field(target, 'Pages');
		reset(pages)!.click();
		flushSync();
		expect(reset(pages)?.textContent).toBe(DEFAULT_VISUAL_STRINGS.undoAction);
		reset(pages)!.click();
		flushSync();
		expect(row('pages')).toMatchObject({ source: 'authored', value: 40 });
		expect(reset(pages)?.textContent).toBe(DEFAULT_VISUAL_STRINGS.fieldReset);

		reset(pages)!.click();
		flushSync();
		type(input(pages), '41');
		expect(reset(pages)?.textContent).toBe(DEFAULT_VISUAL_STRINGS.fieldReset);

		reset(pages)!.click();
		flushSync();
		leaf(field(target, 'Kept')).focus();
		flushSync();
		expect(reset(pages)).toBeNull();
	});

	it('takes a reset back on the undo chord', () => {
		const target = open(answering('pages: 40'));
		const pages = field(target, 'Pages');
		reset(pages)!.click();
		flushSync();
		press(input(pages), 'z', { ctrlKey: true });
		expect(row('pages').source).toBe('authored');
	});

	it('leaves the undo chord to the control once it is typed in', () => {
		const target = open(answering('pages: 40'));
		const pages = field(target, 'Pages');
		reset(pages)!.click();
		flushSync();
		const el = input(pages);
		el.value = '57';
		el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
		flushSync();
		expect(reset(pages)).toBeNull();
		press(el, 'z', { ctrlKey: true });
		expect(el.value).toBe('57');
		expect(row('pages').source).toBe('default');
	});
});

describe('a field that may stay blank', () => {
	const says = (scope: HTMLElement) =>
		[...scope.querySelectorAll('[placeholder], [data-placeholder]')].some((el) =>
			[el.getAttribute('placeholder'), el.getAttribute('data-placeholder')].includes(
				DEFAULT_VISUAL_STRINGS.optionalGhost
			)
		);

	it('says so in its box while it is blank', () => {
		const target = open();
		for (const label of ['Skippable', 'Ref']) expect(says(field(target, label)), label).toBe(true);
		for (const label of ['Heading', 'Kept', 'Pages', 'Notify'])
			expect(says(field(target, label)), label).toBe(false);
		typeLeaf(field(target, 'Skippable'), 'Written');
		expect(says(field(target, 'Skippable'))).toBe(false);
	});

	it('is unset again by the undo that takes its edit back', async () => {
		const target = open();
		const kept = field(target, 'Kept');
		typeLeaf(kept, 'Changed');
		expect(row('kept').source).toBe('authored');

		press(leaf(kept), 'z', { ctrlKey: true, cancelable: true });
		await settle();
		expect(row('kept').source).toBe('default');
		expect(tag(kept)?.textContent).toBe(DEFAULT_VISUAL_STRINGS.fieldDefault);
		expect(reset(kept)).toBeNull();
	});

	it('stays written where its undo comes back to the default it had written', async () => {
		const target = open(answering('kept: Kept'));
		const kept = field(target, 'Kept');
		typeLeaf(kept, 'Changed');
		press(leaf(kept), 'z', { ctrlKey: true, cancelable: true });
		await settle();
		expect(row('kept').source).toBe('authored');
	});

	// The browser's own undo in an `<input>`, as jsdom cannot run it: the text it restores
	// and the `input` it fires, then the `change` of leaving.
	const undoNatively = (el: HTMLInputElement, text: string) => {
		el.value = text;
		el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'historyUndo' }));
		el.dispatchEvent(new Event('change', { bubbles: true }));
		flushSync();
	};

	it('is unset again by a number input’s own undo back to its default', () => {
		const target = open();
		const pages = field(target, 'Pages');
		const held = input(pages).value;
		type(input(pages), '40');
		type(input(pages), '41');
		undoNatively(input(pages), '40');
		expect(row('pages').source).toBe('authored');

		undoNatively(input(pages), held);
		expect(row('pages').source).toBe('default');
		expect(tag(pages)?.textContent).toBe(DEFAULT_VISUAL_STRINGS.fieldDefault);
		expect(reset(pages)).toBeNull();
	});

	it('stays written where a number input’s undo comes back to the default it had written', () => {
		const target = open(answering('pages: 12'));
		const pages = field(target, 'Pages');
		type(input(pages), '40');
		undoNatively(input(pages), '12');
		expect(row('pages').source).toBe('authored');
	});
});
