// The boundary facts `FormatDiagnostic` is written against: what a validation
// diagnostic carries beyond its English, and what the parse lane does not. Both are
// upstream's shape rather than this package's, so they are asserted rather than
// assumed: the doc on that hook tells a consumer which fields to word a sentence
// from, and it is only sound advice while these hold.
import { describe, it, expect } from 'vitest';
import type { Diagnostic } from '@quillmark/wasm';
import { core, quill, quillFromYaml } from '../helpers/fixtures.js';
import { routeAndResolve } from '$lib/visual/diagnostics';
import { DEFAULT_VISUAL_STRINGS, diagnosticText } from '$lib/visual/strings';

describe('what a Diagnostic carries', () => {
	it('hands the validation lane the offending value under `args`', () => {
		const q = quill();
		const doc = q.seedDocument();
		doc.unchecked.storeField('status', 'NOT_AN_OPTION');
		doc.unchecked.storeField('font_size', 'not a number');

		const byCode = new Map(q.validate(doc).map((d) => [d.code, d]));

		// The constraint and the value, keyed: what lets a formatter say "pick one of
		// these" in another language without parsing the English it was handed.
		const enumViolation = byCode.get('validation::enum_violation');
		expect(enumViolation?.args?.value).toBe('NOT_AN_OPTION');
		expect(enumViolation?.args?.allowed).toContain('in_review');

		// `sourceToken` is the authored token verbatim, which is the half the document
		// at `path` cannot supply: validation runs post-coercion.
		const typeMismatch = byCode.get('validation::type_mismatch');
		expect(typeMismatch?.args?.expected).toBe('number');
		expect(typeMismatch?.args?.actual).toBe('string');
		expect(typeMismatch?.args?.sourceToken).toContain('not a number');

		doc.free();
	});

	it('anchors an ERROR deeper than any commit address, which is what routing truncates for', () => {
		// The deep-anchor class is not obligation warnings alone: `validate` walks into
		// object properties and array elements, so a coercion failure inside a subform
		// anchors where `Addr` cannot reach. `nearestAddrForFieldPath` exists for this.
		const q = quill();
		const doc = q.seedDocument();
		doc.unchecked.storeField('contact', { name: 'x', email: 'y', listed: 'not-a-boolean' });
		doc.unchecked.storeField('revisions', [{ note: 'n', pages: 'not-an-integer' }]);

		const deep = q
			.validate(doc)
			.filter((d) => d.severity === 'error')
			.map((d) => d.path);
		expect(deep).toEqual(['main.contact.listed', 'main.revisions[0].pages']);

		// And they land, rather than dropping by shape: the property under its subform's
		// field, the element's property under its repeater's.
		expect(routeAndResolve(q.validate(doc), []).map((r) => r.key)).toEqual([
			{ field: 'contact' },
			{ field: 'revisions' }
		]);

		doc.free();
	});

	it('keeps the parse lane engine text out of `args`, which names the block only', () => {
		// The permanent fallback arm. `args` names the block and stops there, the failure
		// being placed on `location` in the document's own coordinates, so the parser's
		// own sentence is reachable only as `message` and returning `undefined` from a
		// formatter is the correct answer rather than a concession.
		let thrown: unknown;
		try {
			core.Document.parse('~~~\n$quill: showcase@1.0.0\ntitle: [unclosed\n~~~\n\nBody.\n');
		} catch (e) {
			thrown = e;
		}
		const diagnostics = (thrown as { diagnostics?: Diagnostic[] } | undefined)?.diagnostics;
		expect(diagnostics?.length).toBeGreaterThan(0);
		const parse = diagnostics![0];
		expect(parse.message).toContain('unclosed bracket');
		expect(parse.path).toBeUndefined();
		expect(Object.keys(parse.args ?? {}).sort()).toEqual(['blockIndex']);
		// The document's own line, not the block's: the `title:` line of the source.
		expect(parse.location).toMatchObject({ file: 'input.md', line: 3 });
	});
});

describe('a refused write', () => {
	const said = (field: string, value: unknown) => {
		const q = quill();
		const doc = q.seedDocument();
		try {
			q.writer(doc).set(field, value);
		} catch (e) {
			const [d] = (e as { diagnostics: Diagnostic[] }).diagnostics;
			return diagnosticText(d, undefined, DEFAULT_VISUAL_STRINGS);
		} finally {
			doc.free();
		}
		throw new Error(`${field} took ${JSON.stringify(value)}`);
	};

	it('is worded by the type it missed, inside a container too', () => {
		const { diagTypeMismatch, diagRefused } = DEFAULT_VISUAL_STRINGS;
		expect(said('font_size', 'x')).toBe(diagTypeMismatch('number'));
		expect(said('revisions', [{ pages: 'x' }])).toBe(diagTypeMismatch('integer'));
		expect(said('contact', 'x')).toBe(diagRefused);
	});
});

it('words a number past a bound by the bounds its field declares', () => {
	const q = quillFromYaml(`quill:
  name: bounds
  version: 1.0.0
  backend: typst
  description: Bounded numbers
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      low: { type: number, min: 1, default: 2 }
      high: { type: integer, max: 9 }
      both: { type: integer, min: 1, max: 9, default: 2 }
`);
	const doc = q.seedDocument();
	doc.unchecked.storeField('low', 0);
	doc.unchecked.storeField('high', 10);
	doc.unchecked.storeField('both', 10);
	const { diagOutOfRange } = DEFAULT_VISUAL_STRINGS;
	const said = q
		.validate(doc)
		.filter((d) => d.severity === 'error')
		.map((d) => diagnosticText(d, undefined, DEFAULT_VISUAL_STRINGS));
	expect(said.sort()).toEqual(
		[diagOutOfRange(1, undefined), diagOutOfRange(undefined, 9), diagOutOfRange(1, 9)].sort()
	);
	doc.free();
	q.free();
});

it('words a list in a field of lines as a value it cannot hold, bold being one it can', () => {
	const q = quillFromYaml(`quill:
  name: lines
  version: 1.0.0
  backend: typst
  description: A field of lines
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      address: { type: richtext, shape: lines }
`);
	const doc = q.seedDocument();
	const said = (value: string) => {
		doc.unchecked.storeField('address', core.importMarkdown(value).content);
		return q
			.validate(doc)
			.filter((d) => d.path === 'main.address' && d.severity === 'error')
			.map((d) => [d.code, diagnosticText(d, undefined, DEFAULT_VISUAL_STRINGS)]);
	};
	expect(said('**1 Main St**')).toEqual([]);
	expect(said('- one\n- two')).toEqual([
		['validation::not_lines', DEFAULT_VISUAL_STRINGS.diagRefused]
	]);
	doc.free();
});
