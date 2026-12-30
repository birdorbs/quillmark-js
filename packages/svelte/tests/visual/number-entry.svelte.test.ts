// @vitest-environment jsdom
// A numeric field's entry grammar (NumberField): plain decimal, an optional sign, and for a
// `number` a `.`, or a comma that can only be one, and an exponent. A settled entry in it commits
// as a number and anything else as the raw string, which the boundary's coercion judges.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import NumberField from '$lib/visual/NumberField.svelte';
import { type, unmountAll } from '../helpers/surface.svelte.js';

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
			'1,000,000',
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
			1000000,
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
			'1.234.567,5',
			'1,000.5,5',
			'12,34.5',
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
			1500.5,
			1000000,
			1234.5,
			1234567.5,
			'1,000.5,5',
			'12,34.5',
			'5-3',
			'9'.repeat(400)
		]);
	});
});
