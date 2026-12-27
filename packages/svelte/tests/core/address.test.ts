// address.ts: the one hop between the `DocPath` grammar and the `Addr` the document
// verbs take, both directions. Pure address math, no document and no surface.
import { describe, it, expect } from 'vitest';
import {
	fieldPathForAddr,
	addrForFieldPath,
	nestedAddrForFieldPath,
	nearestAddrForFieldPath,
	cardPath
} from '$lib/core/address.js';

describe('fieldPathForAddr', () => {
	it('maps the body and fields of the document card', () => {
		expect(fieldPathForAddr({}, [])).toBe('document.body');
		expect(fieldPathForAddr({ field: 'subject' }, [])).toBe('document.subject');
	});

	it('addresses by absolute index across interleaved kinds — no per-kind counting', () => {
		const kinds = ['note', 'indorsement', 'note', 'indorsement'];
		// The 2nd indorsement sits at absolute index 3 and is addressed as [3].
		expect(fieldPathForAddr({ card: 1, field: 'from' }, ['indorsement', 'indorsement'])).toBe(
			'cards.indorsement[1].from'
		);
		expect(fieldPathForAddr({ card: 3, field: 'from' }, kinds)).toBe('cards.indorsement[3].from');
		expect(fieldPathForAddr({ card: 2 }, kinds)).toBe('cards.note[2].body');
	});

	it('descends from the field by steps, in the region and diagnostic spelling', () => {
		expect(fieldPathForAddr({ field: 'contact' }, [], ['email'])).toBe('document.contact.email');
		expect(fieldPathForAddr({ field: 'keywords' }, [], [0])).toBe('document.keywords[0]');
		expect(fieldPathForAddr({ card: 0, field: 'refs' }, ['note'], [2, 'org'])).toBe(
			'cards.note[0].refs[2].org'
		);
		expect(fieldPathForAddr({ card: 0 }, ['note'], ['x'])).toBeUndefined();
	});
});

describe('cardPath', () => {
	it('names the CARD, not the body leaf inside it', () => {
		const kinds = ['note', 'indorsement'];
		expect(cardPath(1, kinds)).toBe('cards.indorsement[1]');
	});
});

describe('addrForFieldPath', () => {
	it('rejects a path that names no single commit address', () => {
		// A nested / array-element path, a field-rooted one, and a malformed one.
		expect(addrForFieldPath('document.keywords.0')).toBeUndefined();
		expect(addrForFieldPath('recipients[0].name')).toBeUndefined();
		expect(addrForFieldPath('')).toBeUndefined();
		expect(addrForFieldPath('cards.indorsement[x].from')).toBeUndefined();
		expect(addrForFieldPath('cards.indorsement[-1].from')).toBeUndefined();
	});

	it('round-trips every routable address', () => {
		const kinds = ['note', 'indorsement', 'indorsement'];
		for (const addr of [{}, { field: 'subject' }, { card: 1, field: 'from' }, { card: 2 }]) {
			const path = fieldPathForAddr(addr, kinds);
			expect(path).toBeDefined();
			expect(addrForFieldPath(path!)).toEqual(addr);
		}
		// And the card form, whose inverse is the field-less addr.
		expect(addrForFieldPath(cardPath(1, kinds)!)).toEqual({ card: 1 });
	});
});

describe('nestedAddrForFieldPath', () => {
	it('reads a property path as a string step, and a mixed path rung by rung', () => {
		// The `PathStep[]` grammar `reader.getContentAt` walks: an index a number, a key a
		// string, in the order the address spells them.
		expect(nestedAddrForFieldPath('document.contact.email')).toEqual({
			field: { field: 'contact' },
			steps: ['email']
		});
		expect(nestedAddrForFieldPath('document.vectors[0].tours[2].title')).toEqual({
			field: { field: 'vectors' },
			steps: [0, 'tours', 2, 'title']
		});
		expect(nestedAddrForFieldPath('cards.indorsement[1].signature_block[2]')).toEqual({
			field: { card: 1, field: 'signature_block' },
			steps: [2]
		});
		expect(nestedAddrForFieldPath('document.checks.fonts.note')).toEqual({
			field: { field: 'checks' },
			steps: ['fonts', 'note']
		});
	});

	it('reads a dotted trailing digit as a key, never as an index', () => {
		// The grammar spells an index bracketed; a dotted digit is a property name the
		// schema check downstream will refuse.
		expect(nestedAddrForFieldPath('document.keywords.0')).toEqual({
			field: { field: 'keywords' },
			steps: ['0']
		});
	});
});

describe('nearestAddrForFieldPath', () => {
	it('is `addrForFieldPath` wherever the path names a commit address', () => {
		for (const path of [
			'document.body',
			'document.subject',
			'cards.indorsement[1].from',
			'cards.indorsement[1].body',
			'cards.indorsement[1]',
			// Field-rooted and malformed: no prefix to truncate to.
			'recipients[0].name',
			'',
			'cards.indorsement[x].from'
		]) {
			expect(nearestAddrForFieldPath(path)).toEqual(addrForFieldPath(path));
		}
	});

	it('truncates an object property and an array element to their field', () => {
		expect(nearestAddrForFieldPath('document.contact.email')).toEqual({ field: 'contact' });
		// A variant cell reads the same way: the container commits whole, so the field
		// that draws the cell is the address a click or a diagnostic on it lands.
		expect(nearestAddrForFieldPath('document.handling.controlled_by')).toEqual({
			field: 'handling'
		});
		expect(nearestAddrForFieldPath('document.keywords[0]')).toEqual({ field: 'keywords' });
		expect(nearestAddrForFieldPath('cards.indorsement[1].contact.email')).toEqual({
			card: 1,
			field: 'contact'
		});
		expect(nearestAddrForFieldPath('cards.indorsement[1].refs[2].title')).toEqual({
			card: 1,
			field: 'refs'
		});
	});
});
