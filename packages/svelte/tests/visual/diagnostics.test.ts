// Routing and merging diagnostics. The path to key walk is `core/`’s and is tested there.
import { describe, it, expect } from 'vitest';
import type { Diagnostic } from '@quillmark/wasm';
import {
	fieldKeyToString,
	splitDeep,
	unrouted,
	routeAndResolve,
	mergeDiagnostics,
	unresolvedRefs,
	type FieldKey
} from '$lib/visual/diagnostics';

const err = (message: string, path?: string): Diagnostic => ({ severity: 'error', message, path });
const warn = (message: string, path?: string): Diagnostic => ({
	severity: 'warning',
	message,
	path
});

describe('routeAndResolve', () => {
	const cardIds = ['c0', 'c1'];

	it('routes a mix of document and card paths to the live stable-id keying', () => {
		const out = routeAndResolve(
			[err('e0', 'document.subject'), err('e1', 'cards.indorsement[1].from')],
			cardIds
		);
		expect(out).toEqual([
			{ key: { field: 'subject' }, diagnostic: err('e0', 'document.subject') },
			{ key: { card: 'c1', field: 'from' }, diagnostic: err('e1', 'cards.indorsement[1].from') }
		]);
	});

	it('drops rather than mis-routes: no path, an unplaceable path, an out-of-range card', () => {
		expect(
			routeAndResolve(
				[
					{ severity: 'error', message: 'no path' },
					// Field-rooted: no prefix names an address, so there is nothing to
					// truncate to. A malformed path parses to nothing at all.
					err('unplaceable', 'recipients[0].name'),
					err('malformed', 'cards.indorsement[x].from'),
					err('gone', 'cards.indorsement[9].from'),
					// Truncation keeps the stale index for `resolveCardKey` to drop.
					err('gone nested', 'cards.indorsement[9].contact.email')
				],
				cardIds
			)
		).toEqual([]);
	});
});

describe('mergeDiagnostics', () => {
	it('keeps one message failing two cells of one container, the key being the field', () => {
		// Both rows key `document:appendices`; only the path tells them apart, and the walk
		// past the field is the path's. Deduping without it draws on the first row alone.
		const m = mergeDiagnostics([
			{
				key: { field: 'appendices' } as FieldKey,
				diagnostic: err('expected integer', 'document.appendices[0].entries[0].page')
			},
			{
				key: { field: 'appendices' } as FieldKey,
				diagnostic: err('expected integer', 'document.appendices[1].entries[0].page')
			}
		]);
		expect(m.get('document:appendices')?.map((d) => d.path)).toEqual([
			'document.appendices[0].entries[0].page',
			'document.appendices[1].entries[0].page'
		]);
	});
});

describe('the walk inside a field', () => {
	it('splits one rung: what anchors here, and what steps on, bucketed by its next step', () => {
		const split = splitDeep([
			{ steps: [], diagnostic: err('here') },
			{ steps: [0, 'page'], diagnostic: err('row0') },
			{ steps: [0, 'note'], diagnostic: err('row0b') },
			{ steps: [2], diagnostic: err('row2') }
		]);
		expect(split.here).toEqual([err('here')]);
		expect([...split.below.keys()]).toEqual([0, 2]);
		expect(split.below.get(0)).toEqual([
			{ steps: ['page'], diagnostic: err('row0') },
			{ steps: ['note'], diagnostic: err('row0b') }
		]);
		expect(split.below.get(2)).toEqual([{ steps: [], diagnostic: err('row2') }]);
	});

	it('hands back what a rung cannot route on, so nothing is lost on the way down', () => {
		const split = splitDeep([
			{ steps: [], diagnostic: err('here') },
			{ steps: [0, 'x'], diagnostic: err('held') },
			{ steps: [9, 'x'], diagnostic: err('gone') }
		]);
		expect(unrouted(split, (step) => step === 0)).toEqual([err('here'), err('gone')]);
	});
});

describe('a paper’s warnings', () => {
	it('a reference naming nothing gives its key to the leaf that holds it', () => {
		const lost = (path: string, key: string): Diagnostic => ({
			...warn('unresolved', path),
			code: 'ref::unresolved',
			args: { key }
		});
		const keys = unresolvedRefs(
			[lost('document.body', 'a'), lost('document.body', 'b'), lost('cards.note[0].body', 'c')],
			['c0']
		);
		expect(keys.get(fieldKeyToString({}))).toEqual(new Set(['a', 'b']));
		expect(keys.get(fieldKeyToString({ card: 'c0' }))).toEqual(new Set(['c']));
	});
});
