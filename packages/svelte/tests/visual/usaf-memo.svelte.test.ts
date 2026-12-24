// @vitest-environment jsdom
// A real quill, drawn (fixtures/README.md). The first three tests read the schema it declares and
// hold whatever a re-copy brings; the last two name shapes, `text` and a variant whose cells are
// prose, and fail when the shape or the surface moves.
import { describe, it, expect, afterEach } from 'vitest';
import { fieldModels, groupLabel, groupOrder } from '$lib/visual/structure';
import { quill, literal } from '../helpers/fixtures.js';
import { field, mountEditor, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const memo = () => quill('usaf_memo');

const texts = (target: HTMLElement, selector: string): string[] =>
	[...target.querySelectorAll<HTMLElement>(selector)].map(
		(el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? ''
	);

describe('the shipped quill on the surface', () => {
	it('draws a labelled control for every field of every card it seeds', () => {
		const q = memo();
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		const schema = q.schema;
		// The seed lays the main card and one `indorsement`; both are declared kinds, so
		// neither falls to the recovery shell.
		expect(target.querySelectorAll('.qm-card').length).toBe(2);
		expect(target.querySelector('.qm-card-recovery')).toBeNull();

		const declared =
			Object.keys(schema.main.fields).length + Object.keys(schema.indorsement.fields).length;
		expect(target.querySelectorAll('.qm-field').length).toBe(declared);
		// A control nothing names is a control nobody can reach: every field carries its
		// label, closed sections included (a closed panel is inert, not unmounted).
		expect(target.querySelectorAll('.qm-field-label').length).toBe(declared);
	});

	it('sections the main card into the groups the schema registers, in that order', () => {
		const q = memo();
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		// The quill spells `ui.groups` as a list and the boundary serves the registry a
		// map, so the JS tier reads one shape however an author wrote it — and the order
		// on the surface is the order the registry gives.
		const main = q.schema.main;
		expect(groupOrder(main).length).toBeGreaterThan(1);
		expect(texts(target.querySelector<HTMLElement>('.qm-card')!, '.qm-group-header')).toEqual(
			groupOrder(main).map((g) => groupLabel(main, g))
		);
	});

	it('names a card kind’s fields as the projection labels them, in declaration order', () => {
		const q = memo();
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		const card = [...target.querySelectorAll<HTMLElement>('.qm-card')][1];
		expect(texts(card, '.qm-field-label')).toEqual(
			fieldModels(q.schema.indorsement).map((m) => m.label)
		);
	});

	it('takes a `text` field as the one-line leaf it declares', () => {
		// Most of this quill is `text` declaring no `shape`, so the leaf is a
		// one-line one and `packable` takes the `ui.compact` beside it.
		const byName = Object.fromEntries(fieldModels(memo().schema.main).map((m) => [m.name, m]));
		expect(byName.authority_line.control).toBe('prose');
		expect(byName.authority_line.plaintext).toBe(true);
		expect(byName.authority_line.inline).toBe(true);
		expect(byName.tag_line.inline).toBe(true); // a richtext declaring no `shape`
		expect(byName.dissemination.compact).toBe(true);

		// And on the surface, where a packed field is a `cell` and a declined one — or one
		// stranded with nothing to pack against — spans the row.
		const q = memo();
		const { target } = mountEditor(q, q.seedDocument());
		const span = (label: string) =>
			field(target, label).classList.contains('cell') ? 'cell' : 'full';
		// `Dissemination` packs alone between block leaves, so it takes the row; `Letterhead seal`
		// opens a run of three that `Tag line` ends.
		expect(span('Dissemination')).toBe('full');
		expect(span('Letterhead seal')).toBe('cell');
		expect(field(target, 'Tag line').dataset.tail).toBe('odd');
	});

	// What the cells rest as, both ways. The read is the one a variant's key answers
	// only at the boundary that walks it; the write is the container's own, whole.
	it('draws the CUI world as prose cells, read at their codec and rested as strings', () => {
		const q = memo();
		const doc = q.seedDocument();
		q.writer(doc).set('classification', {
			value: 'CUI',
			controlled_by: 'SAF/AA',
			poc: 'Capt J. Smith, DSN 555-1234',
			category: 'PRVCY',
			limited_dissemination: 'FEDONLY'
		});
		const { target } = mountEditor(q, doc);

		const classification = field(target, 'Classification');
		// Named as the schema declares them, and each a `text` leaf, so a
		// CUI document can be finished from this surface.
		expect(texts(classification, '.qm-object-prop .qm-field-label')).toEqual([
			'Controlled by',
			'Poc',
			'Category',
			'Limited dissemination'
		]);
		expect(texts(classification, '.qm-object-prop .ProseMirror')).toEqual([
			'SAF/AA',
			'Capt J. Smith, DSN 555-1234',
			'PRVCY',
			'FEDONLY'
		]);
		// Every cell rests as its literal string, which is what a `text` cell's
		// codec commits: the banner reads them as text and the storage says so.
		expect(literal(doc.getStored('classification'))).toEqual({
			value: 'CUI',
			controlled_by: 'SAF/AA',
			poc: 'Capt J. Smith, DSN 555-1234',
			category: 'PRVCY',
			limited_dissemination: 'FEDONLY'
		});
	});
});
