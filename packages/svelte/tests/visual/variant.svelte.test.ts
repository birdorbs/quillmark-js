// @vitest-environment jsdom
// The variant control: a discriminant select over `values:`, and under it the cells the chosen
// world brings into play. A world's cells appear and retire with the pick, an answer the
// discriminant strands is kept, and a content cell is a leaf at the depth it sits.
import { describe, it, expect, afterEach } from 'vitest';
import type { Document } from '@quillmark/wasm';
import { core, cut, quillFromYaml, literal } from '../helpers/fixtures.js';
import {
	field,
	leaf,
	mountEditor,
	pick,
	trigger,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['distribution', 'handling']);

afterEach(unmountAll);

/** Pick a world by its option text; `null` picks the unset sentinel, the clear back to
 *  the default. */
const pickWorld = (target: HTMLElement, text: string | null, name = 'Distribution') =>
	pick(field(target, name), text);

/** The drawn cells of the live world, label text in declaration order, normalized
 *  past the whitespace `FieldLabel`'s markup leaves. */
function cellLabels(target: HTMLElement, name = 'Distribution'): string[] {
	return [
		...field(target, name).querySelectorAll<HTMLElement>('.qm-object-prop .qm-field-label')
	].map((el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '');
}

/** A cell's text leaf, by the label it sits under. */
function cellLeaf(target: HTMLElement, label: string): HTMLElement {
	const prop = [
		...field(target, 'Distribution').querySelectorAll<HTMLElement>('.qm-object-prop')
	].find((p) => p.querySelector('.qm-field-label')?.textContent?.trim().startsWith(label));
	if (!prop) throw new Error(`no cell under ${label}`);
	return leaf(prop);
}

const stored = (doc: Document) => literal(doc.getStored('distribution'));

describe('a variant enum field', () => {
	it('draws the cells of the world the document renders as, and retires them on a flip', () => {
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		// Unset: the ghosted `default:` is `internal`, which declares no cells. The drawn
		// world follows the ghost rather than nothing, so the form shows the cells the
		// document will actually print.
		expect(stored(doc)).toBeUndefined();
		expect(cellLabels(target)).toEqual([]);

		// `notices` is the world's third cell, a record list drawn at the next rung and labelled by its
		// own header row.
		pickWorld(target, 'embargoed');
		expect(cellLabels(target)).toEqual(['Lift on', 'Held by', 'Notices']);

		// One world's cells are not the other's: the flip retires both and brings the
		// licence in, rather than accumulating a union of every world's fields.
		pickWorld(target, 'public');
		expect(cellLabels(target)).toEqual(['License']);

		pickWorld(target, 'internal');
		expect(cellLabels(target)).toEqual([]);
	});

	it('commits a cell into the container, keeping the discriminant beside it', () => {
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		pickWorld(target, 'embargoed');
		expect(stored(doc)).toEqual({ value: 'embargoed' });

		typeLeaf(cellLeaf(target, 'Lift on'), '2027-01-01');
		expect(stored(doc)).toEqual({ value: 'embargoed', lift_on: '2027-01-01' });

		// The container commits by value, so the cell beside it has to ride along.
		typeLeaf(cellLeaf(target, 'Held by'), 'Legal');
		expect(stored(doc)).toEqual({
			value: 'embargoed',
			lift_on: '2027-01-01',
			held_by: 'Legal'
		});
	});

	it('keeps an answer the discriminant strands, through the flip and back', () => {
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		pickWorld(target, 'embargoed');
		typeLeaf(cellLeaf(target, 'Lift on'), '2027-01-01');

		// Flip away to compare: the boundary carries a stranded answer and warns rather
		// than dropping it, and the control does the same. Dropping here would spend the
		// answer on the ordinary gesture.
		pickWorld(target, 'internal');
		expect(cellLabels(target)).toEqual([]);
		expect(stored(doc)).toEqual({ value: 'internal', lift_on: '2027-01-01' });

		// And back: the answer is still the document's, so the cell re-draws filled.
		pickWorld(target, 'embargoed');
		expect(cellLeaf(target, 'Lift on').textContent).toBe('2027-01-01');
		expect(stored(doc)).toEqual({ value: 'embargoed', lift_on: '2027-01-01' });
	});

	it('clears the discriminant alone, and the whole field when it held nothing else', () => {
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		// Nothing beside the discriminant: clearing leaves an empty container, which is
		// an unset field — removed, so the `default:` resolves at render rather than a
		// `{}` being written.
		pickWorld(target, 'public');
		expect(stored(doc)).toEqual({ value: 'public' });
		pickWorld(target, null);
		expect(stored(doc)).toBeUndefined();

		// With an answer beside it, clearing is the discriminant's own gesture: it takes
		// that cell and leaves the answer, for the same reason a flip does.
		pickWorld(target, 'embargoed');
		typeLeaf(cellLeaf(target, 'Lift on'), '2027-01-01');
		pickWorld(target, null);
		expect(stored(doc)).toEqual({ lift_on: '2027-01-01' });
	});
});

it('shows the member the page prints where the document holds cells alone or a plain member', () => {
	const greeting = quillFromYaml(`quill:
  name: greeting
  version: 1.0.0
  backend: typst
  description: A variant whose default member has a cell.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      distribution:
        type: enum
        values: [dear, madam]
        default: dear
        variants:
          dear:
            greet:
              type: text
              example: Ms. Marchetti
`);
	const doc = greeting.exampleDocument()!;
	expect(stored(doc)).toEqual({ greet: 'Ms. Marchetti' });

	const { target } = mountEditor(greeting, doc);
	expect(trigger(field(target, 'Distribution')).textContent?.trim()).toBe('Dear');
	expect(cellLabels(target)).toEqual(['Greet']);
	expect(cellLeaf(target, 'Greet').textContent).toBe('Ms. Marchetti');

	const plain = core.Document.parse('~~~\n$quill: greeting@1.0.0\ndistribution: madam\n~~~\n');
	const { target: other } = mountEditor(greeting, plain);
	expect(trigger(field(other, 'Distribution')).textContent?.trim()).toBe('Madam');
	expect(cellLabels(other)).toEqual([]);
});

// A variant whose `default:` is the blank, whose members are markings rather than ids, and whose
// cells are prose.
describe('a variant whose default is the blank', () => {
	const held = (doc: Document) => literal(doc.getStored('handling'));

	// The read the cells mount over, at the depth they sit: `schema_at` steps a
	// variant's key, so a stored cell decodes at the codec its own type declares
	// rather than answering `edit::field_not_content` for the `enum` above it.
	it('reads a stored cell at its own codec, and rests an edited one back at it', () => {
		const doc = q.seedDocument();
		q.writer(doc).set('handling', {
			value: 'CONTROLLED',
			controlled_by: 'SPEC/AA',
			caveat: 'no *markup*, just text'
		});
		const { target } = mountEditor(q, doc);

		const leaves = [
			...field(target, 'Handling').querySelectorAll<HTMLElement>('.qm-object-prop .ProseMirror')
		];
		expect(leaves.map((l) => l.textContent)).toEqual(['SPEC/AA', 'no *markup*, just text']);
		// `text`, so the asterisks are characters and nothing was lowered from them.
		expect(leaves[1].querySelector('em, strong')).toBeNull();

		// The container commits whole, and the typed writer rests a cell's `Content` as the literal
		// string the codec names.
		q.writer(doc).set('handling', {
			value: 'CONTROLLED',
			controlled_by: core.importMarkdown('SPEC/BB').content,
			caveat: ''
		});
		expect(held(doc)).toEqual({ value: 'CONTROLLED', controlled_by: 'SPEC/BB', caveat: '' });
	});
});

// A typed dictionary's property opens a world one step down (`header.classification`),
// the one position past a card field the artifact admits a variant at. The reference
// quill declares none, so the shape is its own quill here.
describe('a variant under an object property', () => {
	const NESTED = `quill:
  name: nested_variant
  version: 1.0.0
  backend: typst
  description: A variant one step inside a typed dictionary.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      header:
        type: object
        properties:
          classification:
            type: enum
            values: [U, CUI]
            default: U
            variants:
              CUI:
                controlled_by:
                  type: text
                  default: ""
`;
	const nested = () => quillFromYaml(NESTED);
	const header = (doc: Document) => literal(doc.getStored('header'));
	const cell = (target: HTMLElement): HTMLElement | null =>
		field(target, 'Header').querySelector<HTMLElement>(
			'[data-qm-prop="controlled_by"] .ProseMirror'
		);

	it('draws the discriminant and the live cells, and commits the container whole', () => {
		const q = nested();
		const doc = core.Document.parse(
			[
				'~~~',
				'$quill: nested_variant@1.0.0',
				'header:',
				'  classification:',
				'    value: CUI',
				'    controlled_by: SPEC',
				'~~~',
				''
			].join('\n')
		);
		const { target } = mountEditor(q, doc);

		expect(trigger(field(target, 'Header')).textContent?.trim()).toBe('CUI');
		expect(cellLabels(target, 'Header')).toEqual(['Classification', 'Controlled by']);
		expect(cell(target)?.textContent).toBe('SPEC');

		typeLeaf(cell(target)!, 'LEGAL');
		expect(header(doc)).toEqual({ classification: { value: 'CUI', controlled_by: 'LEGAL' } });
	});

	it('shows a member written plainly', () => {
		const doc = core.Document.parse(
			'~~~\n$quill: nested_variant@1.0.0\nheader:\n  classification: CUI\n~~~\n'
		);
		const { target } = mountEditor(nested(), doc);
		expect(trigger(field(target, 'Header')).textContent?.trim()).toBe('CUI');
		expect(cellLabels(target, 'Header')).toEqual(['Classification', 'Controlled by']);
	});
});
