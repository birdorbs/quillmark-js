// The provenance channel's pure half: the resolved rows keyed as the editor reads them, and what
// of one a control ghosts. The rows a real schema resolves to are read by the mounted suites.
import { describe, it, expect } from 'vitest';
import type { ResolvedField, Resolved } from '@quillmark/wasm';
import {
	provenanceMap,
	resolvedByCardIndex,
	ghostDefault,
	stringifyGhost
} from '$lib/visual/structure';

const row = (name: string, value: unknown, source: ResolvedField['source']): ResolvedField => ({
	name,
	value,
	source
});

describe('resolvedByCardIndex', () => {
	// Array position 1 carries document index 2; the map keys on `index`, and one
	// entry carries both channels (fields and the `body` sibling).
	const resolved = {
		main: { fields: [], body: null },
		cards: [
			{
				kind: 'k',
				index: 0,
				fields: [row('x', 1, 'authored')],
				body: row('body', 'B0', 'default')
			},
			{ kind: 'k', index: 2, fields: [row('y', 2, 'default')], body: null }
		]
	} as unknown as Resolved;

	it('keys cards by document index, not array position', () => {
		const byCard = resolvedByCardIndex(resolved);
		expect(byCard.get(0)?.fields[0]?.name).toBe('x');
		expect(byCard.get(2)?.fields[0]?.name).toBe('y');
		expect(byCard.get(0)?.body?.value).toBe('B0');
		expect(byCard.get(2)?.body).toBeNull();
		expect(byCard.get(5)).toBeUndefined();
		expect(resolvedByCardIndex(undefined).size).toBe(0);
	});
});

// The two halves of the ghost projection every control and the body leaf share:
// `ghostDefault` decides whether a row ghosts, `stringifyGhost` whether it has a
// text form to show.
describe('the ghost projection', () => {
	it('ghosts a row resolved to its default, and none the document answers', () => {
		const rows = provenanceMap([row('unset', 'x', 'default'), row('set', 'x', 'authored')]);
		expect(ghostDefault(rows.unset)).toBe('x');
		expect(ghostDefault(rows.set)).toBeUndefined();
		expect(ghostDefault(rows.missing)).toBeUndefined();
	});

	it('renders a scalar ghost as text and declines an object one', () => {
		expect(stringifyGhost('Write it here')).toBe('Write it here');
		expect(stringifyGhost(12)).toBe('12');
		expect(stringifyGhost(undefined)).toBeUndefined();
		// Only text ghosts render a placeholder: a richtext body resolves to a text
		// render, so an object-shaped default is not one.
		expect(stringifyGhost({ lines: [] })).toBeUndefined();
	});
});
