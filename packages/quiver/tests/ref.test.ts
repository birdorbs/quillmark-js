import { describe, it, expect } from 'vitest';
import { parseQuillRef } from '../src/ref.js';
import { coded } from './helpers/coded.js';

describe('parseQuillRef', () => {
	it.each([
		['showcase', { name: 'showcase' }],
		['quill2024', { name: 'quill2024' }],
		['showcase@1.2', { name: 'showcase', selector: '1.2' }],
		['showcase@1.2.3', { name: 'showcase', selector: '1.2.3' }],
		['borb.usaf_memo@1.2', { collection: 'borb', name: 'usaf_memo', selector: '1.2' }]
	])('parses %s', (ref, want) => expect(parseQuillRef(ref)).toEqual(want));

	it.each(['showcase@1', 'showcase@0', 'borb.showcase@2'])(
		'names the selector of %s, a major alone',
		(ref) =>
			expect(() => parseQuillRef(ref)).toThrow(coded('invalid_ref', `"${ref.split('@')[1]}"`))
	);

	it.each([
		'',
		'@',
		'foo@',
		'@1.0',
		'foo@^1',
		'foo@1.2.3-beta',
		'foo!bar',
		'foo@1.2.3.4',
		'a.b.c',
		'.foo',
		'foo.',
		'a-b',
		'MyQuill',
		'_memo',
		'2memo',
		'a'.repeat(65),
		'foo@1.x'
	])('rejects %j', (ref) => expect(() => parseQuillRef(ref)).toThrow(coded('invalid_ref')));
});
