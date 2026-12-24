// The projection’s join, ordering and layout, with no runes and no Document.
import { fieldDomIds } from '$lib/visual/domid';
import { fieldKeyToString } from '$lib/visual/diagnostics';
import { describe, it, expect } from 'vitest';
import type { QuillFieldSchema } from '@quillmark/wasm';
import {
	controlKind,
	fieldModels,
	groupOrder,
	groupLabel,
	groupSections,
	objectSections,
	initialExpandedGroup,
	placeFields,
	cardTitle,
	variantMember,
	variantCells,
	shortCell,
	arrayLayout,
	schemaAt,
	matrixMembers,
	matrixHeld,
	own,
	memberWrite,
	commitMember,
	optionalCell,
	baseType,
	declaredContent,
	printedText,
	resolveBodyGhost,
	addedItems,
	addedId,
	matrixDeclares,
	matrixEmpty,
	pastedGrid,
	pastedCell
} from '$lib/visual/structure';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { quill } from '../helpers/fixtures.js';

const f = (over: Partial<QuillFieldSchema>): QuillFieldSchema =>
	({ type: 'text', ...over }) as QuillFieldSchema;

describe('controlKind', () => {
	it('maps each field type to its control', () => {
		expect(controlKind(f({ type: 'richtext', shape: 'blocks' }))).toBe('prose');
		expect(controlKind(f({ type: 'text', shape: 'lines' }))).toBe('prose');
		expect(controlKind(f({ type: 'text' }))).toBe('prose');
		expect(controlKind(f({ type: 'enum', values: ['a'] }))).toBe('enum');
		expect(controlKind(f({ type: 'number' }))).toBe('number');
		expect(controlKind(f({ type: 'integer' }))).toBe('number');
		expect(controlKind(f({ type: 'boolean' }))).toBe('boolean');
		expect(controlKind(f({ type: 'date' }))).toBe('date');
		expect(controlKind(f({ type: 'datetime' }))).toBe('date');
		expect(controlKind(f({ type: 'array' }))).toBe('array');
		expect(controlKind(f({ type: 'object' }))).toBe('object');
		// Its own control, never the trailing arm's text input over a namespace.
		expect(controlKind(f({ type: 'matrix', members: {} }))).toBe('matrix');
		// A type this build does not know takes the text input.
		expect(controlKind(unknownType({ type: 'rune' }))).toBe('text');
	});
});

/** A schema whose `type` the boundary's union does not declare. */
const unknownType = (over: Record<string, unknown>): QuillFieldSchema =>
	over as unknown as QuillFieldSchema;

describe('variantMember + variantCells', () => {
	const schema = f({
		type: 'enum',
		values: ['plain', 'rich'],
		variants: { rich: { note: f({ type: 'text' }) } }
	});

	it('reads the authored discriminant, and falls back to the ghosted default', () => {
		expect(variantMember({ value: 'rich' }, 'plain')).toBe('rich');
		// Unset draws the world the document renders as, not nothing: an unset field
		// resolves its `default:`, so hiding that world's cells would print answers the
		// form never asked for.
		expect(variantMember(undefined, 'plain')).toBe('plain');
		// A container carrying answers but no discriminant is unset too, and Quillmark
		// resolves it the same way.
		expect(variantMember({ note: 'x' }, 'plain')).toBe('plain');
	});

	it('answers cells only where that world declares them', () => {
		expect(variantCells(schema, 'rich')).toEqual({ note: f({ type: 'text' }) });
		expect(variantCells(schema, 'plain')).toBeUndefined();
		expect(variantCells(schema, undefined)).toBeUndefined();
	});
});

describe('titleText + cardTitle', () => {
	it('rename wins, then the kind’s title, then the first short text cell, then the kind', () => {
		const fields = {
			tone: f({ type: 'enum', values: ['a'] }),
			heading: f({ type: 'text' }),
			lead: f({ type: 'richtext' })
		};
		const titled = { fields, title: 'Routing indorsement' };
		const untitled = { fields };
		const values = { tone: 'a', heading: 'Findings' };
		expect(cardTitle(titled, 'indorsement', values, 'Custom')).toBe('Custom');
		// A kind declaring `title` names every instance with it, whatever each one holds.
		expect(cardTitle(titled, 'indorsement', values, '')).toBe('Routing indorsement');
		// One declaring none names each from its own values: the enum is not a text
		// cell, and an empty heading names the card by its kind, not by the next cell.
		expect(cardTitle(untitled, 'section', values, undefined)).toBe('Findings');
		expect(cardTitle(untitled, 'section', { heading: ' ', lead: 'A lead' }, undefined)).toBe(
			'Section'
		);
		expect(cardTitle(untitled, 'section_card', {}, undefined)).toBe('Section card');
		expect(cardTitle(undefined, 'legacy_kind', values, undefined)).toBe('Legacy kind');
	});
});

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

