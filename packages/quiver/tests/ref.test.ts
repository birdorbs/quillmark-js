import { describe, it, expect } from 'vitest';
import { parseQuillRef } from '../src/ref.js';
import { coded } from './helpers/coded.js';

describe('parseQuillRef', () => {
	it.each([
		['showcase', { name: 'showcase' }],
		['showcase@1.2.3', { name: 'showcase', selector: '1.2.3' }],
		['borb.usaf_memo@1.2', { collection: 'borb', name: 'usaf_memo', selector: '1.2' }]
	])('parses %s', (ref, want) => expect(parseQuillRef(ref)).toEqual(want));

	it.each(['showcase@1', 'borb.showcase@2'])('names the selector of %s, a major alone', (ref) =>
		expect(() => parseQuillRef(ref)).toThrow(coded('invalid_ref', `"${ref.split('@')[1]}"`))
	);

	it.each(['', 'foo@', 'foo@^1', 'foo@1.2.3-beta', 'a.b.c', '../foo', 'MyQuill', 'a'.repeat(65)])(
		'rejects %j',
		(ref) => expect(() => parseQuillRef(ref)).toThrow(coded('invalid_ref'))
	);
});
