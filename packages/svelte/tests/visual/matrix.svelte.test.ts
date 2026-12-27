// @vitest-environment jsdom
// The matrix control: ticks over the roster, columns under a held member, one sparse map
// committed whole.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { humanize } from '$lib/visual/structure';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { cut, quillFromYaml, literal } from '../helpers/fixtures.js';
import {
	field,
	mountEditor,
	openField,
	pick,
	press,
	settle,
	type,
	washHost,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['checks']);

afterEach(unmountAll);

const stored = (doc: Document) => literal(doc.getStored('checks'));
const checks = q.schema.document.fields.checks;
const titles = checks.members!;
const roster = Object.values(titles);
const held = (n: number, added = 0) => DEFAULT_VISUAL_STRINGS.matrixHeld(n, roster.length + added);
const matrix = (target: HTMLElement) => openField(target, q.schema.document, 'checks');
/** A member's box, by its title. */
function member(m: HTMLElement, title: string): HTMLElement {
	const found = [...m.querySelectorAll<HTMLElement>('.qm-member')].find(
		(el) => el.querySelector('.qm-member-title')?.textContent === title
	);
	if (!found) throw new Error(`no member ${title}`);
	return found;
}
const tick = (m: HTMLElement, title: string) =>
	member(m, title).querySelector<HTMLInputElement>('input[type="checkbox"]')!;
const count = (m: HTMLElement) => m.querySelector('.qm-matrix-count')?.textContent?.trim();
const addBox = (m: HTMLElement) => m.querySelector<HTMLInputElement>('.qm-matrix-add input')!;
/** The added items' titles, in the order they draw. */
const addedTitles = (m: HTMLElement) =>
	[...m.querySelectorAll<HTMLInputElement>('.qm-member.added .qm-member-title-input')].map(
		(i) => i.value
	);
/** Focus the add box and type into it. */
function typeAdd(m: HTMLElement, words: string): HTMLInputElement {
	const box = addBox(m);
	box.focus();
	type(box, words);
	return box;
}

