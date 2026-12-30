// The bibliography scanner: what it lists out of BibTeX as people keep it, and that it answers
// for anything at all.
import { describe, it, expect } from 'vitest';
import { bibEntries, bibParts, writeEntry } from '$lib/core/codec/bibtex.js';

describe('an entry', () => {
	it('gives its key, its family names, its title and its year', () => {
		const [entry] = bibEntries(`@article{vaswani2017,
			title  = {Attention Is All You Need},
			author = {Vaswani, Ashish and Noam Shazeer and {van der Berg}, Jan},
			year   = 2017,
		}`);
		expect(entry).toEqual({
			key: 'vaswani2017',
			authors: ['Vaswani', 'Shazeer', 'van der Berg'],
			title: 'Attention Is All You Need',
			year: '2017'
		});
	});
});

describe('a source', () => {
	it('lists its entries in order, and no string, preamble or comment', () => {
		const source = `@string{nips = {NeurIPS}} @preamble{"x"} @comment{@article{no, title={No}}}
			% a line of prose
			@misc{one, title = {A {nested, @brace} title}, journal = nips # " 30"}
			@misc(two, title = {Parens})`;
		expect(bibEntries(source).map((e) => e.key)).toEqual(['one', 'two']);
	});

	it.each([
		'',
		'no entries',
		'@',
		'@article',
		'@article{',
		'@article{k',
		'@article{k, title = {open',
		'@article{k, title = "open',
		'@article{k title author}',
		'@article{, title = {no key}}',
		'}}}@@{{{'
	])('answers for %j without judging it', (source) => {
		expect(Array.isArray(bibEntries(source))).toBe(true);
	});
});

it.each([
	'',
	'no work',
	'@string{a = {b}}\n@book{one, title = {A}}\n\n% @book{no,}\n@misc(two, title = {B}) tail',
	'@book{open, title = {A\n@misc{next, title = {B}}\n',
	'}}}@@{{{@article{'
])('the parts of %j join to it', (source) => {
	const parts = bibParts(source);
	expect(parts.map((p) => p.text).join('')).toBe(source);
	expect(parts.filter((p) => p.entry).map((p) => p.entry!.key)).toEqual(
		bibEntries(source).map((e) => e.key)
	);
});

describe('an entry written from a form', () => {
	const none = { title: '', authors: '', year: '', publisher: '', link: '' };
	const read = (fields: Partial<typeof none>, source = '') =>
		bibEntries(writeEntry({ ...none, ...fields }, source))[0]!;

	it.each([
		['Petrel, Jo', ['Petrel']],
		['Plover, Dana; Wigeon, Kim', ['Plover', 'Wigeon']],
		['Sandling, C., & Ruff, T.', ['Sandling', 'Ruff']],
		['Avocet, L., Curlew, S., & Dunlin, P.', ['Avocet', 'Curlew', 'Dunlin']],
		['Centers for Disease Control and Prevention', ['Centers for Disease Control and Prevention']]
	])('reads the authors of %j', (authors, families) => {
		expect(read({ title: 'T', authors }).authors).toEqual(families);
	});

	it('is one work whatever its fields hold', () => {
		const text = writeEntry({ ...none, title: 'A } {b \\ 50% @c{', link: 'https://a.org/}' }, '');
		expect(bibParts(text)).toHaveLength(1);
	});

	it('gives a link the scheme it lacks', () => {
		expect(writeEntry({ ...none, title: 'T', link: 'a.org/b' }, '')).toContain('{https://a.org/b}');
	});

	it('takes a key the source does not hold', () => {
		const first = writeEntry({ ...none, title: 'T', authors: 'Åström, Bo', year: '1994' }, '');
		const { key } = bibEntries(first)[0]!;
		expect(key).toMatch(/^[a-z0-9]+$/);
		expect(read({ title: 'T', authors: 'Åström, Bo', year: '1994' }, first).key).not.toBe(key);
	});
});
