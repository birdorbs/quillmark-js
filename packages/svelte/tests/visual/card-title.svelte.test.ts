// @vitest-environment jsdom
// What names a card: its rename, else its kind’s `title`, else its own first short text cell,
// else the humanized kind.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { fieldValues, fieldTitle } from '$lib/visual/structure';
import {
	field,
	mountEditor,
	openField,
	press,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';
import { cut, example, literal } from '../helpers/fixtures.js';

const q = cut(['title', 'authors'], ['section', 'note', 'figure']);

afterEach(unmountAll);

const cards = (target: HTMLElement) => [
	...target.querySelectorAll<HTMLElement>('.qm-card:not(.qm-main)')
];
const header = (card: HTMLElement) =>
	card.querySelector<HTMLInputElement>('.qm-card-header .qm-card-title')!;
/** The first card of `kind`, by the document's own order. */
const cardOf = (target: HTMLElement, kinds: string[], kind: string) =>
	cards(target)[kinds.indexOf(kind)];

describe('the card header', () => {
	it('names an untitled kind’s card by its heading, and a titled kind’s by the title', () => {
		const doc = example(q);
		const kinds = doc.cards.map((c) => c.kind);
		const mounted = mountEditor(q, doc);
		const { target } = mounted;

		expect(q.schema.section.title).toBeUndefined();
		const heading = literal(fieldValues(doc.cards[kinds.indexOf('section')].payloadItems).heading);
		expect(heading).toBeTruthy();
		expect(header(cardOf(target, kinds, 'section')).placeholder).toBe(heading);

		const figure = q.schema.figure.title;
		expect(figure).toBeTruthy();
		expect(header(cardOf(target, kinds, 'figure')).placeholder).toBe(figure);
	});
});

describe('a title field', () => {
	const mount = (titleFields: Record<string, string>) => {
		return { q, ...mountEditor(q, example(q), { titleFields }) };
	};

	it('stands as the card’s heading, out of its section, and names the card as it is typed', () => {
		const { q, target } = mount({ section: 'heading' });
		const label = fieldTitle('heading', q.schema.section.fields.heading);
		const card = target.querySelector<HTMLElement>('[data-qm-card="section"]')!;
		const title = field(card, label);
		expect(title.closest('.qm-card-header')).not.toBeNull();
		expect(card.querySelectorAll('.qm-card-title')).toHaveLength(0);
		expect(
			[...card.querySelectorAll('.qm-groups .qm-field-label')].map((l) => l.textContent?.trim())
		).not.toContain(label);

		typeLeaf(title, 'Methods');
		expect(card.getAttribute('aria-label')).toBe('Methods');
	});
});

/** Type `value` into a focused title a keystroke at a time, as the input events land. */
function rename(title: HTMLInputElement, value: string): void {
	title.focus();
	for (let n = 1; n <= value.length; n++) {
		title.value = value.slice(0, n);
		title.dispatchEvent(new Event('input', { bubbles: true }));
	}
	flushSync();
}
const stored = (doc: Document, at: number) =>
	(doc.card(at).ext?.editor as { title?: string } | undefined)?.title;

// The rename is one edit to the document, not one per keystroke: a host autosaving on a
// structure change saves once.
describe('a card rename', () => {
	it('writes once, on blur', () => {
		const doc = example(q);
		const { target, changes } = mountEditor(q, doc);
		const title = header(cards(target)[0]);

		rename(title, 'Methods');
		expect(changes).toHaveLength(0);
		expect(stored(doc, 0)).toBeUndefined();

		title.blur();
		flushSync();
		expect(changes).toEqual([{ source: 'structure', cardId: 'c0', path: 'cards.section[0]' }]);
		expect(stored(doc, 0)).toBe('Methods');
	});

	it('writes on Enter, and Escape restores the title without writing', () => {
		const doc = example(q);
		const { target, changes } = mountEditor(q, doc);
		const title = header(cards(target)[0]);

		rename(title, 'Methods');
		press(title, 'Enter');
		expect(stored(doc, 0)).toBe('Methods');
		expect(changes).toHaveLength(1);

		rename(title, 'Results');
		press(title, 'Escape');
		expect(document.activeElement).not.toBe(title);
		expect(title.value).toBe('Methods');
		expect(stored(doc, 0)).toBe('Methods');
		expect(changes).toHaveLength(1);
	});

	it('holds the edit across a change elsewhere, which re-derives the card', () => {
		const doc = example(q);
		const { target, changes } = mountEditor(q, doc);
		const section = cards(target)[0];
		const title = header(section);

		rename(title, 'Draft');
		// A form control's commit is the lane that re-derives: the `numbered` switch.
		openField(section, q.schema.section, 'numbered')
			.querySelector<HTMLElement>('[role="switch"]')!
			.click();
		flushSync();
		expect(changes.map((c) => c.source)).toEqual(['field']);
		expect(title.value).toBe('Draft');

		title.blur();
		flushSync();
		expect(stored(doc, 0)).toBe('Draft');
	});
});

// A kind named by a one-line prose field: that lane commits without a re-derive, so the
// header follows the leaf's own commit. On its own quill, with one field and nothing
// else to re-derive it.
