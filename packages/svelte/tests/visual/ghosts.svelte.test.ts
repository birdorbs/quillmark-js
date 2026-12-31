// @vitest-environment jsdom
// What an empty field shows. A default that prints is the value an unset control holds, and an
// edit takes it; an optional cell ghosts `strings.optionalGhost`. A commit is read back through
// `resolve`, whose rung says whether anything was written.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill, ResolvedField } from '@quillmark/wasm';
import type { BodyPlaceholderContext } from '$lib/visual/structure';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { quillFromYaml } from '../helpers/fixtures.js';
import {
	field,
	leaf,
	leafText,
	mountEditor,
	press,
	type,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const OPTIONAL = DEFAULT_VISUAL_STRINGS.optionalGhost;

const QUILL_YAML = `quill:
  name: ghosts
  version: 1.0.0
  backend: typst
  description: One cell of each ghost the editor draws.
typst:
  plate_file: plate.typ
schema:
  document:
    body:
    fields:
      heading:
        type: text
      lead:
        type: richtext
      kept:
        type: text
        default: Kept
      motto:
        type: richtext
        default: "*Always* be testing."
      signed_for:
        type: text
        default: ""
      skippable:
        type: text
        default: ""
      size:
        type: integer?
      pages:
        type: integer
        default: 12
      tone:
        type: enum
        values: [low, high]
        default: high
      marking:
        type: enum
        values: [low, high]
        default: ""
        ui:
          blank_title: (no marking)
      dated:
        type: date
        default: 2026-01-15
      ref:
        type: text?
      level:
        type: enum?
        values: [low, high]
      flag:
        type: boolean?
      notify:
        type: boolean
        default: true
      aside:
        type: text?
      remark:
        type: richtext?
        shape: blocks
      lines:
        type: array
        items:
          type: text
        default:
          - First line
      tags:
        type: array
        items:
          type: text
        default: [alpha, beta]
      contact:
        type: object
        properties:
          name:
            type: text
          note:
            type: text
          motto:
            type: richtext
            default: "*Always* be testing."
          desk:
            type: text
            default: B-12
          phone:
            type: text?
      crew:
        type: array
        items:
          type: object
          properties:
            who:
              type: text
            tag:
              type: text
              default: T
        default:
          - who: Pam
            tag: X
        ui:
          layout: table
  entry:
    body:
      description: What the entry records.
    fields:
      label:
        type: text
`;

let q: Quill;
let doc: Document;
/** A seed, every field unset and every body empty, or the document `md` spells. */
function open(extra: Record<string, unknown> = {}, md?: string): HTMLElement {
	q = quillFromYaml(QUILL_YAML);
	doc = md == null ? q.seedDocument() : q.parse(md);
	return mountEditor(q, doc, extra).target;
}

/** A document-card field's resolved row: its value and the rung that supplied it. */
const row = (name: string): ResolvedField =>
	q
		.reader(doc)
		.resolve()
		.documentCard.fields.find((r: ResolvedField) => r.name === name)!;

/** A document answering the given document-card lines. */
const answering = (...lines: string[]) =>
	['~~~', '$quill: ghosts@1.0.0', ...lines, '~~~', ''].join('\n');

const input = (scope: HTMLElement): HTMLInputElement => scope.querySelector('input')!;
/** The decorated empty paragraph of the prose leaf inside `scope`. */
const leafGhost = (scope: HTMLElement): HTMLElement | null =>
	scope.querySelector<HTMLElement>('.ProseMirror .qm-prose-placeholder');
/** A subform's cell, by the property it draws. */
const cell = (scope: HTMLElement, key: string): HTMLElement =>
	scope.querySelector<HTMLElement>(`[data-qm-prop="${key}"]`)!;

describe('a default that prints', () => {
	it('is taken whole by the first edit, and the rung goes with it', () => {
		const target = open();
		const kept = field(target, 'Kept');
		typeLeaf(kept, 'Kept!');
		expect(row('kept')).toMatchObject({ source: 'authored', value: { text: 'Kept!' } });
		expect(leaf(kept).hasAttribute('data-default')).toBe(false);

		// A keystroke typed and removed pins the default as authored.
		typeLeaf(kept, 'Kept');
		expect(row('kept')).toMatchObject({ source: 'authored', value: { text: 'Kept' } });
	});

	it('emptied, writes the empty answer, whether or not a default prints or was written over', () => {
		const target = open();
		const kept = field(target, 'Kept');
		typeLeaf(kept, '');
		expect(row('kept')).toMatchObject({ source: 'authored', value: { text: '' } });
		expect(leafText(kept)).toBe('');
		expect(leafGhost(kept)).toBeNull();

		typeLeaf(kept, 'Kept!');
		typeLeaf(kept, '');
		expect(row('kept')).toMatchObject({ source: 'authored', value: { text: '' } });
		expect(leaf(kept).hasAttribute('data-default')).toBe(false);

		const heading = field(target, 'Heading');
		typeLeaf(heading, 'x');
		typeLeaf(heading, '');
		expect(row('heading')).toMatchObject({ source: 'authored', value: { text: '' } });
		expect(leafGhost(heading)).toBeNull();
	});

	it('holds a number as its text, and a blank entry takes the default back', () => {
		const target = open();
		const pages = input(field(target, 'Pages'));
		expect(pages.value).toBe('12');
		expect(pages.hasAttribute('data-default')).toBe(true);

		type(pages, '');
		expect(row('pages').source).toBe('default');
		expect(pages.value).toBe('12');

		type(pages, '14');
		expect(row('pages')).toMatchObject({ source: 'authored', value: 14 });
		expect(pages.hasAttribute('data-default')).toBe(false);
	});

	/** The date field's segments, by part. */
	const segment = (target: HTMLElement, part: string): HTMLElement =>
		field(target, 'Dated').querySelector<HTMLElement>(`[data-segment="${part}"]`)!;

	/** Each date segment's rung, year to day. */
	const rungs = (target: HTMLElement): (string | undefined)[] =>
		['year', 'month', 'day'].map((part) => segment(target, part).dataset.ghosted);

	it('writes the blank as the last segment of a date empties, under the focus', () => {
		const target = open({}, answering('dated: 2026-11-14'));
		for (const [part, presses] of [
			['month', 2],
			['day', 2],
			['year', 3]
		] as const) {
			const seg = segment(target, part);
			seg.focus();
			flushSync();
			for (let i = 0; i < presses; i++) press(seg, 'Backspace');
		}
		expect(q.reader(doc).get('dated')).toBe('2026-01-14');

		press(segment(target, 'year'), 'Backspace');
		// Blank over the default, which an unset would have printed.
		expect(row('dated')).toMatchObject({ source: 'authored', value: '' });
		expect(rungs(target)).toEqual(['hint', 'hint', 'hint']);

		segment(target, 'year').blur();
		flushSync();
		expect(row('dated')).toMatchObject({ source: 'authored', value: '' });
		expect(rungs(target)).toEqual(['hint', 'hint', 'hint']);
	});
});

describe('an array’s default', () => {
	it('is taken whole by the add chip and by a remove, down to the empty answer', () => {
		const target = open();
		const lines = field(target, 'Lines');
		lines.querySelector<HTMLButtonElement>('.qm-add-el')!.click();
		flushSync();
		typeLeaf([...lines.querySelectorAll<HTMLElement>('.ProseMirror')].at(-1)!, 'Second line');
		expect(q.reader(doc).get('lines')).toEqual(['First line', 'Second line']);

		const tags = field(target, 'Tags');
		for (const _ of [0, 1]) {
			tags.querySelector<HTMLButtonElement>('.qm-remove')!.click();
			flushSync();
		}
		expect(row('tags')).toMatchObject({ source: 'authored', value: [] });
	});
});

describe('an optional cell', () => {
	it('returns to unanswered when its prose leaf is emptied, and ghosts `None` again', () => {
		const target = open();
		for (const [label, name] of [
			['Ref', 'ref'],
			['Remark', 'remark']
		]) {
			const scope = field(target, label);
			typeLeaf(scope, 'x');
			expect(doc.getStored(name)).not.toBeUndefined();
			typeLeaf(scope, '');
			expect(doc.getStored(name)).toBeUndefined();
			expect(row(name).source).not.toBe('authored');
			expect(leafGhost(scope)?.dataset.placeholder).toBe(OPTIONAL);
		}
	});

	it('drops a subform cell’s key when its prose leaf is emptied', () => {
		const target = open();
		const phone = cell(field(target, 'Contact'), 'phone');
		typeLeaf(phone, '555');
		expect(q.reader(doc).get('contact')).toEqual({ phone: '555' });
		typeLeaf(phone, '');
		expect(q.reader(doc).get('contact')).toEqual({});
		expect(leafGhost(phone)?.dataset.placeholder).toBe(OPTIONAL);

		// A required cell emptied keeps its key, holding the empty answer.
		const name = cell(field(target, 'Contact'), 'name');
		typeLeaf(name, 'Pam');
		typeLeaf(name, '');
		expect(q.reader(doc).get('contact')).toEqual({ name: '' });
	});

	it('draws an unset `boolean?` as a third state, and a press answers it', () => {
		const target = open();
		const flag = field(target, 'Flag');
		const toggle = flag.querySelector<HTMLElement>('.qm-toggle')!;
		expect(toggle.getAttribute('role')).toBe('checkbox');
		expect(toggle.getAttribute('aria-checked')).toBe('mixed');
		expect(flag.querySelector('.qm-toggle-wrap')!.hasAttribute('data-unset')).toBe(true);
		expect(flag.querySelector('.qm-toggle-none')?.textContent).toBe(
			DEFAULT_VISUAL_STRINGS.optionalGhost
		);

		toggle.click();
		flushSync();
		expect(toggle.getAttribute('aria-checked')).toBe('true');
		expect(flag.querySelector('.qm-toggle-wrap')!.hasAttribute('data-unset')).toBe(false);
		expect(flag.querySelector('.qm-toggle-none')).toBeNull();
	});
});

describe('the empty body', () => {
	const bodies = (target: HTMLElement): string[] =>
		[...target.querySelectorAll<HTMLElement>('.qm-body-leaf [data-placeholder]')].map(
			(el) => el.dataset.placeholder ?? ''
		);

	it('ghosts the consumer’s wording, asked per card', () => {
		const seen: BodyPlaceholderContext[] = [];
		const bodyPlaceholder = (ctx: BodyPlaceholderContext) => {
			seen.push(ctx);
			return `Write ${ctx.cardId}…`;
		};
		const entry = '# entry ::\n';
		const target = open({ strings: { bodyPlaceholder } }, `${answering()}\n${entry}\n${entry}`);
		// The hook carries each card and keeps nothing between asks, so two cards of one
		// kind can read two ways.
		expect(bodies(target)).toEqual(['Write document…', 'Write c0…', 'Write c1…']);
		// The document card is asked, naming itself.
		expect(seen.some((s) => s.cardId === 'document' && s.kind === 'document' && s.isDocument)).toBe(
			true
		);
	});

	it('invites again once a written one is cleared', () => {
		const target = open();
		const before = bodies(target);
		const body = target.querySelector<HTMLElement>('.qm-body-leaf')!;
		typeLeaf(body, 'Dear Ms. Ligature,');
		expect(bodies(target)).not.toEqual(before);
		typeLeaf(body, '');
		expect(bodies(target)).toEqual(before);
	});
});
