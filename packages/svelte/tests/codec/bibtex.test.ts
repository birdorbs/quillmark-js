// The bibliography scanner: what it lists out of BibTeX as people keep it, and that it answers
// for anything at all.
import { describe, it, expect } from 'vitest';
import {
	bibEntries,
	bibParts,
	bibStrings,
	editEntry,
	NO_SOURCE,
	readSource,
	writeEntry,
	type SourceFields
} from '$lib/core/codec/bibtex.js';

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
	const read = (fields: Partial<SourceFields>, source = '') =>
		bibEntries(writeEntry({ ...NO_SOURCE, ...fields }, source))[0]!;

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
		const text = writeEntry(
			{ ...NO_SOURCE, title: 'A } {b \\ 50% @c{', link: 'https://a.org/}' },
			''
		);
		expect(bibParts(text)).toHaveLength(1);
	});

	it('gives a link the scheme it lacks', () => {
		expect(writeEntry({ ...NO_SOURCE, title: 'T', link: 'a.org/b' }, '')).toContain(
			'{https://a.org/b}'
		);
	});

	it('takes a key the source does not hold', () => {
		const first = writeEntry({ ...NO_SOURCE, title: 'T', authors: 'Åström, Bo', year: '1994' }, '');
		const { key } = bibEntries(first)[0]!;
		expect(key).toMatch(/^[a-z0-9]+$/);
		expect(read({ title: 'T', authors: 'Åström, Bo', year: '1994' }, first).key).not.toBe(key);
	});
});

describe('an entry in the form', () => {
	const STRINGS = '@string{pub = {Teal Press}}\n@string{long = pub # " Books"}';
	const edit = (text: string, change: Partial<SourceFields>, source = '') => {
		const strings = bibStrings(source);
		const was = readSource(text, strings)!;
		return editEntry(text, was, { ...was, ...change }, strings);
	};
	const FULL = `@Article{roe:2020,
  Title     = {{DNA} and the {\\'e}l{\\'a}n of \\emph{Larus}},
  author    = {Ann Roe and {Gull and Tern, Inc.} and Doe, {Ben}},
  journal   = long,
  year      = 2020,
  volume    = {3}, number = 4,
  pages     = {12--34},
  month     = jan # "~1",
  keywords  = {a, {b}},
  doi       = {10.1000/a_b},
}`;

	it('reads as the text it prints', () => {
		expect(readSource(FULL, bibStrings(STRINGS))).toEqual({
			title: 'DNA and the élán of Larus',
			authors: 'Roe, Ann; Gull and Tern, Inc.; Doe, Ben',
			journal: 'Teal Press Books',
			year: '2020',
			volume: '3',
			issue: '4',
			pages: '12–34',
			publisher: '',
			link: '10.1000/a_b',
			doi: ''
		});
	});

	it('is the same text until a field is changed, and again once it is changed back', () => {
		expect(edit(FULL, {}, STRINGS)).toBe(FULL);
	});

	it.each<[Partial<SourceFields>, string, string]>([
		[{ title: 'RNA and the élán of Larus' }, '{DNA}', '{RNA}'],
		[{ title: 'DNA and the élán of Larus & co' }, '{Larus}', '{Larus} \\& co'],
		[{ authors: 'Roe, Ann; Gull and Tern, Inc.; Doe, Benjamin' }, 'Doe, {Ben}', 'Doe, Benjamin'],
		[
			{ authors: 'Doe, Ben; Coot' },
			'Ann Roe and {Gull and Tern, Inc.} and Doe, {Ben}',
			'Doe, {Ben} and {Coot}'
		],
		[{ journal: 'Tern' }, 'long', '{Tern}'],
		[{ issue: '' }, ', number = 4', ''],
		[{ pages: '12–35' }, '12--34', '12--35'],
		[{ publisher: 'P' }, 'a_b},\n}', 'a_b},\n  publisher = {P},\n}'],
		[{ link: 'a.org/x' }, 'doi       = {10.1000/a_b},', 'url = {https://a.org/x},']
	])('writes %j over what it changes and nothing else', (change, was, now) => {
		expect(edit(FULL, change, STRINGS)).toBe(FULL.replace(was, now));
	});

	it('closes in braces a value that stood in quotes', () => {
		expect(edit('@book{k, title = "A"}', { title: 'A "B"' })).toBe('@book{k, title = {A "B"}}');
	});

	it.each([
		['@book{k, title = {Broken}', 'left open'],
		['@book{k, title = {On $\\alpha$}}', 'mathematics'],
		['@book{k, title = {The \\TeX book}}', 'a command'],
		['@book{k, title = {T} stray}', 'text it does not read']
	])('is not read from %j', (text) => {
		expect(readSource(text)).toBeUndefined();
	});

	it('keeps the month of a date whose year is changed', () => {
		const text = '@online{k, title = {T}, date = {2019-05-03}}';
		expect(readSource(text)!.year).toBe('2019');
		expect(edit(text, { year: '2020' })).toBe(text.replace('2019', '2020'));
	});

	it('is an article once it is part of a journal, and a chapter stays one', () => {
		expect(edit('@book{k, title = {T}}', { journal: 'J' })).toBe(
			'@article{k, title = {T}, journal = {J}}'
		);
		expect(edit('@incollection{k, title = {T}}', { journal: 'J' })).toBe(
			'@incollection{k, title = {T}, booktitle = {J}}'
		);
	});

	it('reads back what a writer typed', () => {
		const typed: SourceFields = {
			title: 'A } {b \\ 50% of $5 ~ ^ @c{ # & _',
			authors: 'Petrel, Jo; Gull & Tern Co',
			journal: 'The {Coast}',
			year: '1994',
			volume: '2',
			issue: '3',
			pages: '4-5',
			publisher: 'Å & B',
			link: '10.1000/xyz',
			doi: ''
		};
		const text = writeEntry(typed, '');
		expect(bibParts(text)).toHaveLength(1);
		expect(readSource(text)).toEqual(typed);
	});
});
