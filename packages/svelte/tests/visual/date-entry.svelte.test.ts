// @vitest-environment jsdom
// A date's digits are kept as typed: a day its month lacks is refused with its digits standing,
// never cut to another day or spilled into the year.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { readDate } from '$lib/core/date';
import { quillFromYaml } from '../helpers/fixtures.js';
import { field, mountEditor, paste, press, settle, unmountAll } from '../helpers/surface.svelte.js';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import type { VisualEditorProps } from '$lib/visual/props';

afterEach(unmountAll);

const Q = quillFromYaml(`quill:
  name: dates
  version: 1.0.0
  backend: typst
  description: Typed dates.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      due: { type: date }
      starts: { type: datetime }
      box:
        type: object
        properties:
          due: { type: date }
`);

function open(
	line = '',
	props: Partial<VisualEditorProps> = {}
): {
	dated: HTMLElement;
	doc: Document;
	target: HTMLElement;
	hostWrites: (due: string) => void;
} {
	const doc = Q.parse(`~~~\n$quill: dates@1.0.0\n${line}\n~~~\n`);
	const { target, editor } = mountEditor(Q, doc, props);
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
const REFUSED = DEFAULT_VISUAL_STRINGS.diagNoSuchDate;

describe('a day its month lacks', () => {
	it.each([
		['02312026', '02/31/2026'],
		['02292026', '02/29/2026']
	])('%s stands as typed, refused, over the date held before', (digits, shown) => {
		const { dated, doc } = open('due: 2025-12-25');
		typeDate(dated, digits);
		leave();
		expect(drawn(dated)).toBe(shown);
		expect(said(dated)).toBe(REFUSED);
		expect(doc.getStored('due')).toBe('2025-12-25');
	});

	it('is worded in a record’s cell as in a field', () => {
		const { dated } = open('box: { due: 2025-12-25 }');
		typeDate(dated, '02312026');
		leave();
		expect(said(dated)).toBe(REFUSED);
	});

	it('is told to the host, whose page prints the date before it, until it is mended', () => {
		const reports: string[][] = [];
		const { dated } = open('due: 2025-12-25', { onFieldErrors: (fields) => reports.push(fields) });
		typeDate(dated, '02312026');
		leave();
		expect(reports).toEqual([['document.due']]);
		typeDate(dated, '03');
		leave();
		expect(reports).toEqual([['document.due'], []]);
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
});

describe('a day its month has', () => {
	it.each([
		['02292028', '2028-02-29'],
		['06032026', '2026-06-03']
	])('%s is saved as typed', (digits, saved) => {
		const { dated, doc } = open();
		typeDate(dated, digits);
		leave();
		expect(doc.getStored('due')).toBe(saved);
		expect(said(dated)).toBeUndefined();
	});
});

describe('a year of two digits', () => {
	it.each([
		['', '030327', '2027-03-03', '03/03/2027'],
		['due: 2025-12-25', '030327', '2027-03-03', '03/03/2027'],
		['due: 2025-12-25', '022928', '2028-02-29', '02/29/2028'],
		['', '030300', '2000-03-03', '03/03/2000']
	])('over "%s", %s is saved as %s', (line, digits, saved, shown) => {
		const { dated, doc } = open(line);
		typeDate(dated, digits);
		expect(doc.getStored('due') ?? '').not.toBe(saved);
		leave();
		expect(doc.getStored('due')).toBe(saved);
		expect(drawn(dated)).toBe(shown);
		expect(said(dated)).toBeUndefined();
	});
});

describe('a pasted date', () => {
	it('fills the whole field from any segment, and one that is no date leaves it be', () => {
		const { dated, doc } = open('due: 2025-12-25');
		segment(dated, 'day').focus();
		flushSync();
		for (const text of ['Q3', '2/31/2028']) paste(segment(dated, 'day'), text);
		expect(doc.getStored('due')).toBe('2025-12-25');
		paste(segment(dated, 'day'), ' 4/9/2028\n');
		leave();
		expect(drawn(dated)).toBe('04/09/2028');
		expect(doc.getStored('due')).toBe('2028-04-09');
	});

	it('drops the time pasted with it', () => {
		const { dated, doc } = open('due: 2025-12-25');
		paste(segment(dated, 'day'), '4/9/2028 3:00 PM');
		expect(doc.getStored('due')).toBe('2028-04-09');
		expect(said(dated)).toBeUndefined();
	});

	it.each([
		['', '4/9/2028 3:00 PM', '2028-04-09T15:00'],
		['starts: 2025-12-25T08:30', '2028-04-09 15:00', '2028-04-09T15:00'],
		['starts: 2025-12-25T08:30', '2028-04-09T15:00:20', '2028-04-09T15:00:20'],
		['starts: 2025-12-25T08:30', '09.04.2028', '2028-04-09T08:30'],
		['starts: 2025-12-25T08:30', '2028-04-09T15:00Z', '2025-12-25T08:30'],
		['starts: 2025-12-25T08:30', '2/31/2028 3:00 PM', '2025-12-25T08:30'],
		['', '4/9/2028', undefined]
	])('in a `datetime` holding "%s", %s leaves %s', (line, text, stored) => {
		const { target, doc } = open(line);
		paste(segment(field(target, 'Starts'), 'day'), text);
		expect(doc.getStored('starts')).toBe(stored);
	});

	const US = ['month', 'day', 'year'] as const;
	const DAY_FIRST = ['day', 'month', 'year'] as const;
	it.each([
		['2028-04-09', US, '2028-04-09'],
		['4/9/28', US, '2028-04-09'],
		['4/9/2028', DAY_FIRST, '2028-09-04'],
		['09.04.2028', US, '2028-04-09'],
		['09.04.2028', DAY_FIRST, '2028-04-09'],
		['2028.04.09', US, '2028-04-09'],
		['April 9, 2028.', US, '2028-04-09'],
		['4/9/2028 3:00 PM', US, '2028-04-09T15:00'],
		['4/9/2028, 12:05:09\u202fam', US, '2028-04-09T00:05:09'],
		['April 9, 2028 at 3 p.m.', US, '2028-04-09T15:00'],
		['2028-04-09 15:00', US, '2028-04-09T15:00'],
		['2028-04-09T15:00', US, '2028-04-09T15:00'],
		['2028-04-09T15:00:00+02:00', US, '2028-04-09T15:00:00+02:00'],
		['April 9, 2028', US, '2028-04-09'],
		['Sun, Sept. 9th 2028', US, '2028-09-09'],
		['9 Apr 2028', US, '2028-04-09'],
		['9-Apr-2028', US, '2028-04-09'],
		['13/9/2028', US, undefined],
		['4/9/028', US, undefined],
		['April 2028', US, undefined],
		['Room 9, 2028', US, undefined],
		['04.13.2028', US, undefined],
		['April 9, 2028..', US, undefined],
		['4/9/2028 3', US, undefined],
		['4/9/2028 25:00', US, undefined],
		['4/9/2028 13:00 PM', US, undefined],
		['4/9/2028 3:60 PM', US, undefined],
		['4/9/2028 3:00 PM sharp', US, undefined],
		['Room 9 3:00 PM', US, undefined],
		['3:00 PM', US, undefined]
	])('%s, with %j the order drawn, is %s', (text, order, read) => {
		expect(readDate(text, order)).toBe(read);
	});
});

describe('undo in a date', () => {
	it.each(['', 'due: 2025-12-25'])(
		'takes a written date off the screen too, over "%s"',
		async (line) => {
			const { target, dated, doc } = open(line);
			const [was, stored] = [drawn(dated), doc.getStored('due')];
			typeDate(dated, '02032026');
			flushSync();
			expect(doc.getStored('due')).toBe('2026-02-03');
			for (let n = 0; n < 8 && doc.getStored('due') !== stored; n++) {
				press(document.activeElement as HTMLElement, 'z', { ctrlKey: true, cancelable: true });
				await settle();
			}
			expect(doc.getStored('due')).toBe(stored);
			expect(drawn(dated)).toBe(was);
			expect(target.contains(document.activeElement)).toBe(true);
		}
	);

	it('takes back a date half typed before anything written', async () => {
		const { dated, doc } = open();
		const was = drawn(dated);
		typeDate(dated, '0203');
		expect(drawn(dated)).not.toBe(was);
		press(document.activeElement as HTMLElement, 'z', { ctrlKey: true, cancelable: true });
		await settle();
		expect(drawn(dated)).toBe(was);
		expect(doc.getStored('due')).toBeUndefined();
	});
});
