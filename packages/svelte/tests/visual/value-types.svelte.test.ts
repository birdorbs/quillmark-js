// @vitest-environment jsdom
// The boolean switch, the object subform, and the array's `object` element, each driven as a
// pointer drives it and read back through `DocumentReader`, so the writer's own conformance
// judges the commit.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import { DocumentReader, type Content, type Quill, type Document } from '@quillmark/wasm';
import { core, cut, literal } from '../helpers/fixtures.js';
import {
	field,
	mountEditor,
	summaries,
	type,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['draft_watermark', 'contact', 'revisions', 'authors', 'errata', 'keywords']);

afterEach(unmountAll);

const read = (q: Quill, doc: Document, name: string) => new DocumentReader(q, doc).get(name);

describe('a boolean field', () => {
	it('commits the switch toggle, and toggles back off', () => {
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		const sw = field(target, 'Draft watermark').querySelector<HTMLElement>('[role="switch"]')!;
		expect(sw.getAttribute('aria-checked')).toBe('false');

		sw.click();
		flushSync();
		expect(sw.getAttribute('aria-checked')).toBe('true');
		expect(read(q, doc, 'draft_watermark')).toBe(true);

		// The switch is a control, not a latch: the second click writes `false`
		// rather than clearing the field back to its `default:`.
		sw.click();
		flushSync();
		expect(read(q, doc, 'draft_watermark')).toBe(false);
	});

	// The render reads a stored boolean cell more widely than YAML does, so the switch is
	// held to Quillmark's own reading, `reader.resolve()`, at a field and at a subform
	// cell. A value the render refuses draws as an absent one, here the `false` default.
	it.each(['"False"', '-1', 'yes'])('draws %s as the render reads it', (spelled) => {
		const doc = q.parse(
			[
				'~~~',
				'$quill: showcase@1.0.0',
				'contact:',
				'  name: A',
				`  listed: ${spelled}`,
				`draft_watermark: ${spelled}`,
				'~~~',
				''
			].join('\n')
		);
		const rows = new DocumentReader(q, doc).resolve().documentCard.fields;
		const rendered = (name: string) => rows.find((r) => r.name === name)?.value;
		const contact = rendered('contact') as Record<string, unknown>;
		const { target } = mountEditor(q, doc);

		const face = (sw: Element | null) => sw?.getAttribute('aria-checked');
		const top = field(target, 'Draft watermark').querySelector('[role="switch"]');
		const cell = target.querySelector('[data-qm-prop="listed"] [role="switch"]');
		expect(face(top)).toBe(String(rendered('draft_watermark') === true));
		expect(face(cell)).toBe(String(contact.listed === true));
	});
});

describe('an object field', () => {
	it('commits the whole object on each property, keeping the properties beside it, a cleared one as the empty answer', () => {
		const doc = q.seedDocument();
		const { target } = mountEditor(q, doc);

		const obj = field(target, 'Point of contact');
		const props = [...obj.querySelectorAll<HTMLElement>('.qm-object-prop')];
		// Declaration order, which is what the subform renders by. The marker is per
		// property, not per container: the three that declare no `default:` carry one, and
		// `listed`'s default retires its own while the container above holds none either way.
		expect(
			props.map((p) => p.querySelector('.qm-field-label')?.textContent?.replace(/\s+/g, ' ').trim())
		).toEqual(['Name', 'Email', 'Reply by', 'Listed', 'Note']);

		typeLeaf(props[0], 'Dwight Space');
		expect(read(q, doc, 'contact')).toEqual({ name: 'Dwight Space' });

		// The second property commits the object by value, so the first has to ride
		// along: a commit that carried only the edited key would drop it.
		typeLeaf(props[1], 'dwight@example.org');
		expect(read(q, doc, 'contact')).toEqual({
			name: 'Dwight Space',
			email: 'dwight@example.org'
		});

		props[3].querySelector<HTMLElement>('[role="switch"]')!.click();
		flushSync();
		expect(read(q, doc, 'contact')).toEqual({
			name: 'Dwight Space',
			email: 'dwight@example.org',
			listed: true
		});

		typeLeaf(props[0], '');
		expect(read(q, doc, 'contact')).toEqual({
			name: '',
			email: 'dwight@example.org',
			listed: true
		});
	});
});

