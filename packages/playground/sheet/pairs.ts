// Which fields share a line. A line is one field or two halves, decided by the kind of field and
// never by its value, so a field keeps its place while it is typed in.
import type { QuillSchema } from '@quillmark/wasm';
import { schemaAt } from './guide';

/** A pane this wide, in rem, has room for a line of text in half of it. */
const WIDE = 32;

function halves(el: HTMLElement, schema: QuillSchema, wide: boolean): 'short' | 'text' | undefined {
	if (!el.dataset.row || el.querySelector('.qm-variant, .qm-field-count')) return;
	if (el.dataset.box === 'short' || el.querySelector('.qm-toggle')) return 'short';
	if (el.querySelector('.qm-select')) return;
	const field = schemaAt(el, schema) as { shape?: string; ui?: { compact?: boolean } } | undefined;
	return !field?.shape && (wide || field?.ui?.compact) ? 'text' : undefined;
}

/** Marks each field that takes half a line. Neighbours that can share a line do, in reading
 *  order; one left over keeps to its half if a half is all it could ever fill, and a line of
 *  text takes the line. */
export function pairChips(pane: HTMLElement, schema: QuillSchema): void {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
	const wide = pane.clientWidth >= WIDE * rem;
	for (const grid of pane.querySelectorAll('.qm-fields, .qm-object-flat > .qm-object-grid')) {
		let first: { el: HTMLElement; kind: 'short' | 'text' } | undefined;
		const alone = () => first?.el.toggleAttribute('data-half', first.kind === 'short');
		for (const el of grid.children as HTMLCollectionOf<HTMLElement>) {
			const kind = halves(el, schema, wide);
			if (!kind) {
				alone();
				first = undefined;
				el.toggleAttribute('data-half', false);
			} else if (first) {
				first.el.toggleAttribute('data-half', true);
				el.toggleAttribute('data-half', true);
				first = undefined;
			} else first = { el, kind };
		}
		alone();
	}
}
