// The projection’s join, ordering and layout, with no runes and no Document.
import { fieldDomIds } from '$lib/visual/domid';
import { fieldKeyToString } from '$lib/visual/diagnostics';
import { describe, it, expect } from 'vitest';
import type { QuillFieldSchema } from '@quillmark/wasm';
import {
	fieldModels,
	filled,
	groupOrder,
	groupLabel,
	groupSections,
	initialExpandedGroup,
	placeFields,
	schemaAt,
	matrixHeld,
	own,
	memberWrite,
	commitMember,
	addedItems,
	declaredContent,
	printedText,
	bodyInvitation,
	addedId,
	matrixDeclares,
	matrixEmpty,
	pastedGrid,
	pastedCell
} from '$lib/visual/structure';
import { quill } from '../helpers/fixtures.js';

const f = (over: Partial<QuillFieldSchema>): QuillFieldSchema =>
	({ type: 'text', ...over }) as QuillFieldSchema;

describe('placeFields', () => {
	// A projected field, minus the projection: `control`/`inline` are what `packable`
	// reads. The schema rides along because a model carries one, and the array cases
	// vary its `items` to hold that the decline reads none of them.
	const mk = (name: string, compact: boolean, extra: Record<string, unknown> = {}) =>
		({
			name,
			compact,
			control: 'text',
			inline: false,
			schema: { type: 'text' },
			...extra
		}) as unknown as ReturnType<typeof fieldModels>[number];
	const spans = (fields: ReturnType<typeof mk>[]) =>
		placeFields(fields).map((p) => [p.field.name, p.span]);

	it('shares a row across a compact run, solos the rest', () => {
		expect(
			spans([
				mk('a', false),
				mk('b', true),
				mk('c', true),
				mk('d', true),
				mk('e', true),
				mk('f', false)
			])
		).toEqual([
			['a', 'full'],
			['b', 'cell'],
			['c', 'cell'],
			['d', 'cell'],
			['e', 'cell'],
			['f', 'full']
		]);
	});
});

describe('filled', () => {
	const party = f({ type: 'object', properties: { name: f({}), paid: f({ type: 'boolean' }) } });
	const works = f({ type: 'matrix', members: { one: 'One' } });
	const kinds = f({ type: 'enum', values: ['a'], variants: { a: { note: f({}) } } });
	it.each<[string, QuillFieldSchema, unknown, boolean]>([
		['nothing', party, undefined, false],
		['a cell of blanks', party, { name: '  ' }, false],
		['a cell of words', party, { name: declaredContent('Birdorbs', false) }, true],
		['a switch that is off', party, { paid: false }, false],
		['a switch that is on', party, { paid: true }, true],
		['a zero', f({ type: 'number' }), 0, true],
		['a default that prints', f({ default: 'Net 30' }), undefined, true],
		['a default written over with nothing', f({ default: 'Net 30' }), '', false],
		['a list of blank rows', f({ type: 'array', items: party }), [{}, { name: '' }], false],
		['a list with one row filled', f({ type: 'array', items: party }), [{}, { name: 'B' }], true],
		['a tick', works, { one: true }, true],
		['no tick', works, {}, false],
		['a choice', kinds, { value: 'a' }, true],
		['no choice', kinds, { note: 'left over' }, false]
	])('%s', (_, schema, value, says) => {
		expect(filled(schema, value)).toBe(says);
	});
});

describe('initialExpandedGroup', () => {
	it('opens the first that holds a field still to be answered, body or none', () => {
		const sections = groupSections(
			fieldModels({
				fields: {
					settled: f({ type: 'text', default: '', ui: { group: 'a' } }),
					due: f({ type: 'date', ui: { group: 'b' } }),
					cc: f({ type: 'text', ui: { group: 'c' } })
				}
			}),
			['a', 'b', 'c'],
			(g) => g
		);
		expect(initialExpandedGroup(sections, true)).toBe('b');
		expect(initialExpandedGroup(sections, false, { due: '2026-01-15' })).toBe('c');
		expect(initialExpandedGroup(sections, true, { due: '2026-01-15', cc: 'ops' })).toBeNull();
	});
});

