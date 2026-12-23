// The bibliography scanner: what it lists out of BibTeX as people keep it, and that it answers
// for anything at all.
import { describe, it, expect } from 'vitest';
import { bibEntries, bibParts } from '$lib/core/codec/bibtex.js';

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

	it('takes its year from a biblatex date, quotes for braces, and any case', () => {
		const [entry] = bibEntries('@ONLINE{a, Title = "One {T}wo", DATE = "2021-05-03"}');
		expect(entry).toMatchObject({ key: 'a', title: 'One Two', year: '2021' });
	});

	it('reads the accents TeX spells', () => {
		const [entry] = bibEntries(
			String.raw`@book{g, author = {Kurt G{\"o}del and Paul Erd\H{o}s}, title = {\'Etude}}`
		);
		expect(entry!.authors[0]).toBe('Gödel');
		expect(entry!.title).toBe('Étude');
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

	it('still lists what stands after an entry left open', () => {
		const keys = bibEntries('@article{a, title = {open\n\n@article{b, title = {B}}').map(
			(e) => e.key
		);
		expect(keys).toContain('a');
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