describe('initialExpandedGroup', () => {
	const sec = (group: string | undefined) =>
		({ group, label: group ?? '', fields: [] }) as ReturnType<typeof groupSections>[number];

	it('opens the first group in order', () => {
		expect(initialExpandedGroup([sec('a')], false)).toBe('a');
		expect(initialExpandedGroup([sec('a'), sec('b')], false)).toBe('a');
	});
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

describe('objectSections', () => {
	const obj = (extra: Partial<QuillFieldSchema> = {}) =>
		f({ type: 'object', properties: { a: f({}) }, ...extra });
	const sections = (fields: Record<string, QuillFieldSchema>) =>
		objectSections(fieldModels({ fields }));

	it('panels each top-level object, headed by it, after one unframed section', () => {
		const out = sections({
			first: obj({ title: 'First' }),
			note: f({}),
			second: obj(),
			rows: f({ type: 'array', items: obj() })
		});
		expect(out.map((s) => [s.group, s.label, s.head?.name])).toEqual([
			[undefined, '', undefined],
			['first', 'First', 'first'],
			['second', 'Second', 'second']
		]);
		expect(out[0].fields.map((m) => m.name)).toEqual(['note', 'rows']);
	});
});

describe('groupOrder', () => {
	it('takes the typed ui.groups registry, in registry order', () => {
		const schema = {
			fields: { a: f({ ui: { group: 'two' } }) },
			ui: { groups: { one: {}, two: {} } }
		} as unknown as Parameters<typeof groupOrder>[0];
		expect(groupOrder(schema)).toEqual(['one', 'two']);
	});
});

describe('against the real showcase schema', () => {
	it('sections every field into the declared group order, losing none', () => {
		const schema = quill().schema.main;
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

// The empty body's ghost, by precedence. The mounted rungs below the default are
// `ghosts.svelte.test.ts`'s.
describe('resolveBodyGhost', () => {
	const BUILT_IN = DEFAULT_VISUAL_STRINGS.bodyGhost;

	it('prefers a resolved `default:` over every invitation', () => {
		// The default is the only ghost that describes the render, so wording never
		// displaces it; a consumer cannot hide what prints when nothing is written.
		expect(resolveBodyGhost('THE DEFAULT', 'witty', BUILT_IN)).toBe('THE DEFAULT');
	});
});

// The `?` moves the render floor and nothing else, so an optional cell reads as its
// base type everywhere a type is read.
describe('optional cells', () => {
	const bases = [
		'text',
		'number',
		'integer',
		'boolean',
		'date',
		'datetime',
		'richtext',
		'enum',
		'array'
	] as const;

	it('take their base type’s control', () => {
		for (const base of bases) {
			const plain = f({ type: base, values: ['a'], items: f({}) });
			const optional = f({ type: `${base}?`, values: ['a'], items: f({}) });
			expect(controlKind(optional), base).toBe(controlKind(plain));
			expect(baseType(optional)).toBe(base);
			expect(optionalCell(optional)).toBe(true);
			expect(optionalCell(plain)).toBe(false);
		}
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

describe('arrayLayout', () => {
	const short = {
		name: f({ type: 'text' }),
		role: f({ type: 'enum', values: ['a'] }),
		since: f({ type: 'date' }),
		lead: f({ type: 'boolean' }),
		n: f({ type: 'integer' }),
		tag: f({ type: 'text' }),
		line: f({ type: 'richtext' })
	};
	const arr = (properties: Record<string, QuillFieldSchema>, layout?: 'table') =>
		({
			type: 'array',
			items: { type: 'object', properties },
			ui: layout ? { layout } : undefined
		}) as QuillFieldSchema;

	it('answers table only where the array asks and every cell is short', () => {
		expect(arrayLayout(arr(short, 'table'))).toBe('table');
		expect(arrayLayout(arr(short))).toBe('list');
		for (const [k, sub] of Object.entries(short)) expect(shortCell(sub), k).toBe(true);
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
	it('reads the roster by own keys, in declaration order', () => {
		expect(matrixMembers({ b: 'B', a: 'A' })).toEqual([
			{ id: 'b', title: 'B' },
			{ id: 'a', title: 'A' }
		]);
		expect(matrixMembers(undefined)).toEqual([]);
	});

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
			'main:subject',
			'main-subject',
			'main:$body',
			'main:_body',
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
