// The entries of a BibTeX source, for the list a citation is picked from. A small tolerant scan and
// no judge: it never decides what a key resolves to, which is the engine's (`ref::unresolved`,
// `bibliography::*`), and a source it cannot follow yields the entries it could. Also one entry as the
// fields a writer fills in (`readSource`), and those fields written back over it (`editEntry`).

/** One entry as a list draws it: each field plain text, `authors` the family names. */
export interface BibEntry {
	key: string;
	authors: string[];
	title?: string;
	year?: string;
}

/** Entries that are no work to cite. */
const ASIDE = new Set(['string', 'comment', 'preamble']);

/** Characters TeX spells by a command of their own. */
const LETTERS: Record<string, string> = {
	aa: 'å',
	AA: 'Å',
	ae: 'æ',
	AE: 'Æ',
	oe: 'œ',
	OE: 'Œ',
	o: 'ø',
	O: 'Ø',
	l: 'ł',
	L: 'Ł',
	ss: 'ß',
	i: 'i',
	j: 'j',
	textbackslash: '\\',
	textasciitilde: '~',
	textasciicircum: '^'
};

/** The combining mark each accent command sets over its letter. */
const ACCENTS: Record<string, string> = {
	'`': '\u0300',
	"'": '\u0301',
	'^': '\u0302',
	'~': '\u0303',
	'=': '\u0304',
	u: '\u0306',
	'.': '\u0307',
	'"': '\u0308',
	r: '\u030A',
	H: '\u030B',
	v: '\u030C',
	d: '\u0323',
	c: '\u0327',
	k: '\u0328',
	b: '\u0331'
};

/** Commands that only set how their argument looks, which a box of plain text leaves as it is. */
const STYLES = /^\\(?:emph|text(?:it|bf|sc|rm|tt|sf|sl|up|normal)|mkbibquote|enquote)\s*$/;

/** A stretch of TeX and the plain text it prints near enough to, empty where it prints none. */
interface Token {
	raw: string;
	text: string;
	/** The text is not what the page prints. */
	lossy?: boolean;
}

