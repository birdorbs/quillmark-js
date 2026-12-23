// @vitest-environment jsdom
// A numeric field's entry grammar (NumberField): plain decimal, an optional sign and
// digits and for a `number` a `.`, or a comma that can only be one, and an exponent.
// Every character lands. A settled entry in it commits as a number and anything else as the raw string, the
// boundary's coercion being the judge of that, so the control is mounted on its own and
// its commit read off the callback; one entry is driven through the editor to its
// refusal on the field.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { ResolvedField } from '@quillmark/wasm';
import NumberField from '$lib/visual/NumberField.svelte';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { quillFromYaml } from '../helpers/fixtures.js';
import { field, mountEditor, type, unmountAll } from '../helpers/surface.svelte.js';

const mounted: (() => void)[] = [];
afterEach(() => {
	for (const off of mounted.splice(0)) off();
	unmountAll();
});

/** A bare control, over an empty value unless given one, its commits collected in order. */
function control(integer: boolean, held: { value?: number; fallback?: string } = {}) {
	const target = document.createElement('div');
	document.body.appendChild(target);
	const commits: unknown[] = [];
	const app = mount(NumberField, {
		target,
		props: { value: undefined, ...held, integer, label: 'n', onCommit: (v) => commits.push(v) }
	});
	flushSync();
	mounted.push(() => {
		void unmount(app);
		target.remove();
	});
	return { input: target.querySelector('input')!, commits };
}

/** Offer `data` over the selection `[from, to)` as the browser does, landing it unless
 *  the control cancels. True when it landed as offered. */
function offer(
	el: HTMLInputElement,
	data: string,
	from = el.value.length,
	to = from,
	inputType = 'insertText'
): boolean {
	el.setSelectionRange(from, to);
	const e = new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true });
	if (!el.dispatchEvent(e)) return false;
	el.setRangeText(data, from, to, 'end');
	el.dispatchEvent(new InputEvent('input', { inputType, data, bubbles: true }));
	flushSync();
	return true;
}

describe('a keystroke', () => {
	it.each([true, false])('lands whatever it is, integer %s', (integer) => {
		const { input } = control(integer);
		const typed = '-1,5 0.x3';
		for (const ch of typed) expect(offer(input, ch), ch).toBe(true);
		expect(input.value).toBe(typed);
	});
});

describe('Escape', () => {
	const escape = (el: HTMLInputElement): boolean =>
		el.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
		);
	const leave = (el: HTMLInputElement) => el.dispatchEvent(new Event('change', { bubbles: true }));

	it('takes a pending entry back to the value, and the leave after it commits nothing', () => {
		const { input, commits } = control(true, { value: 3 });
		offer(input, '4');
		expect(escape(input)).toBe(false);
		expect(input.value).toBe('3');
		leave(input);
		expect(commits).toEqual([]);
		// Nothing pending: the key is not the field's.
		expect(escape(input)).toBe(true);
		offer(input, '5');
		leave(input);
		expect(commits).toEqual([35]);
	});

	it('takes an entry over a default back to the default, which stays unwritten', () => {
		const { input, commits } = control(true, { fallback: '12' });
		offer(input, '0');
		escape(input);
		expect(input.value).toBe('12');
		leave(input);
		expect(commits).toEqual([]);
	});
});

describe('a settled entry', () => {
	const settle = (integer: boolean, entries: string[]) => {
		const { input, commits } = control(integer);
		for (const entry of entries) type(input, entry);
		return commits;
	};

	it('commits an integer in the grammar as a number, and any other entry as itself', () => {
		const entries = [
			'+07',
			' 12 ',
			'0x1F',
			'Infinity',
			'1e3',
			'11.9',
			'1.000',
			'1,500',
			'2.5',
			'1 500',
			'-',
			''
		];
		expect(settle(true, entries)).toEqual([
			7,
			12,
			'0x1F',
			'Infinity',
			'1e3',
			'11.9',
			'1.000',
			'1,500',
			'2.5',
			'1 500',
			'-',
			undefined
		]);
	});

	it('commits a number in the grammar as a number, and any other entry as itself', () => {
		const entries = [
			'11.5',
			'.5',
			'5.',
			'-2.25',
			'1e-7',
			'Infinity',
			'1.000.0',
			'.',
			'1,5',
			'-0,125',
			'1234,567',
			'1,500',
			'1,500.50',
			'1,000,000',
			'1.234,5',
			'5-3',
			'9'.repeat(400)
		];
		expect(settle(false, entries)).toEqual([
			11.5,
			0.5,
			5,
			-2.25,
			1e-7,
			'Infinity',
			'1.000.0',
			'.',
			1.5,
			-0.125,
			1234.567,
			'1,500',
			'1,500.50',
			'1,000,000',
			'1.234,5',
			'5-3',
			'9'.repeat(400)
		]);
	});
});

it('draws the refusal of an entry outside the grammar on its field', () => {
	const q = quillFromYaml(`quill:
  name: numbers
  version: 1.0.0
  backend: typst
  description: One integer.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      pages:
        type: integer
        default: 12
`);
	const doc = q.seedDocument();
	const { target } = mountEditor(q, doc);
	const pages = field(target, 'Pages');
	type(pages.querySelector('input')!, '1,000');
	const row = q
		.reader(doc)
		.resolve()
		.main.fields.find((r: ResolvedField) => r.name === 'pages')!;
	expect(row.source).toBe('default');
	const status = () => pages.querySelector('.qm-diag-list')?.textContent?.trim() ?? '';
	expect(status()).toBe(DEFAULT_VISUAL_STRINGS.diagTypeMismatch('integer'));

	// Escape takes the refused entry back, and the refusal with it, writing nothing.
	const input = pages.querySelector('input')!;
	input.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
	);
	flushSync();
	expect(input.value).toBe('12');
	expect(status()).toBe('');
	expect(q.reader(doc).get('pages')).toBeUndefined();
});
