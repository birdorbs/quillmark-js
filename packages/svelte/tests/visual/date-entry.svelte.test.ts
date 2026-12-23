// @vitest-environment jsdom
// A date's digits are kept as typed: a day its month lacks is refused with its digits standing,
// never cut to another day or spilled into the year.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { quillFromYaml } from '../helpers/fixtures.js';
import { field, mountEditor, press, unmountAll } from '../helpers/surface.svelte.js';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';

afterEach(unmountAll);

const Q = quillFromYaml(`quill:
  name: dates
  version: 1.0.0
  backend: typst
  description: Typed dates.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      due: { type: date }
      box:
        type: object
        properties:
          due: { type: date }
`);

function open(line = ''): {
	dated: HTMLElement;
	doc: Document;
	target: HTMLElement;
	hostWrites: (due: string) => void;
} {
	const doc = Q.parse(`~~~\n$quill: dates@1.0.0\n$kind: main\n${line}\n~~~\n`);
	const { target, editor } = mountEditor(Q, doc);
	const hostWrites = (due: string) => {
		Q.writer(doc).set('due', due);
		editor.refresh();
		flushSync();
	};
	return { dated: field(target, line.startsWith('box') ? 'Box' : 'Due'), doc, target, hostWrites };
}
const segment = (scope: HTMLElement, part: string): HTMLElement =>
	scope.querySelector<HTMLElement>(`[data-segment="${part}"]`)!;
const drawn = (scope: HTMLElement): string =>
	['month', 'day', 'year'].map((part) => segment(scope, part).textContent!.trim()).join('/');
function typeDate(scope: HTMLElement, digits: string): void {
	segment(scope, 'month').focus();
	flushSync();
	for (const digit of digits) press(document.activeElement as HTMLElement, digit);
}
function leave(): void {
	(document.activeElement as HTMLElement).blur();
	flushSync();
}
const said = (scope: HTMLElement): string | undefined =>
	scope.querySelector('.qm-diag-list')?.textContent?.trim();
const REFUSED = DEFAULT_VISUAL_STRINGS.diagFormatViolation('date');

describe('a day its month lacks', () => {
	it.each([
		['02312026', '02/31/2026'],
		['02302026', '02/30/2026'],
		['04312026', '04/31/2026'],
		['02292026', '02/29/2026']
	])('%s stands as typed, refused, over the date held before', (digits, shown) => {
		const { dated, doc } = open('due: 2025-12-25');
		typeDate(dated, digits);
		expect(drawn(dated)).toBe(shown);
		leave();
		expect(drawn(dated)).toBe(shown);
		expect(said(dated)).toBe(REFUSED);
		expect(doc.getStored('due')).toBe('2025-12-25');
	});

	it('stands in an unset field, and leaves it unset', () => {
		const { dated, doc } = open();
		typeDate(dated, '02312026');
		leave();
		expect(drawn(dated)).toBe('02/31/2026');
		expect(said(dated)).toBe(REFUSED);
		expect(doc.getStored('due')).toBeUndefined();
	});

	it('stands in an object’s cell, whose field keeps it as its draft', () => {
		const { dated, doc } = open('box: { due: 2025-12-25 }');
		typeDate(dated, '04312026');
		leave();
		expect(drawn(dated)).toBe('04/31/2026');
		expect(said(dated)).toBe(REFUSED);
		expect(dated.querySelector('.qm-date-unread')).toBeNull();
		typeDate(dated, '05');
		leave();
		expect(said(dated)).toBeUndefined();
		expect(doc.getStored('box')).toEqual({ due: '2026-05-31' });
	});

	it('is mended by its month, its day or its year', () => {
		const { dated, doc } = open();
		typeDate(dated, '04312026');
		leave();
		typeDate(dated, '05');
		expect(doc.getStored('due')).toBe('2026-05-31');
		expect(said(dated)).toBeUndefined();
		typeDate(dated, '04');
		leave();
		expect(drawn(dated)).toBe('04/31/2026');
		expect(said(dated)).toBe(REFUSED);
		segment(dated, 'day').focus();
		flushSync();
		press(segment(dated, 'day'), '3');
		press(segment(dated, 'day'), '0');
		leave();
		expect(doc.getStored('due')).toBe('2026-04-30');
		expect(said(dated)).toBeUndefined();
	});

	it('stands over the leap day held before', () => {
		const { dated, doc } = open('due: 2028-02-29');
		segment(dated, 'year').focus();
		flushSync();
		for (const digit of '2027') press(segment(dated, 'year'), digit);
		leave();
		expect(drawn(dated)).toBe('02/29/2027');
		expect(said(dated)).toBe(REFUSED);
		expect(doc.getStored('due')).toBe('2028-02-29');
	});

	it('emptied, puts the stored date back', () => {
		const { dated, doc } = open('due: 2025-12-25');
		typeDate(dated, '04312026');
		leave();
		segment(dated, 'day').focus();
		flushSync();
		press(segment(dated, 'day'), 'Backspace');
		leave();
		expect(drawn(dated)).toBe('12/25/2025');
		expect(said(dated)).toBeUndefined();
		expect(doc.getStored('due')).toBe('2025-12-25');
	});
});

describe('a date another writer stores while one is typed', () => {
	it('stands once the focus leaves, with the typed day dropped', () => {
		const { dated, doc, hostWrites } = open('due: 2025-12-25');
		typeDate(dated, '0431');
		expect(drawn(dated)).toBe('04/31/2025');
		hostWrites('2026-01-01');
		expect(drawn(dated)).toBe('01/01/2026');
		leave();
		expect(drawn(dated)).toBe('01/01/2026');
		expect(said(dated)).toBeUndefined();
		expect(doc.getStored('due')).toBe('2026-01-01');
	});

	it('is the one put back under a day typed after it, refused in its month', () => {
		const { dated, doc, hostWrites } = open('due: 2025-12-25');
		typeDate(dated, '04');
		hostWrites('2026-02-10');
		segment(dated, 'day').focus();
		flushSync();
		for (const digit of '31') press(document.activeElement as HTMLElement, digit);
		leave();
		expect(drawn(dated)).toBe('02/31/2026');
		expect(said(dated)).toBe(REFUSED);
		expect(doc.getStored('due')).toBe('2026-02-10');
	});

	it('takes the place of a refused one being mended', () => {
		const { dated, doc, hostWrites } = open('due: 2025-12-25');
		typeDate(dated, '04312026');
		leave();
		segment(dated, 'day').focus();
		flushSync();
		hostWrites('2026-01-01');
		leave();
		expect(drawn(dated)).toBe('01/01/2026');
		expect(said(dated)).toBeUndefined();
		expect(doc.getStored('due')).toBe('2026-01-01');
	});
});

describe('a day its month has', () => {
	it.each([
		['02292028', '2028-02-29'],
		['12312026', '2026-12-31'],
		['04302026', '2026-04-30'],
		['06032026', '2026-06-03'],
		['11302026', '2026-11-30']
	])('%s is saved as typed', (digits, saved) => {
		const { dated, doc } = open();
		typeDate(dated, digits);
		leave();
		expect(doc.getStored('due')).toBe(saved);
		expect(said(dated)).toBeUndefined();
	});

	it('keeps one digit, February’s 3 included', () => {
		const { dated, doc } = open('due: 2026-02-14');
		segment(dated, 'day').focus();
		flushSync();
		press(segment(dated, 'day'), '3');
		leave();
		expect(doc.getStored('due')).toBe('2026-02-03');
		expect(drawn(dated)).toBe('02/03/2026');
	});
});