describe('against the real showcase schema', () => {
	it('sections every field into the declared group order, losing none', () => {
		const schema = quill().schema.document;
		const models = fieldModels(schema);
		const sections = groupSections(models, groupOrder(schema), (g) => groupLabel(schema, g));
		// Grouped sections follow the registry; an ungrouped one may trail them.
		expect(sections.map((s) => s.group).filter((g) => g != null)).toEqual(groupOrder(schema));
		// And it is a partition; every projected field lands in exactly one section.
		expect(sections.flatMap((s) => s.fields.map((m) => m.name)).sort()).toEqual(
			models.map((m) => m.name).sort()
		);
	});
});

describe('bodyInvitation', () => {
	it('is the first sentence, a stop inside a word or before a small letter ending none', () => {
		expect(bodyInvitation('The text. Start a part with ##.')).toBe('The text.');
		expect(bodyInvitation('Notes, e.g. a v1.2 remark. More.')).toBe('Notes, e.g. a v1.2 remark.');
		expect(bodyInvitation('No stop at all')).toBe('No stop at all');
		expect(bodyInvitation(undefined)).toBeUndefined();
	});
});

describe('declaredContent', () => {
	it('imports markdown, takes a literal a line to each break, and has none for a blank', () => {
		const md = declaredContent('One *two*', true);
		expect(md?.text).toBe('One two');
		expect(md?.marks).toHaveLength(1);
		const plain = declaredContent('*a*\nb', false);
		// One paragraph holding a hard break, as the literal codec reads one.
		expect(plain?.text).toBe('*a*\u2028b');
		expect(plain?.blocks).toHaveLength(1);
		expect(plain?.marks).toBeUndefined();
		expect(declaredContent('', false)).toBeUndefined();
		expect(declaredContent('  ', true)).toBeUndefined();
		expect(declaredContent({ a: 1 }, false)).toBeUndefined();
	});
});

describe('printedText', () => {
	it('holds a default as declared where it prints, and none where a reader sees nothing', () => {
		expect(printedText(' B-12 ')).toBe(' B-12 ');
		expect(printedText(0)).toBe('0');
		expect(printedText('')).toBeUndefined();
		expect(printedText('  ')).toBeUndefined();
		expect(printedText(undefined)).toBeUndefined();
		expect(printedText(['a'])).toBeUndefined();
	});
});

describe('schemaAt', () => {
	const matrix = f({
		type: 'matrix',
		members: { a: 'A', b: 'B' },
		properties: { note: f({ type: 'text' }) }
	});
	const vectors = f({
		type: 'array',
		items: {
			type: 'object',
			properties: {
				tours: f({
					type: 'array',
					items: { type: 'object', properties: { title: f({ type: 'text', shape: 'lines' }) } }
				})
			}
		}
	});
	const variant = f({
		type: 'enum',
		values: ['x', 'y'],
		variants: { y: { note: f({ type: 'text' }) } }
	});

	it('walks an index under an array, a key under an object, rung by rung', () => {
		expect(schemaAt(vectors, [0, 'tours', 2, 'title'])?.type).toBe('text');
		expect(schemaAt(vectors, [0, 'tours'])?.type).toBe('array');
		expect(schemaAt(vectors, [])).toBe(vectors);
		expect(schemaAt(vectors, ['tours'])).toBeUndefined();
		expect(schemaAt(vectors, [0, 'nothing'])).toBeUndefined();
		expect(schemaAt(vectors, [0, 'tours', 'x'])).toBeUndefined();
		expect(schemaAt(f({ type: 'text' }), [0])).toBeUndefined();
	});

	it('walks a matrix member into its columns, its own address the tick', () => {
		expect(schemaAt(matrix, ['a'])?.type).toBe('object');
		expect(schemaAt(matrix, ['a', 'held'])).toBeUndefined();
		expect(schemaAt(matrix, ['b', 'note'])?.type).toBe('text');
		expect(schemaAt(matrix, ['c'])).toBeUndefined();
		expect(schemaAt(matrix, ['a', 'nope'])).toBeUndefined();
		// A roster member stores no title; an added item's is its label cell.
		expect(schemaAt(matrix, ['a', 'title'])).toBeUndefined();
		// A prototype key is not on the roster.
		expect(schemaAt(matrix, ['toString'])).toBeUndefined();
	});

	it('walks an open matrix into any id-spelled key, the added item it would be', () => {
		const open = { ...matrix, open: true };
		expect(schemaAt(open, ['wing_ig'])?.type).toBe('object');
		expect(schemaAt(open, ['wing_ig', 'title'])?.type).toBe('text');
		expect(schemaAt(open, ['wing_ig', 'note'])?.type).toBe('text');
		expect(schemaAt(open, ['Wing IG'])).toBeUndefined();
		expect(schemaAt(open, ['2nd'])).toBeUndefined();
		expect(matrixDeclares(matrix, 'wing_ig')).toBe(false);
	});

	it('walks a variant into the discriminant and the union of its worlds', () => {
		expect(schemaAt(variant, ['value'])?.type).toBe('enum');
		expect(schemaAt(variant, ['note'])?.type).toBe('text');
		expect(schemaAt(variant, ['other'])).toBeUndefined();
	});
});

