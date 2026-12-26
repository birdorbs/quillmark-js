// @vitest-environment jsdom
// A date field holding `today`. The render date is read off `resolve`, which reports the cell
// as the date it renders.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill, ResolvedField } from '@quillmark/wasm';
import { quillFromYaml } from '../helpers/fixtures.js';
import { field, mountEditor, press, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const QUILL_YAML = `quill:
  name: today
  version: 1.0.0
  backend: typst
  description: A date written as the render date.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      dated:
        type: date
      stamped:
        type: date
        default: today
      leap:
        type: date
        default: 2026-02-14
      logged:
        type: datetime
`;

let q: Quill;
let doc: Document;
function open(...lines: string[]): HTMLElement {
	q = quillFromYaml(QUILL_YAML);
	doc = q.parse(['~~~', '$quill: today@1.0.0', '$kind: main', ...lines, '~~~', ''].join('\n'));
	return mountEditor(q, doc).target;
}

const row = (name: string): ResolvedField =>
	q
		.reader(doc)
		.resolve()
		.main.fields.find((r: ResolvedField) => r.name === name)!;
const stored = (name: string): unknown => q.reader(doc).get(name);
const renderDate = (): string => row('stamped').value as string;

const toggle = (scope: HTMLElement): HTMLButtonElement =>
	scope.querySelector<HTMLButtonElement>('.qm-date-today')!;
const segment = (scope: HTMLElement, part: string): HTMLElement =>
	scope.querySelector<HTMLElement>(`[data-segment="${part}"]`)!;
const digits = (scope: HTMLElement): string =>
	['year', 'month', 'day'].map((p) => segment(scope, p).textContent?.trim()).join('-');

describe('a stored `today`', () => {
	it('draws the render date at the default rung with the toggle pressed', () => {
		const dated = field(open('dated: today'), 'Dated');
		expect(digits(dated)).toBe(renderDate());
		expect(dated.querySelector('.qm-date')!.hasAttribute('data-default')).toBe(true);
		expect(toggle(dated).getAttribute('aria-pressed')).toBe('true');
		expect(toggle(dated).hasAttribute('data-default')).toBe(false);
	});

	it('writes nothing as the focus crosses its segments and leaves', () => {
		const dated = field(open('dated: today'), 'Dated');
		segment(dated, 'month').focus();
		flushSync();
		segment(dated, 'day').focus();
		flushSync();
		segment(dated, 'day').blur();
		flushSync();
		expect(stored('dated')).toBe('today');
	});

	it('pressed off, writes the digits it showed', () => {
		const dated = field(open('dated: today'), 'Dated');
		toggle(dated).click();
		flushSync();
		expect(stored('dated')).toBe(renderDate());
		expect(toggle(dated).getAttribute('aria-pressed')).toBe('false');
		expect(dated.querySelector('.qm-date')!.hasAttribute('data-default')).toBe(false);
	});
});

describe('writing `today`', () => {
	it('is the toggle’s press over a fixed date', () => {
		const dated = field(open('dated: 2026-03-14'), 'Dated');
		expect(toggle(dated).getAttribute('aria-pressed')).toBe('false');
		toggle(dated).click();
		flushSync();
		expect(stored('dated')).toBe('today');
		expect(toggle(dated).getAttribute('aria-pressed')).toBe('true');
	});

	it('gives back the date it replaced when pressed off', () => {
		const dated = field(open('dated: 2026-03-14'), 'Dated');
		toggle(dated).click();
		flushSync();
		toggle(dated).click();
		flushSync();
		expect(stored('dated')).toBe('2026-03-14');
	});
});

describe('a year being typed', () => {
	it('writes nothing until its four digits stand, and leaving on fewer puts the date back', () => {
		const dated = field(open('dated: 2026-02-16'), 'Dated');
		const year = segment(dated, 'year');
		year.focus();
		flushSync();
		press(year, '1');
		expect(stored('dated')).toBe('2026-02-16');
		year.blur();
		flushSync();
		expect(digits(dated)).toBe('2026-02-16');

		const again = segment(dated, 'year');
		again.focus();
		flushSync();
		for (const key of '1999') press(again, key);
		expect(stored('dated')).toBe('1999-02-16');
	});
});

describe('a `datetime`', () => {
	it('holds no `today`: no toggle, and `T` writes nothing', () => {
		const logged = field(open(), 'Logged');
		expect(logged.querySelector('.qm-date-today')).toBeNull();
		press(segment(logged, 'month'), 't');
		expect(stored('logged')).toBeUndefined();
	});

	it('writes a segment edit as a whole datetime, to the minute', () => {
		const target = open('logged: "2026-03-04T10:30"');
		const logged = field(target, 'Logged');
		press(segment(logged, 'minute'), 'ArrowUp');
		expect(stored('logged')).toBe('2026-03-04T10:31');
		expect(target.querySelector('.qm-diag-line')).toBeNull();
	});

	it('refuses a date with no time, its digits standing until the time is typed', () => {
		const target = open();
		const logged = field(target, 'Logged');
		const type = (part: string, keys: string) => {
			segment(logged, part).focus();
			flushSync();
			for (const key of keys) press(segment(logged, part), key);
		};
		const leave = () => {
			(document.activeElement as HTMLElement).blur();
			flushSync();
		};
		type('month', '03');
		type('day', '12');
		type('year', '2027');
		leave();
		expect(digits(logged)).toBe('2027-03-12');
		expect(stored('logged')).toBeUndefined();
		expect(target.querySelector('.qm-diag-line')).not.toBeNull();

		segment(logged, 'month').focus();
		flushSync();
		leave();
		expect(digits(logged)).toBe('2027-03-12');

		type('hour', '07');
		type('minute', '30');
		leave();
		expect(stored('logged')).toBe('2027-03-12T07:30');
		expect(target.querySelector('.qm-diag-line')).toBeNull();
	});

	it('keeps the seconds a stored value carries', () => {
		const logged = field(open('logged: "2026-03-04T10:30:15"'), 'Logged');
		press(segment(logged, 'minute'), 'ArrowUp');
		expect(stored('logged')).toBe('2026-03-04T10:31:15');
	});
});

describe('a `default: today`', () => {
	it('presses the toggle at the default rung and writes nothing unasked', () => {
		const stamped = field(open(), 'Stamped');
		expect(digits(stamped)).toBe(renderDate());
		expect(toggle(stamped).getAttribute('aria-pressed')).toBe('true');
		expect(toggle(stamped).hasAttribute('data-default')).toBe(true);
		expect(row('stamped').source).toBe('default');
	});
});