const TOKEN =
	/(?<math>\$(?=[^$]*\$))|\\(?<accent>[`'^~=."])\s*(?:\{\s*\\?(?<a1>\p{L})\s*\}|\\?(?<a2>\p{L}))|\\(?<mark>[uvHrcdkb])(?:\s*\{\s*\\?(?<m1>\p{L})\s*\}|\s+\\?(?<m2>\p{L}))|\\(?<letter>aa|AA|ae|AE|oe|OE|ss|[oOlLij]|textbackslash|textasciitilde|textasciicircum)(?![a-zA-Z])\s?|(?<command>\\[a-zA-Z]+\*?\s*)|\\(?<char>[\s\S])|(?<brace>[{}])|(?<space>[\s~]+)|(?<dash>---?)|[\s\S]/gu;

/** `tex` in stretches that join to it again: accents composed, braces and commands no text, a run of
 *  space one space, and none at either end. */
function tokens(tex: string): Token[] {
	const out: Token[] = [];
	let spaced: Token | undefined;
	let begun = false;
	for (const m of tex.matchAll(TOKEN)) {
		const raw = m[0];
		const g = m.groups!;
		const token: Token = { raw, text: raw };
		if (g.math) token.lossy = true;
		else if (g.accent) token.text = ((g.a1 ?? g.a2)! + ACCENTS[g.accent]).normalize('NFC');
		else if (g.mark) token.text = ((g.m1 ?? g.m2)! + ACCENTS[g.mark]).normalize('NFC');
		else if (g.letter) token.text = LETTERS[g.letter]!;
		else if (g.command) {
			token.text = '';
			token.lossy = !STYLES.test(raw);
		} else if (g.char) token.text = g.char.trim();
		else if (g.brace) token.text = '';
		else if (g.dash) token.text = raw.length > 2 ? '\u2014' : '\u2013';
		else if (g.space) token.text = begun && !spaced ? ' ' : '';
		if (token.text === ' ') spaced = token;
		else if (token.text) {
			spaced = undefined;
			begun = true;
		}
		out.push(token);
	}
	if (spaced) spaced.text = '';
	return out;
}

const plain = (tex: string): string =>
	tokens(tex)
		.map((t) => t.text)
		.join('')
		.normalize('NFC');

/** `text` split on ` and ` where no brace is open: a corporate author keeps its own. */
function people(text: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let from = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '{') depth++;
		else if (text[i] === '}') depth--;
		else if (depth === 0) {
			const m = /^\s+and\s+/i.exec(text.slice(i, i + 40));
			if (!m) continue;
			out.push(text.slice(from, i));
			i += m[0].length - 1;
			from = i + 1;
		}
	}
	out.push(text.slice(from));
	return out.map((name) => name.trim()).filter(Boolean);
}

/** The family name of `person`: what stands before a comma, the whole of a braced name, or the
 *  last word with the lowercase particles before it. */
function family(person: string): string {
	if (/^\{.*\}$/s.test(person)) return plain(person);
	const comma = person.indexOf(',');
	if (comma > 0) return plain(person.slice(0, comma));
	const words = plain(person).split(' ');
	let at = words.length - 1;
	while (at > 1 && /^\p{Ll}/u.test(words[at - 1]!)) at--;
	return words.slice(at).join(' ');
}

interface Field {
	/** Lowercase, as every name is compared. */
	name: string;
	/** Where its name starts, and its value starts and ends. */
	start: number;
	from: number;
	to: number;
	/** What `#` joins into its value: a delimited text, or a number or an `@string`'s name. */
	pieces: { text: string; bare: boolean }[];
}

/** One `@type{key, name = value, …}`. */
interface Block {
	type: string;
	key: string;
	/** Where the key ends. */
	head: number;
	fields: Field[];
	/** It was read to the delimiter that closes it, and nothing follows. */
	whole: boolean;
}

/** The block `source` opens with, which holds no key where `keyed` is false: an `@string`. */
function readBlock(source: string, keyed = true): Block | undefined {
	let i = 0;
	let open = true;
	const space = () => {
		while (i < source.length && /\s/.test(source[i]!)) i++;
	};
	const run = (stop: RegExp): string => {
		const from = i;
		while (i < source.length && !stop.test(source[i]!)) i++;
		return source.slice(from, i);
	};
	/** The text from the opening delimiter at `i` to its close, `i` left past it. */
	const group = (close: string): string => {
		const from = ++i;
		for (let depth = 0; i < source.length; i++) {
			const c = source[i]!;
			if (c === '\\') i++;
			else if (depth === 0 && c === close) return source.slice(from, i++);
			else if (c === '{') depth++;
			else if (c === '}') depth--;
		}
		open = false;
		return source.slice(from);
	};
	OPENING.lastIndex = 0;
	const opening = OPENING.exec(source);
	if (!opening) return undefined;
	i = OPENING.lastIndex;
	space();
	const key = keyed ? run(/[\s,{}()"@]/) : '';
	if (keyed && !key) return undefined;
	const head = i;
	const fields: Field[] = [];
	for (;;) {
		while (i < source.length && /[\s,]/.test(source[i]!)) i++;
		const start = i;
		const name = run(/[^\w-]/).toLowerCase();
		space();
		if (!name || source[i] !== '=') {
			i = start;
			break;
		}
		i++;
		space();
		const from = i;
		let to = i;
		const pieces: Field['pieces'] = [];
		for (;;) {
			space();
			const c = source[i];
			if (c === '{') pieces.push({ text: group('}'), bare: false });
			else if (c === '"') pieces.push({ text: group('"'), bare: false });
			else pieces.push({ text: run(/[\s,#{}()"]/), bare: true });
			to = Math.min(i, source.length);
			space();
			if (source[i] !== '#') break;
			i++;
		}
		fields.push({ name, start, from, to, pieces });
	}
	const close = opening[2] === '(' ? ')' : '}';
	return {
		type: opening[1]!.toLowerCase(),
		key,
		head,
		fields,
		whole: open && source[i] === close && i === source.length - 1
	};
}

/** The TeX a field holds, each `@string` of `strings` in place of its name. */
const texOf = (field: Field | undefined, strings?: ReadonlyMap<string, string>): string =>
	(field?.pieces ?? [])
		.map(({ text, bare }) => (bare ? (strings?.get(text.toLowerCase()) ?? text) : text))
		.join('');

/** The first field of `block` that has one of `names`, the names in turn. */
function fieldOf(block: Block, names: readonly string[]): Field | undefined {
	for (const name of names) {
		const field = block.fields.find((f) => f.name === name);
		if (field) return field;
	}
	return undefined;
}

const AUTHOR = ['author', 'editor'];
const YEAR = ['date', 'year'];

/** What a list draws of the entry `source` opens with. */
function scan(source: string): BibEntry | undefined {
	const block = readBlock(source);
	if (!block) return undefined;
	const title = plain(texOf(fieldOf(block, ['title'])));
	const year = /\d{4}/.exec(texOf(fieldOf(block, YEAR)))?.[0];
	return {
		key: block.key,
		authors: people(texOf(fieldOf(block, AUTHOR)))
			.map(family)
			.filter(Boolean),
		...(title && { title }),
		...(year && { year })
	};
}

/** A stretch of a source: one `@…{…}`, or the text up to the next. */
export interface BibPart {
	text: string;
	/** Whether it is a work to cite, whatever can be read of it. */
	work: boolean;
	/** What a list draws of the work, where it has a key. */
	entry?: BibEntry;
}

const OPENING = /@([a-zA-Z]+)\s*([{(])/y;
const OPENING_LINE = /^[ \t]*@[a-zA-Z]+\s*[{(]/gm;

/** Where the block opened by the delimiter at `at` ends, or `undefined` where it never does. */
function closing(source: string, at: number): number | undefined {
	const paren = source[at] === '(';
	let depth = 0;
	for (let i = at + 1; i < source.length; i++) {
		const c = source[i];
		if (c === '\\') i++;
		else if (depth === 0 && c === (paren ? ')' : '}')) return i + 1;
		else if (c === '{') depth++;
		else if (c === '}') depth--;
	}
	return undefined;
}

/** `source` cut into its works and what stands between them, whose texts join to it again. A
 *  block left open ends where the next line opens one, as the engine reads it. */
export function bibParts(source: string): BibPart[] {
	const out: BibPart[] = [];
	let from = 0;
	let i = 0;
	while ((i = source.indexOf('@', i)) >= 0) {
		const before = source.slice(source.lastIndexOf('\n', i) + 1, i);
		OPENING.lastIndex = i;
		const open = OPENING.exec(source);
		if (!open || before.trimStart().startsWith('%')) {
			i++;
			continue;
		}
		let end = closing(source, OPENING.lastIndex - 1);
		if (end === undefined) {
			OPENING_LINE.lastIndex = OPENING.lastIndex;
			const next = OPENING_LINE.exec(source);
			end = next ? next.index : source.length;
		}
		if (!ASIDE.has(open[1]!.toLowerCase())) {
			if (i > from) out.push({ text: source.slice(from, i), work: false });
			const text = source.slice(i, end);
			const entry = scan(text);
			out.push({ text, work: true, ...(entry && { entry }) });
			from = end;
		}
		i = end;
	}
	if (from < source.length) out.push({ text: source.slice(from), work: false });
	return out;
}

/** Whether `source` holds text that is neither a work nor what stands beside works: an `@string`, a
 *  comment. */
export function hasStray(source: string): boolean {
	let rest = source.replace(/^[ \t]*%.*$/gm, '');
	for (let i; (i = rest.indexOf('@')) >= 0;) {
		OPENING.lastIndex = i;
		const open = OPENING.exec(rest);
		const end = open && closing(rest, OPENING.lastIndex - 1);
		if (!open || !end || !ASIDE.has(open[1]!.toLowerCase())) return true;
		rest = rest.slice(0, i) + rest.slice(end);
	}
	return !!rest.trim();
}

/** The first entry of each key, in the source's order. */
function entries(source: string): BibEntry[] {
	const out = new Map<string, BibEntry>();
	for (const { entry } of bibParts(source))
		if (entry && !out.has(entry.key)) out.set(entry.key, entry);
	return [...out.values()];
}

let held: { source: string; entries: BibEntry[] } | undefined;

/** The entries of `source`, scanned once for each source in turn: a menu asks per keystroke. */
export function bibEntries(source: string): BibEntry[] {
	if (held?.source !== source) held = { source, entries: entries(source) };
	return held.entries;
}

/** A source as a writer fills it in, each field as typed. */
export interface SourceFields {
	title: string;
	/** People as `Family, Given`, a semicolon between two; a name with no comma is an organization's. */
	authors: string;
	/** What it is part of: a journal, or a conference's or a book's title. */
	journal: string;
	year: string;
	volume: string;
	issue: string;
	pages: string;
	publisher: string;
	/** An address or a DOI. */
	link: string;
	/** The DOI of an entry that gives an address too. */
	doi: string;
}

export const NO_SOURCE: Readonly<SourceFields> = {
	title: '',
	authors: '',
	journal: '',
	year: '',
	volume: '',
	issue: '',
	pages: '',
	publisher: '',
	link: '',
	doi: ''
};

/** The types that name what they are part of by `booktitle`. */
const PART = new Set(['inproceedings', 'conference', 'incollection', 'inbook']);

/** The names BibTeX has for a field of a `type`, the one to write first. */
function namesFor(field: keyof SourceFields, type: string): readonly string[] {
	switch (field) {
		case 'authors':
			return AUTHOR;
		case 'year':
			return YEAR;
		case 'journal':
			return PART.has(type)
				? ['booktitle', 'journal', 'journaltitle']
				: ['journal', 'journaltitle', 'booktitle'];
		case 'issue':
			return ['number', 'issue'];
		case 'publisher':
			return ['publisher', 'institution', 'school', 'organization'];
		case 'link':
			return ['url'];
		default:
			return [field];
	}
}

const words = (text: string): string => text.replace(/\s+/g, ' ').trim();

const MARKS: Record<string, string> = {
	'\\': '\\textbackslash{}',
	'~': '\\textasciitilde{}',
	'^': '\\textasciicircum{}'
};

const escaped = (text: string): string =>
	text.replace(/[\\{}$%#&_~^]/g, (c) => MARKS[c] ?? `\\${c}`);

/** `authors` one name each. An `and` parts two only where both sides hold a comma, so an
 *  organization keeps its own, and a list as APA prints it, `Roe, A., Doe, B., & Poe, C.`, is
 *  read in pairs. */
function names(authors: string): string[] {
	return authors.split(/[;\n]/).flatMap((given) => {
		const split = given.split(/\s+(?:and|&)\s+/i);
		const parts = split.length > 1 && split.every((p) => p.includes(',')) ? split : [given];
		return parts.flatMap((part) => {
			const pieces = part.split(',').map(words).filter(Boolean);
			if (pieces.length < 4 || pieces.length % 2) return pieces.length ? [pieces.join(', ')] : [];
			return pieces.flatMap((p, i) => (i % 2 ? [] : [`${p}, ${pieces[i + 1]}`]));
		});
	});
}

/** A key none of `source`'s entries has: the first author, or the title's first word, and the year. */
function keyFor(source: string, name: string, year: string): string {
	const stem =
		(name + year)
			.normalize('NFKD')
			.toLowerCase()
			.replace(/[^a-z0-9]/g, '') || 'source';
	const held = new Set(bibEntries(source).map((entry) => entry.key));
	let key = stem;
	for (let n = 2; held.has(key); n++) key = `${stem}-${n}`;
	return key;
}

/** `person` as the form writes one: `Family, Given`, or an organization's name. */
function personText(person: string): string {
	const text = plain(person);
	if (/^\{.*\}$/s.test(person)) return text;
	if (person.includes(',')) return text.replace(/\s*,\s*/g, ', ');
	const last = family(person);
	return last === text ? text : `${last}, ${text.slice(0, -last.length).trim()}`;
}

/** The value of an `author` field for `authors`, each name of `tex` that stands in it as it was. */
function authorTex(tex: string, authors: string): string {
	const held = people(tex).map((raw) => ({ raw, text: personText(raw) }));
	const keep = (name: string): string | undefined => {
		const at = held.findIndex((p) => p.text === name);
		return at < 0 ? undefined : held.splice(at, 1)[0]!.raw;
	};
	return authors
		.split(/[;\n]/)
		.map(words)
		.flatMap(
			(part) =>
				keep(part) ??
				names(part).map((n) => keep(n) ?? (n.includes(',') ? escaped(n) : `{${escaped(n)}}`))
		)
		.join(' and ');
}

/** `tex` with its text made `now`: what of it did not change stays as it was spelled, and so do its
 *  braces and its commands. */
function retext(tex: string, now: string): string {
	const list = tokens(tex);
	const text = words(now).normalize('NFC');
	const shown = list.flatMap((t, i) => (t.text ? [i] : []));
	if (!shown.length) return escaped(text);
	let head = 0;
	let from = 0;
	while (head < shown.length && text.startsWith(list[shown[head]!]!.text, from))
		from += list[shown[head++]!]!.text.length;
	let tail = shown.length;
	let to = text.length;
	while (tail > head) {
		const last = list[shown[tail - 1]!]!.text;
		if (to - last.length < from || !text.endsWith(last, to)) break;
		to -= last.length;
		tail--;
	}
	const gone = new Set(shown.slice(head, tail));
	const added = escaped(text.slice(from, to));
	let at = head ? shown[head - 1]! + 1 : shown[0]!;
	// A new word after a braced one is no part of what its braces keep.
	if (head && added.startsWith(' ')) while (list[at]?.raw === '}') at++;
	let out = '';
	const put = (raw: string): void => {
		// A letter against a command's name would run into it.
		out += /\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(raw) ? ` ${raw}` : raw;
	};
	list.forEach(({ raw }, i) => {
		if (i === at) put(added);
		if (!gone.has(i)) put(raw);
	});
	if (at === list.length) put(added);
	return out;
}

/** An address or a DOI, which BibTeX holds as it stands. */
const addressText = (tex: string): string =>
	tex
		.replace(/\\url\b/g, '')
		.replace(/[{}]/g, '')
		.replace(/\\(.)/g, '$1')
		.trim();

const DOI = /^(?:(?:https?:\/\/)?(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,}\/\S+)$/i;

/** `text` with the field `name` holding `tex`, or without it where that is empty: a field it has is
 *  written in its place, and one it lacks after its last, on a line of its own where that has one. */
function setField(text: string, name: string, tex: string): string {
	const block = readBlock(text)!;
	const at = block.fields.findIndex((f) => f.name === name);
	const field = block.fields[at];
	if (field && tex) return `${text.slice(0, field.from)}{${tex}}${text.slice(field.to)}`;
	if (field) return text.slice(0, block.fields[at - 1]?.to ?? block.head) + text.slice(field.to);
	if (!tex) return text;
	const last = block.fields.at(-1);
	const end = last?.to ?? block.head;
	const indent = last ? /\n[ \t]*$/.exec(text.slice(0, last.start))?.[0] : '\n  ';
	return `${text.slice(0, end)},${indent ?? ' '}${name} = {${tex}}${text.slice(end)}`;
}

type Strings = ReadonlyMap<string, string>;

/** What each `@string` of `source` stands for, by its name in lowercase. */
export function bibStrings(source: string): Strings {
	const out = new Map<string, string>();
	for (const { index } of source.matchAll(/@string\s*[{(]/gi))
		for (const field of readBlock(source.slice(index), false)?.fields ?? [])
			out.set(field.name, texOf(field, out));
	return out;
}

const yearText = (tex: string): string => {
	const text = plain(tex);
	return /^\d{4}(?=[-/])/.exec(text)?.[0] ?? text;
};

/** Whether `text` is one entry read to its end. */
export const isWhole = (text: string): boolean => !!readBlock(text)?.whole;

/** The entry `text` as the form's fields, or `undefined` where they would not say what it does: it
 *  is not read to its end, or one of them holds mathematics or a command. */
export function readSource(text: string, strings?: Strings): SourceFields | undefined {
	const block = readBlock(text);
	if (!block?.whole) return undefined;
	const out: SourceFields = { ...NO_SOURCE };
	for (const field of Object.keys(out) as (keyof SourceFields)[]) {
		const tex = texOf(fieldOf(block, namesFor(field, block.type)), strings);
		if (field === 'link' || field === 'doi') out[field] = addressText(tex);
		else if (tokens(tex).some((t) => t.lossy)) return undefined;
		else if (field === 'authors') out.authors = people(tex).map(personText).join('; ');
		else out[field] = field === 'year' ? yearText(tex) : plain(tex);
	}
	if (!out.link) {
		out.link = out.doi;
		out.doi = '';
	}
	return out;
}

/** The entry `text`, which reads as `was`, with each field `now` gives otherwise written over it and
 *  the rest of it as it was. One that comes to be part of a journal becomes an `@article`, the type
 *  that prints one. */
export function editEntry(
	text: string,
	was: Readonly<SourceFields>,
	now: Readonly<SourceFields>,
	strings?: Strings
): string {
	const open = readBlock(text)!;
	let { type } = open;
	let out = text;
	if (now.journal.trim() && !was.journal && type !== 'article' && !PART.has(type)) {
		out = `@article${text.slice(1 + type.length)}`;
		type = 'article';
	}
	for (const field of Object.keys(NO_SOURCE) as (keyof SourceFields)[]) {
		const value = now[field].trim();
		if (value === was[field]) continue;
		const held = fieldOf(open, namesFor(field, type));
		const name = held?.name ?? (field === 'year' ? 'year' : namesFor(field, type)[0]!);
		const tex = texOf(held, strings);
		if (field === 'link' || field === 'doi') {
			const doi = DOI.exec(value)?.[1];
			const address = (doi ?? value).replace(/[\s{}\\]/g, encodeURIComponent);
			const url = !address || /^[a-z][a-z\d+.-]*:/i.test(address) ? address : `https://${address}`;
			if (field === 'doi') out = setField(out, 'doi', address);
			else if (was.doi) out = setField(out, 'url', doi ? `https://doi.org/${doi}` : url);
			else {
				// The one box holds either, so what it says stands for both.
				out = setField(out, doi ? 'url' : 'doi', '');
				out = setField(out, doi ? 'doi' : 'url', doi ? address : url);
			}
		} else if (!value) out = setField(out, name, '');
		else if (field === 'authors') out = setField(out, name, authorTex(tex, value));
		else if (field === 'year' && yearText(tex) !== plain(tex))
			out = setField(out, name, tex.replace(/\d{4}/, value));
		else out = setField(out, name, retext(tex, value));
	}
	return out;
}

/** The BibTeX of `fields`, under a key new to `source`. A linked source that is part of nothing is a
 *  `@report`: styles print an `@online` without its year or its publisher, and drop an address with
 *  no scheme. */
export function writeEntry(fields: Readonly<SourceFields>, source: string): string {
	const author = names(fields.authors)[0]?.split(',', 1)[0];
	const key = keyFor(source, author ?? words(fields.title).split(' ', 1)[0]!, words(fields.year));
	const type = fields.link.trim() ? 'report' : 'book';
	return editEntry(`@${type}{${key}\n}`, NO_SOURCE, fields);
}
