// How many of a line's columns a field's chip takes, read off its schema and never off its value.

interface Shape {
	type?: string;
	title?: string;
	shape?: string;
	example?: unknown;
	max?: number;
	values?: string[];
	variants?: unknown;
	properties?: Record<string, Shape>;
}

export type Size = 1 | 2 | 'all';

const NARROW = /^(date|number|integer|boolean)\??$/;

export function sizeOf(field: Shape): Size {
	if (field.shape || (field.max ?? 0) > 100) return 'all';
	if (NARROW.test(field.type ?? '')) return 1;
	if (field.values)
		return field.variants || field.values.some((value) => value.length > 14) ? 2 : 1;
	const says = field.example == null ? 20 : String(field.example).length;
	return says > 32 ? 'all' : says > 8 ? 2 : 1;
}

/** Every one-line field's size, under the label it wears. */
export function sizes(fields: Record<string, Shape>, found = new Map<string, Size>()) {
	for (const [key, field] of Object.entries(fields)) {
		if (field.properties) sizes(field.properties, found);
		else if (field.type !== 'array' && field.type !== 'matrix') {
			const said = key.replace(/_/g, ' ');
			found.set(field.title ?? said[0].toUpperCase() + said.slice(1), sizeOf(field));
		}
	}
	return found;
}

/** Sizes each chip, moving one up where its label or its control needs more than its columns. */
export function sizeChips(pane: HTMLElement, held: Map<string, Size>): void {
	for (const el of pane.querySelectorAll<HTMLElement>('[data-row]:not([data-row="nested"])')) {
		const line = el.parentElement!;
		const cols = Number(getComputedStyle(line).getPropertyValue('--cols')) || 0;
		if (!cols) continue;
		const label = el.querySelector('.qm-field-label')?.textContent?.trim() ?? '';
		const one = (line.clientWidth - 8 * (cols - 1)) / cols;
		const need = parseFloat(el.style.getPropertyValue('--need')) || 0;
		let size = el.querySelector('.qm-variant > .qm-object') ? 'all' : (held.get(label) ?? 2);
		if (size === 1 && need > one) size = 2;
		if (size === 2 && (cols === 2 || need > 2 * one + 8)) size = 'all';
		el.dataset.cols = String(size);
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
