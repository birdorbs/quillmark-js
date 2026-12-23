// How many of a line's columns a field's chip takes, read off its schema and never off its value,
// so a chip keeps its place while it is typed in.
import type { QuillFieldSchema, QuillSchema } from '@quillmark/wasm';
import { schemaAt } from './guide';

type Size = 1 | 2 | 'all';

const PLAIN = /^(date|number|integer|boolean)\??$/;
/** The longest `example` that still reads whole in one column, and in two. */
const ONE = 8;
const TWO = 32;

function sizeOf(field: QuillFieldSchema | undefined): Size {
	if (!field) return 2;
	const { type, shape, max, values, variants, example } = field as QuillFieldSchema & {
		shape?: string;
		max?: number;
		values?: string[];
		variants?: object;
	};
	if (shape === 'blocks' || (max ?? 0) > 100) return 'all';
	if (PLAIN.test(type)) return 1;
	if (values) return variants ? 2 : 1;
	const says =
		example == null
			? ONE + 1
			: Math.max(...String(example).split('\n').map((line) => line.length));
	return says > TWO ? 'all' : shape || says > ONE ? 2 : 1;
}

/** Sizes each chip, one up where its label or its control needs more room than its columns. In a
 *  pane of two columns a chip left alone on a line takes the line, so the edge stays straight. */
export function sizeChips(pane: HTMLElement, schema: QuillSchema): void {
	const lines = new Set<HTMLElement>();
	for (const el of pane.querySelectorAll<HTMLElement>('[data-row]:not([data-row="nested"])')) {
		const line = el.parentElement!;
		const cols = Number(getComputedStyle(line).getPropertyValue('--cols')) || 0;
		if (!cols || !line.clientWidth) continue;
		lines.add(line);
		const one = (line.clientWidth - 8 * (cols - 1)) / cols;
		const need = parseFloat(el.style.getPropertyValue('--need')) || 0;
		let size = el.querySelector('.qm-variant > .qm-object') ? 'all' : sizeOf(schemaAt(el, schema));
		if (size === 1 && need > one) size = 2;
		if (size === 2 && (cols === 2 || need > 2 * one + 8)) size = 'all';
		if (el.dataset.cols !== String(size)) el.dataset.cols = String(size);
	}
	for (const line of lines) {
		const pair = Number(getComputedStyle(line).getPropertyValue('--cols')) === 2;
		let alone: HTMLElement | undefined;
		for (const el of [...line.children, undefined] as (HTMLElement | undefined)[]) {
			if (el && 'title' in el.dataset) continue;
			if (el?.dataset.cols === '1') {
				el.toggleAttribute('data-alone', false);
				alone = alone ? undefined : el;
			} else {
				alone?.toggleAttribute('data-alone', pair);
				alone = undefined;
			}
		}
	}
}

/** Puts a card's printed `name` field where the card's own name stood, so the heading a reader
 *  edits is the one the page prints. */
export function headCards(pane: HTMLElement, name: string): void {
	for (const card of pane.querySelectorAll<HTMLElement>('.qm-card:not(.qm-main)')) {
		const rename = card.querySelector<HTMLElement>('.qm-card-rename');
		if (!rename || card.querySelector('[data-heads]')) continue;
		const field = [...card.querySelectorAll<HTMLElement>('.qm-fields > .qm-field')].find(
			(el) => el.querySelector('.qm-field-label')?.textContent?.trim() === name
		);
		if (!field) continue;
		field.dataset.heads = '';
		field.dataset.title = '';
		delete field.dataset.row;
		rename.before(field);
		rename.hidden = true;
	}
}