describe('an array of objects', () => {
	/** A seeded document with `revisions` emptied. The fixture seeds one row so its plate
	 *  has a nested row to region; these three are about the
	 *  array a hand fills from empty, so they clear it and drive the adds themselves. */
	function emptied(q: Quill): Document {
		const doc = q.seedDocument();
		doc.unchecked.storeField('revisions', []);
		return doc;
	}

	it('adds an element open, and commits its cells through the subform', () => {
		const doc = emptied(q);
		const { target } = mountEditor(q, doc);

		const arr = field(target, 'Revisions');
		arr.querySelector<HTMLButtonElement>('.qm-add-el')!.click();
		flushSync();

		// A row added is a row to fill in, so it arrives open rather than as a summary
		// the user has to press before typing.
		expect(summaries(arr)[0].getAttribute('aria-expanded')).toBe('true');

		// The element is a subform over `items.properties`, not a JSON pane: one control
		// per declared cell, at the cell's own type.
		const props = [...arr.querySelectorAll<HTMLElement>('.qm-object-prop')];
		expect(
			props.map((p) => p.querySelector('.qm-field-label')?.textContent?.replace(/\s+/g, ' ').trim())
		).toEqual(['Note', 'Pages', 'Detail', 'Rationale', 'Passage']);

		typeLeaf(props[0], 'First cut');
		expect(read(q, doc, 'revisions')).toEqual([{ note: 'First cut' }]);

		// The element commits whole, so the second cell has to carry the first with it.
		type(props[1].querySelector('input')!, '3');
		expect(read(q, doc, 'revisions')).toEqual([{ note: 'First cut', pages: 3 }]);
	});

	it('titles a closed row by its words or else its number, and opens each row on its own', () => {
		const doc = emptied(q);
		const { target } = mountEditor(q, doc);

		const arr = field(target, 'Revisions');
		// The chip moves to the list's foot once it holds a row, so each press finds it anew.
		const add = () => arr.querySelector<HTMLButtonElement>('.qm-add-el')!.click();
		add();
		flushSync();
		typeLeaf(arr.querySelector<HTMLElement>('.qm-object-prop')!, 'Fig. 2 relabelled');

		// The second add opens its own row and leaves the first where it stands.
		add();
		flushSync();
		const rows = summaries(arr);
		expect(rows.map((s) => s.getAttribute('aria-expanded'))).toEqual(['true', 'true']);
		rows[0].click();
		flushSync();
		expect(summaries(arr).map((s) => s.getAttribute('aria-expanded'))).toEqual(['false', 'true']);

		// A closed row with words to show draws them in place of its number, and an open
		// one its number; the name it is spoken by holds the number, and the words it draws.
		const heads = () =>
			summaries(arr).map((r) =>
				r.querySelector(':is(.qm-element-title, .qm-element-preview)')?.textContent?.trim()
			);
		expect(heads()).toEqual(['Fig. 2 relabelled', S.elementItem(2)]);
		expect(rows[0].querySelector('.qm-element-title')).toBeNull();
		rows.forEach((r, k) => {
			expect(r.getAttribute('aria-label')).toContain(S.elementUntitled('Revisions', k + 1));
		});
		expect(rows[0].getAttribute('aria-label')).toContain('Fig. 2 relabelled');
		expect(rows[1].getAttribute('aria-label')!.toLowerCase()).toContain(
			S.elementItem(2).toLowerCase()
		);

		// Pressing an open row closes it, so an array can rest with nothing unfolded.
		rows[1].click();
		flushSync();
		expect(summaries(arr).map((s) => s.getAttribute('aria-expanded'))).toEqual(['false', 'false']);
		// A closed row with no words to show keeps its number.
		expect(heads()).toEqual(['Fig. 2 relabelled', S.elementItem(2)]);
	});

	it('drops the open row with its element, and leaves closed the one named row a remove leaves', () => {
		const doc = emptied(q);
		const { target } = mountEditor(q, doc);

		const arr = field(target, 'Revisions');
		// The chip moves to the list's foot once it holds a row, so each press finds it anew.
		const add = () => arr.querySelector<HTMLButtonElement>('.qm-add-el')!.click();
		add();
		flushSync();
		typeLeaf(arr.querySelector<HTMLElement>('.qm-object-prop')!, 'Kept');
		add();
		flushSync();
		add();
		flushSync();
		expect(read(q, doc, 'revisions')).toEqual([{ note: 'Kept' }, {}, {}]);

		// Removing an open row takes its open state with it: the closed row sliding into
		// its place stays closed.
		summaries(arr)[0].click();
		summaries(arr)[2].click();
		flushSync();
		arr.querySelectorAll<HTMLButtonElement>('.qm-remove')[1].click();
		flushSync();
		const expanded = () => summaries(arr).map((s) => s.getAttribute('aria-expanded'));
		expect(expanded()).toEqual(['false', 'false']);

		// A remove that leaves one named record leaves it closed, and a press still opens it.
		arr.querySelectorAll<HTMLButtonElement>('.qm-remove')[1].click();
		flushSync();
		expect(read(q, doc, 'revisions')).toEqual([{ note: 'Kept' }]);
		expect(expanded()).toEqual(['false']);
		summaries(arr)[0].click();
		flushSync();
		expect(expanded()).toEqual(['true']);
	});
});

// The render reads a bare value under an `array` as the one-element list it spells
// (quillmark/INVARIANTS §"Coercion is the type predicate"), and the transport door rests it as authored,
// so the rows are the render's reading and a gesture writes that list whole.
describe('an array holding a bare value', () => {
	const loaded = (...fields: string[]): Document =>
		core.Document.parse(['~~~', '$quill: showcase@1.0.0', ...fields, '~~~', ''].join('\n'));
	const rendered = (q: Quill, doc: Document, name: string) =>
		new DocumentReader(q, doc).resolve().documentCard.fields.find((r) => r.name === name)?.value;

	it('draws a bare string as one row, and an edit writes the list', () => {
		const doc = loaded('authors: Dwight Space');
		expect(literal(doc.getStored('authors'))).toBe('Dwight Space');
		const { target } = mountEditor(q, doc);
		const leaves = () => [
			...field(target, 'Authors').querySelectorAll<HTMLElement>(
				'.ProseMirror[aria-label^="Authors "]'
			)
		];

		expect(leaves().map((l) => l.textContent)).toEqual(
			(rendered(q, doc, 'authors') as Content[]).map((c) => c.text)
		);
		typeLeaf(leaves()[0], 'Jim Helvetica');
		expect(literal(doc.getStored('authors'))).toEqual(['Jim Helvetica']);
	});
});
