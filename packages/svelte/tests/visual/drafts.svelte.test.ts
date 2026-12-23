// @vitest-environment jsdom
// A container commits whole, so a cell the writer refuses refuses its neighbours' edits with it.
// They stay on the field's draft: every cell's edit stands on the ones before it, and the commit
// that mends the field stores them all.
import { describe, it, expect, afterEach } from 'vitest';
import type { Document } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { literal, quillFromYaml } from '../helpers/fixtures.js';
import {
	field,
	leafText,
	mountEditor,
	openRow,
	press,
	settle,
	type,
	typeLeaf,
	unmountAll,
	type Mounted
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const Q = quillFromYaml(`quill:
  name: drafts
  version: 0.1.0
  backend: typst
  description: Fixture.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      box:
        type: object
        properties:
          title: { type: text }
          count: { type: integer }
      rows:
        type: array
        items:
          type: object
          properties:
            title: { type: text }
            count: { type: integer }
  tally:
    fields:
      box:
        type: object
        properties:
          title: { type: text }
          count: { type: integer }
  label:
    fields:
      box:
        type: object
        properties:
          title: { type: text }
          count: { type: text }
`);

const open = (fields: string): Mounted & { doc: Document } => {
	const doc = Q.parse(`~~~\n$quill: drafts@0.1.0\n$kind: main\n${fields}\n~~~\n`);
	return { ...mountEditor(Q, doc), doc };
};

/** What the document holds of `name`, a text cell as its text. */
const stored = (doc: Document, name: string): unknown => literal(doc.getStored(name));

const cell = (scope: HTMLElement, name: string, at = 0): HTMLElement =>
	scope.querySelectorAll<HTMLElement>(`[data-qm-prop="${name}"]`)[at]!;
const count = (scope: HTMLElement, at = 0): HTMLInputElement =>
	cell(scope, 'count', at).querySelector('input')!;

describe('a container holding a value its writer refuses', () => {
	it('keeps each neighbour’s edit, and the mended cell stores them all', async () => {
		const { target, doc } = open('box: { title: a, count: twelve }');
		const box = field(target, 'Box');
		typeLeaf(cell(box, 'title'), 'b');
		await settle();
		expect(stored(doc, 'box')).toEqual({ title: 'a', count: 'twelve' });
		expect(leafText(cell(box, 'title'))).toBe('b');
		expect(cell(box, 'count').querySelector('.qm-diag-list')).not.toBeNull();
		type(count(box), '12');
		await settle();
		expect(stored(doc, 'box')).toEqual({ title: 'b', count: 12 });
		expect(target.querySelector('.qm-diag-list')).toBeNull();
	});

	it('keeps them across the rows of a list', async () => {
		const { target, doc } = open('rows: [{ title: a, count: 1 }, { title: b, count: two }]');
		const rows = field(target, 'Rows');
		openRow(rows, 0);
		openRow(rows, 1);
		typeLeaf(cell(rows, 'title', 0), 'c');
		type(count(rows, 0), '7');
		await settle();
		type(count(rows, 1), '2');
		await settle();
		expect(stored(doc, 'rows')).toEqual([
			{ title: 'c', count: 7 },
			{ title: 'b', count: 2 }
		]);
	});

	it('lets a neighbour save past an entry it refused, once Escape takes that back', async () => {
		const { target, doc } = open('box: { title: a, count: 3 }');
		const box = field(target, 'Box');
		type(count(box), '1,000');
		typeLeaf(cell(box, 'title'), 'b');
		await settle();
		expect(count(box).value).toBe('1,000');
		press(count(box), 'Escape');
		await settle();
		expect(count(box).value).toBe('3');
		expect(stored(doc, 'box')).toEqual({ title: 'b', count: 3 });
	});

	it('marks each cell at fault and no other, by its label once its row is shut', async () => {
		const { target } = open('rows: [{ title: a, count: 1 }, { title: b, count: 2 }]');
		const rows = field(target, 'Rows');
		openRow(rows, 0);
		openRow(rows, 1);
		type(count(rows, 0), 'x');
		type(count(rows, 1), '1,500');
		await settle();
		const { diagTypeMismatch, diagNumberComma, diagInside } = DEFAULT_VISUAL_STRINGS;
		const said = () => [...rows.querySelectorAll('.qm-diag-line')].map((l) => l.textContent);
		expect(said()).toEqual([diagTypeMismatch('integer'), diagNumberComma('1500')]);
		expect(count(rows, 0).getAttribute('aria-invalid')).toBe('true');
		expect(cell(rows, 'title', 0).querySelector('[aria-invalid]')).toBeNull();
		rows.querySelector<HTMLElement>('.qm-element-summary')!.click();
		await settle();
		expect(said()[0]).toBe(diagInside('Count', diagTypeMismatch('integer')));
	});

	it('gives way to a value another writer stores', async () => {
		const { target, doc, editor } = open('box: { title: a, count: twelve }');
		const box = field(target, 'Box');
		typeLeaf(cell(box, 'title'), 'b');
		Q.writer(doc).set('box', { title: 'theirs', count: 4 });
		editor.applyExternal('main.box');
		await settle();
		expect(leafText(cell(box, 'title'))).toBe('theirs');
		expect(box.querySelector('.qm-diag-list')).toBeNull();
		type(count(box), '5');
		expect(stored(doc, 'box')).toEqual({ title: 'theirs', count: 5 });
	});

	it('is asked again on a card retyped to a kind that takes it', async () => {
		const doc = Q.parse('~~~\n$quill: drafts@0.1.0\n$kind: main\n~~~\n');
		const { target, editor } = mountEditor(Q, doc);
		const id = editor.insertCard('tally')!;
		await settle();
		const card = target.querySelector<HTMLElement>('.qm-card-slot')!;
		doc.unchecked.storeField({ card: 0, field: 'box' }, { title: 'a', count: 'twelve' });
		editor.applyExternal('cards.tally[0].box');
		await settle();
		typeLeaf(cell(field(card, 'Box'), 'title'), 'b');
		await settle();
		expect(card.querySelector('.qm-diag-list')).not.toBeNull();
		editor.setKind(id, 'label');
		await settle();
		expect(doc.card(0).kind).toBe('label');
		expect(card.querySelector('.qm-diag-list')).toBeNull();
	});
});