describe('the matrix helpers', () => {
	it('reads a member held by being present: a mapping whatever it carries, a scalar coerced', () => {
		expect(matrixHeld(undefined)).toBe(false);
		expect(matrixHeld(true)).toBe(true);
		expect(matrixHeld({})).toBe(true);
		expect(matrixHeld({ note: 'x' })).toBe(true);
		// The scalar spellings Quillmark coerces to false.
		for (const v of [false, 0, 'false', null]) expect(matrixHeld(v), JSON.stringify(v)).toBe(false);
		// Every other present tick reads held, `1` and `"true"` among them.
		for (const v of [1, 'true']) expect(matrixHeld(v), JSON.stringify(v)).toBe(true);
	});

	it('reads a member off the map by own key', () => {
		expect(own({ a: true }, 'a')).toBe(true);
		expect(own({ a: true }, 'b')).toBeUndefined();
		expect(own({}, 'constructor')).toBeUndefined();
		expect(own(undefined, 'a')).toBeUndefined();
	});

	it('writes a held member as its columns, the bare tick where it answers none', () => {
		expect(memberWrite({})).toBe(true);
		expect(memberWrite({ note: 'x' })).toEqual({ note: 'x' });
		expect(memberWrite({}, 'Wing IG')).toEqual({ title: 'Wing IG' });
		expect(memberWrite({ note: 'x' }, '')).toEqual({ title: '', note: 'x' });
	});

	it('commits nothing held as unset, or as `{}` where unset prints something else', () => {
		expect(matrixEmpty(f({ type: 'matrix', members: { a: 'A' } }))).toBeUndefined();
		expect(matrixEmpty(f({ type: 'matrix', members: { a: 'A' }, default: { a: true } }))).toEqual(
			{}
		);
		expect(
			matrixEmpty(f({ type: 'matrix?' as QuillFieldSchema['type'], members: { a: 'A' } }))
		).toEqual({});
	});

	it("reads an open matrix's added items: id-spelled, titled, off the roster, in id order", () => {
		const matrix = f({ type: 'matrix', members: { a: 'A' } });
		const open = { ...matrix, open: true };
		const map = {
			a: true,
			zeta: { title: 'Zeta' },
			wing_ig: { title: 'Wing IG', note: 'x' },
			untitled: { note: 'y' },
			'Not An Id': { title: 'Nope' },
			bare: true,
			a_title: { title: null }
		};
		expect(addedItems(open, map)).toEqual([
			{ id: 'wing_ig', title: 'Wing IG' },
			{ id: 'zeta', title: 'Zeta' }
		]);
		expect(addedItems(matrix, map)).toEqual([]);
		expect(addedItems(open, undefined)).toEqual([]);
	});

	it('mints an added id from the title, past every id taken', () => {
		const none = () => false;
		expect(addedId('Wing IG', none)).toBe('wing_ig');
		expect(addedId('  Exec / Aide / CAG ', none)).toBe('exec_aide_cag');
		expect(addedId('Café Crème', none)).toBe('cafe_creme');
		expect(addedId('333 TRS', none)).toBe('item_333_trs');
		expect(addedId('—', none)).toBe('item');
		const taken = new Set(['wing_ig', 'wing_ig_2']);
		expect(addedId('Wing IG', (id) => taken.has(id))).toBe('wing_ig_3');
	});

	it('commits one member into the map and leaves the rest as spelled', () => {
		expect(commitMember({ a: true }, 'b', { note: 'x' })).toEqual({ a: true, b: { note: 'x' } });
		expect(commitMember({ a: true, b: { note: 'x' } }, 'b', undefined)).toEqual({ a: true });
		expect(commitMember({ a: true }, 'a', undefined)).toBeUndefined();
		expect(commitMember(undefined, 'a', true)).toEqual({ a: true });
	});
});