describe('a matrix field', () => {
	it('draws the roster as real checkboxes in declaration order, each titled by a label for it', () => {
		const mounted = mountEditor(q, q.seedDocument());
		const m = matrix(mounted.target);

		expect([...m.querySelectorAll('.qm-member-title')].map((l) => l.textContent)).toEqual(roster);
		const ticks = [...m.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
		expect(ticks).toHaveLength(roster.length);
		for (const t of ticks) {
			expect(t.checked).toBe(false);
			expect(m.querySelector(`label[for="${t.id}"]`)).not.toBeNull();
		}
		expect(count(m)).toBe(held(0));
		// A matrix seeds empty, so nothing is stored and no member unfolds; the one text
		// input is the open list's add box.
		expect(m.querySelectorAll('.qm-object')).toHaveLength(0);
		expect(m.querySelectorAll('input[type="text"]')).toHaveLength(1);
		expect(addBox(m).placeholder).not.toBe('');
	});

	it('ticks by writing the member and unticks by removing it, a retick restoring its columns', () => {
		const doc = q.seedDocument();
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);

		tick(m, titles.spelling).click();
		flushSync();
		expect(stored(doc)).toEqual({ spelling: true });
		expect(count(m)).toBe(held(1));
		expect(member(m, titles.spelling).classList.contains('held')).toBe(true);
		// The columns unfold under the held member alone: a prose leaf and a select.
		const spelling = member(m, titles.spelling);
		expect(spelling.querySelector('.ProseMirror')).not.toBeNull();
		expect(spelling.querySelector('.qm-select')).not.toBeNull();
		expect(member(m, titles.citations).querySelector('.qm-object')).toBeNull();
		// The columns are a group the member's title names, so each reads under its member.
		const group = spelling.querySelector<HTMLElement>('.qm-object')!;
		expect(document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
			titles.spelling
		);

		pick(spelling, 'major');
		expect(stored(doc)).toEqual({ spelling: { severity: 'major' } });

		// An untick removes the member and its answers: the document keeps none for a
		// member it does not hold, and a map left empty is an unset field.
		tick(m, titles.spelling).click();
		flushSync();
		expect(stored(doc)).toBeUndefined();
		expect(member(m, titles.spelling).querySelector('.qm-object')).toBeNull();
		expect(count(m)).toBe(held(0));

		// The editor kept them, so a retick in this mount restores them.
		tick(m, titles.spelling).click();
		flushSync();
		expect(stored(doc)).toEqual({ spelling: { severity: 'major' } });
		expect(member(m, titles.spelling).querySelector('.qm-select')?.textContent?.trim()).toBe(
			humanize('major')
		);
		expect(mounted.errors).toHaveLength(0);
	});

	it('reads the bare true spelling as held, and keeps it held through an edit elsewhere', () => {
		const doc = q.seedDocument();
		doc.unchecked.storeField('checks', { fonts: true });
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);
		expect(tick(m, titles.fonts).checked).toBe(true);
		expect(count(m)).toBe(held(1));

		tick(m, titles.margins).click();
		flushSync();
		expect(stored(doc)).toEqual({ fonts: true, margins: true });
		expect(tick(m, titles.fonts).checked).toBe(true);

		// The last member out unsets the field.
		tick(m, titles.margins).click();
		flushSync();
		expect(stored(doc)).toEqual({ fonts: true });
		tick(m, titles.fonts).click();
		flushSync();
		expect(stored(doc)).toBeUndefined();
	});

	it('lands a member address on its tick and a column address on that column', async () => {
		const doc = q.seedDocument();
		doc.unchecked.storeField('checks', { fonts: { note: 'kerning off' } });
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);

		await mounted.editor.setCaret({
			field: 'document.checks.fonts.note',
			pos: 2,
			granularity: 'cluster'
		});
		await settle();
		expect(document.activeElement?.closest('.qm-member')).toBe(member(m, titles.fonts));
		expect(document.activeElement?.classList.contains('ProseMirror')).toBe(true);
		// The wash marks the member the address named.
		expect(washHost(mounted.target)).toBe(member(m, titles.fonts));

		await mounted.editor.focusField('document.checks.margins');
		await settle();
		expect(document.activeElement).toBe(tick(m, titles.margins));

		// A column of an unheld member is not drawn; the address lands on the tick that
		// would open it, never ticking it.
		await mounted.editor.focusField('document.checks.margins.note');
		await settle();
		expect(document.activeElement).toBe(tick(m, titles.margins));
		expect(stored(doc)).toEqual({ fonts: { note: 'kerning off' } });
		expect(mounted.errors).toHaveLength(0);
	});

	it('draws a diagnostic under the member it names, and under its column when drawn', () => {
		const doc = q.seedDocument();
		doc.unchecked.storeField('checks', { fonts: { severity: 'major' } });
		const diagnostics = [
			{
				severity: 'error' as const,
				message: 'not a severity',
				path: 'document.checks.fonts.severity'
			},
			{
				severity: 'error' as const,
				message: 'no such column',
				path: 'document.checks.margins.note'
			}
		];
		const mounted = mountEditor(q, doc, { diagnostics });
		const m = matrix(mounted.target);

		// Held: the column is drawn, so the message sits under it.
		const severity = member(m, titles.fonts).querySelector('[data-qm-prop="severity"]')!;
		expect(severity.querySelector('.qm-diag-line')?.textContent).toBe('not a severity');
		// Unheld: no column to draw under, so the member's head holds it.
		expect(member(m, titles.margins).querySelector('.qm-diag-line')?.textContent).toBe(
			'no such column'
		);
		expect(m.querySelectorAll('.qm-diag-line')).toHaveLength(2);
	});
});

