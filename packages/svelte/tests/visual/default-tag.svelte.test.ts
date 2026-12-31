// @vitest-environment jsdom
// The label row. An unset field whose `default:` prints is tagged beside its label, and the tag
// describes its control. A field written over such a default holds the way back at the row's end. A
// commit is read back through `resolve`, whose rung says whether anything is written.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill, ResolvedField } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { quillFromYaml } from '../helpers/fixtures.js';
import {
	field,
	leaf,
	mountEditor,
	pick,
	press,
	trigger,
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
  document:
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
      terms:
        type: enum
        values: [net_15, net_30]
        default: net_30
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
		.documentCard.fields.find((r: ResolvedField) => r.name === name)!;
/** A document answering the given document-card lines. */
const answering = (...lines: string[]) =>
	['~~~', '$quill: standing@1.0.0', ...lines, '~~~', ''].join('\n');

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
});

describe('a field written over its default', () => {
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

	it('offers the way back once, a choice by a press on what is selected', () => {
		const target = open(answering('pages: 40', 'terms: net_15'));
		expect(reset(field(target, 'Pages'))!.dataset.qmTip).toBe(
			DEFAULT_VISUAL_STRINGS.fieldResetTo('12')
		);
		const terms = field(target, 'Terms');
		expect(reset(terms)).toBeNull();
		pick(terms, null);
		expect(row('terms').source).toBe('default');
		expect(trigger(terms).getAttribute('aria-expanded')).toBe('false');
		pick(terms, 'net_30');
		expect(row('terms').source).not.toBe('default');
	});

	it('takes a reset back on the undo chord', () => {
		const target = open(answering('pages: 40'));
		const pages = field(target, 'Pages');
		reset(pages)!.click();
		flushSync();
		press(input(pages), 'z', { ctrlKey: true });
		expect(row('pages').source).toBe('authored');
	});
});