describe('pastedGrid + pastedCell', () => {
	it('reads cells off tabs, and off lines only where the clipboard carries a table', () => {
		expect(pastedGrid('a\tb\r\nc\td\r\n')).toEqual([
			['a', 'b'],
			['c', 'd']
		]);
		expect(pastedGrid('a\nb', '<table><tr><td>a</td></tr><tr><td>b</td></tr></table>')).toEqual([
			['a'],
			['b']
		]);
		expect(pastedGrid('a\nb', '<p>a</p><p>b</p>')).toBeUndefined();
		expect(pastedGrid('one cell')).toBeUndefined();
	});

	it('answers a cell by its column’s type, and nothing where the text is not one it holds', () => {
		const cell = (type: string, raw: string, extra: Partial<QuillFieldSchema> = {}) =>
			pastedCell({ type, ...extra } as QuillFieldSchema, raw);
		expect(cell('number', ' 1,200.5 ')).toEqual({ value: 1200.5 });
		expect(cell('integer', '$1,200')).toEqual({ value: 1200 });
		expect(cell('number', '0,500')).toEqual({ value: 0.5 });
		expect(cell('number', 'abc')).toBeUndefined();
		expect(cell('integer', '1.5')).toBeUndefined();
		expect(cell('number', '')).toEqual({ value: undefined });
		expect(cell('boolean', 'TRUE')).toEqual({ value: true });
		expect(cell('boolean', '')).toBeUndefined();
		expect(cell('enum', 'EDITOR', { values: ['author', 'editor'] })).toEqual({ value: 'editor' });
		expect(cell('enum', 'nobody', { values: ['author', 'editor'] })).toBeUndefined();
		expect(cell('date', '2026-01-05')).toEqual({ value: '2026-01-05' });
		expect(cell('date', '01/05/2026')).toBeUndefined();
		// Plain words, never markdown.
		expect(cell('richtext', '*x*')).toEqual({ value: declaredContent('*x*', false) });
	});
});

describe('fieldDomIds', () => {
	it('is INJECTIVE — a key that differs by one character keeps its own id', () => {
		// The hand-written pairs a plain replace-with-dash would collapse (the key's own
		// separator against a literal dash, the body sentinel against a field of that
		// name), plus the shapes the real key space actually mints.
		const keys = [
			'document:subject',
			'document-subject',
			'document:$body',
			'document:_body',
			'a:b-c',
			'a-b:c',
			'card1:x',
			'card1:x-',
			'card:1:x',
			fieldKeyToString({ field: 'memo_for' }),
			fieldKeyToString({ card: 'c1', field: 'subject' }),
			fieldKeyToString({ card: 'c1' }),
			fieldKeyToString({ card: 2, field: 'subject' })
		];
		const ids = keys.map((k) => fieldDomIds('u1', k).control);
		expect(new Set(ids).size).toBe(keys.length);
	});
});