describe('an open matrix', () => {
	it('adds what was typed as a held item, titled, with the columns a member has', async () => {
		const doc = q.seedDocument();
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);

		typeAdd(m, 'Kerning pairs');
		press(addBox(m), 'Enter', { cancelable: true });
		await settle();

		expect(stored(doc)).toEqual({ kerning_pairs: { title: 'Kerning pairs' } });
		expect(count(m)).toBe(held(1, 1));
		const item = m.querySelector<HTMLElement>('.qm-member.added')!;
		expect(item.querySelector<HTMLInputElement>('.qm-member-title-input')?.value).toBe(
			'Kerning pairs'
		);
		// The caret lands in the item's first column, what the author came to fill.
		expect(document.activeElement?.closest('.qm-member')).toBe(item);
		expect(document.activeElement?.classList.contains('ProseMirror')).toBe(true);
		expect(addBox(m).value).toBe('');
		expect(mounted.errors).toHaveLength(0);
	});

	it('retitles an added item in place and removes it whole', async () => {
		const doc = q.seedDocument();
		doc.unchecked.storeField('checks', {
			spelling: true,
			kerning: { title: 'Kerning', severity: 'major' }
		});
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);
		const item = () => m.querySelector<HTMLElement>('.qm-member.added');

		type(item()!.querySelector<HTMLInputElement>('.qm-member-title-input')!, 'Kerning pairs');
		// The id is the wire's, and a retitle leaves it where it is.
		expect(stored(doc)).toEqual({
			spelling: true,
			kerning: { title: 'Kerning pairs', severity: 'major' }
		});

		item()!.querySelector<HTMLButtonElement>('.qm-member-remove')!.click();
		await settle();
		expect(stored(doc)).toEqual({ spelling: true });
		expect(item()).toBeNull();
		expect(document.activeElement).toBe(addBox(m));
	});

	it('adds a title the list already carries as a second item under its own id', async () => {
		const doc = q.seedDocument();
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);

		for (const title of ['Kerning pairs', 'Kerning pairs', 'KERNING PAIRS']) {
			press(typeAdd(m, title), 'Enter', { cancelable: true });
			await settle();
		}
		expect(stored(doc)).toEqual({
			kerning_pairs: { title: 'Kerning pairs' },
			kerning_pairs_2: { title: 'Kerning pairs' },
			kerning_pairs_3: { title: 'KERNING PAIRS' }
		});
		expect(addedTitles(m)).toEqual(['Kerning pairs', 'Kerning pairs', 'KERNING PAIRS']);
		expect(count(m)).toBe(held(3, 3));

		// An id a roster member already holds is passed over the same way.
		press(typeAdd(m, 'Fonts!'), 'Enter', { cancelable: true });
		await settle();
		expect(stored(doc)).toHaveProperty('fonts_2', { title: 'Fonts!' });
		expect(mounted.errors).toHaveLength(0);
	});

	it('offers a removed item back, as it was stored and where it stood', async () => {
		const doc = q.seedDocument();
		const before = {
			a_one: { title: 'A', severity: 'major' },
			b_two: { title: 'B' }
		};
		doc.unchecked.storeField('checks', before);
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);
		m.querySelector<HTMLButtonElement>('.qm-member-remove')!.click();
		await settle();
		expect(addedTitles(m)).toEqual(['B']);

		mounted.target.querySelector<HTMLButtonElement>('.qm-toast-action')!.click();
		await settle();
		expect(stored(doc)).toEqual(before);
		expect(addedTitles(m)).toEqual(['A', 'B']);
		expect((document.activeElement as HTMLInputElement).value).toBe('A');
		expect(mounted.errors).toHaveLength(0);
	});

	it('adds what was typed when the focus leaves the box, and leaves the focus where it went', async () => {
		const doc = q.seedDocument();
		const mounted = mountEditor(q, doc);
		const m = matrix(mounted.target);
		typeAdd(m, 'Kerning pairs');
		const elsewhere = tick(m, roster[0]);
		elsewhere.focus();
		await settle();
		expect(stored(doc)).toEqual({ kerning_pairs: { title: 'Kerning pairs' } });
		expect(addBox(m).value).toBe('');
		expect(document.activeElement).toBe(elsewhere);

		// A box left empty, or holding only spaces, adds nothing.
		typeAdd(m, '   ');
		elsewhere.focus();
		await settle();
		expect(addedTitles(m)).toEqual(['Kerning pairs']);
	});
});

const LISTS = `quill:
  name: lists
  version: 1.0.0
  backend: typst
  description: An open checklist and a matrix declaring a default.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      tags:
        type: matrix
        title: Tags
        open: true
        members:
          draft: Draft
      preset:
        type: matrix
        title: Preset
        members:
          a: Alpha
          b: Beta
        default:
          a: true
`;

describe('a matrix declaring a default', () => {
	it('draws the default set at the default rung, and the first gesture writes it whole', () => {
		const q = quillFromYaml(LISTS);
		const doc = q.seedDocument();
		const mounted = mountEditor(q, doc);
		const preset = field(mounted.target, 'Preset');
		expect(tick(preset, 'Alpha').checked).toBe(true);
		expect(preset.querySelector('.qm-matrix-roster')?.hasAttribute('data-default')).toBe(true);
		expect(literal(doc.getStored('preset'))).toBeUndefined();

		tick(preset, 'Beta').click();
		flushSync();
		expect(literal(doc.getStored('preset'))).toEqual({ a: true, b: true });
		expect(preset.querySelector('.qm-matrix-roster')?.hasAttribute('data-default')).toBe(false);

		// Nothing held is an answer that outranks the default, not a return to it.
		tick(preset, 'Alpha').click();
		flushSync();
		tick(preset, 'Beta').click();
		flushSync();
		expect(literal(doc.getStored('preset'))).toEqual({});
		expect(tick(preset, 'Alpha').checked).toBe(false);
	});
});
