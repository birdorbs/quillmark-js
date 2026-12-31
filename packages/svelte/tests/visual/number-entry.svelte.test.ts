// @vitest-environment jsdom
// A numeric field's entry grammar (NumberField): plain decimal, an optional sign, and for a
// `number` a `.` or a decimal comma, and an exponent, with its thousands grouped or not. A settled
// entry in it commits as a number and anything else as the raw string, which the boundary's
// coercion judges.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import NumberField from '$lib/visual/NumberField.svelte';
import type { ResolvedField } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { numberWithin } from '$lib/core/number';
import { quillFromYaml } from '../helpers/fixtures.js';
import { field, mountEditor, press, type, unmountAll } from '../helpers/surface.svelte.js';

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

const NUMBERS = quillFromYaml(`quill:
  name: numbers
  version: 1.0.0
  backend: typst
  description: Numbers.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      pages:
        type: integer
        default: 12
      rate: { type: number }
`);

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
			1500,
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
			'1,50',
			'1,2345',
			'-0,125',
			'0,500',
			'1234,567',
			'1,500',
			'-1,200',
			'12,345',
			'1,200.',
			'1,200e3',
			'1,200,5',
			'1.200',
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
			1.5,
			1.2345,
			-0.125,
			0.5,
			1234.567,
			1500,
			-1200,
			12345,
			1200,
			1200000,
			'1,200,5',
			1.2,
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

describe('an entry with more than its number in it', () => {
	it('drops a currency sign and spaces at its ends, and no other mark', () => {
		const { input, commits } = control(false);
		for (const entry of ['$450', '450 €', '$ 1,250.50', '£-3', '$1,200', '8%', '4$50', '$'])
			type(input, entry);
		expect(commits).toEqual([450, 450, 1250.5, -3, 1200, '8%', '4$50', '$']);
	});

	it.each([
		['8.875%', false, { plain: '8.875', extra: '%' }],
		['0%', false, { plain: '0', extra: '%' }],
		['$1,200', false, { plain: '1200', extra: ',' }],
		['1,200%', false, { plain: '1200', extra: '%' }],
		['0,500%', false, { plain: '0.500', extra: '%' }],
		['1,200,', false, { plain: '1200', extra: ',' }],
		['450,', true, { plain: '450', extra: ',' }],
		['450 USD', false, { plain: '450', extra: 'USD' }],
		['-$450', false, { plain: '-450', extra: '$' }],
		['1 200', true, { plain: '1200', extra: ' ' }],
		['(450)', true, { plain: '450' }],
		['No.5', true, { plain: '5', extra: 'No' }],
		['8.5%', true, undefined],
		['11.9', true, undefined],
		['12-14', false, undefined],
		['ten', false, undefined]
	])('%s names the number and what to leave out', (entry, integer, held) => {
		expect(numberWithin(entry, integer)).toEqual(held);
	});
});

it('draws the refusal of an entry outside the grammar on its field', () => {
	const q = NUMBERS;
	const doc = q.seedDocument();
	const { target } = mountEditor(q, doc);
	const pages = field(target, 'Pages');
	type(pages.querySelector('input')!, '1 000');
	const row = q
		.reader(doc)
		.resolve()
		.documentCard.fields.find((r: ResolvedField) => r.name === 'pages')!;
	expect(row.source).toBe('default');
	const status = () => pages.querySelector('.qm-diag-list')?.textContent?.trim() ?? '';
	expect(status()).toBe(DEFAULT_VISUAL_STRINGS.diagNumberExtra('1000', ' '));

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

/** Type `text` over what `input` holds, and stay in it. */
const typing = (input: HTMLInputElement, text: string) => {
	input.focus();
	input.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true }));
	input.value = text;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
};

it('clears a refusal as the entry reads as a number, and saves it as the field is left', () => {
	const q = NUMBERS;
	const doc = q.seedDocument();
	const faulty: string[][] = [];
	const { target } = mountEditor(q, doc, { onFieldErrors: (f) => faulty.push(f) });
	const rate = field(target, 'Rate');
	const input = rate.querySelector('input')!;
	const drawn = () => !!rate.querySelector('.qm-diag-list');
	const leave = () => {
		input.blur();
		flushSync();
	};
	const before = doc.toMarkdown();
	typing(input, '450');
	type(input, '450%');
	expect(drawn()).toBe(true);
	for (const text of ['4', '45', '45x', '450']) {
		typing(input, text);
		expect(drawn()).toBe(false);
		expect(input.value).toBe(text);
		expect(doc.toMarkdown()).toBe(before);
	}
	expect(faulty).toEqual([['document.rate'], []]);

	// Left with no number in it, it is refused again, by the blur alone where the text is the one
	// the focus found.
	typing(input, '450%');
	expect(drawn()).toBe(false);
	leave();
	expect(drawn()).toBe(true);
	expect(input.value).toBe('450%');

	typing(input, '450');
	leave();
	expect(drawn()).toBe(false);
	expect(q.reader(doc).get('rate')).toBe(450);
});

it('takes a mended entry back whole, by an undo or by Escape, and writes nothing', () => {
	const q = NUMBERS;
	const doc = q.seedDocument();
	const { target, editor } = mountEditor(q, doc);
	const pages = field(target, 'Pages');
	const input = pages.querySelector('input')!;
	const unset = input.value;
	const before = doc.toMarkdown();
	for (const back of [() => editor.undo(), () => press(input, 'Escape')]) {
		type(input, '4x');
		typing(input, '4');
		back();
		flushSync();
		input.blur();
		flushSync();
		expect(input.value).toBe(unset);
		expect(pages.querySelector('.qm-diag-list')).toBeNull();
		expect(doc.toMarkdown()).toBe(before);
	}

	type(input, '4x');
	typing(input, '4');
	input.blur();
	expect(q.reader(doc).get('pages')).toBe(4);
	editor.undo();
	flushSync();
	expect(doc.toMarkdown()).toBe(before);
});

it('draws a refusal that lands under a press once the press has clicked', async () => {
	const { target } = mountEditor(NUMBERS, NUMBERS.seedDocument());
	const pages = field(target, 'Pages');
	const list = () => pages.querySelector<HTMLElement>('.qm-diag-list')!;
	document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
	type(pages.querySelector('input')!, 'ten');
	expect(list().querySelector('.error')).not.toBeNull();
	expect(list().classList.contains('waiting')).toBe(true);
	document.body.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
	await new Promise((done) => setTimeout(done));
	flushSync();
	expect(list().classList.contains('waiting')).toBe(false);
});
