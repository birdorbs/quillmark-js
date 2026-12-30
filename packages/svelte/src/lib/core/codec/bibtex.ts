// The entries of a BibTeX source, for the list a citation is picked from. A small tolerant scan and
// no judge: it never decides what a key resolves to, which is the engine's (`ref::unresolved`,
// `bibliography::*`), and a source it cannot follow yields the entries it could. Also the one entry
// written here, from a source a writer fills in (`writeEntry`).

/** One entry as a list draws it: each field plain text, `authors` the family names. */
export interface BibEntry {
	key: string;
	authors: string[];
	title?: string;
	year?: string;
}

/** Entries that are no work to cite. */
const ASIDE = new Set(['string', 'comment', 'preamble']);

/** Letters TeX spells by a command of their own. */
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
	j: 'j'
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

/** A field's TeX as the plain text it prints near enough to: accents composed, braces gone, any
 *  other command its argument. */
function plain(tex: string): string {
	return tex
		.replace(
			/\\([`'^~=."])\s*\{?\s*\\?([\p{L}])\s*\}?/gu,
			(_, a: string, c: string) => c + ACCENTS[a]
		)
		.replace(
			/\\([uvHrcdkb])(?:\s*\{\s*\\?(\p{L})\s*\}|\s+\\?(\p{L}))/gu,
			(_, a: string, c?: string, d?: string) => (c ?? d ?? '') + ACCENTS[a]
		)
		.replace(
			/\\(aa|AA|ae|AE|oe|OE|ss|[oOlLij])(?![a-zA-Z])\s?/g,
			(_, name: string) => LETTERS[name]!
		)
		.replace(/\\[a-zA-Z]+\*?\s*/g, '')
		.replace(/\\(.)/g, '$1')
		.replace(/[{}]/g, '')
		.replace(/~/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.normalize('NFC');
}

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

/** The entries of `source`, in its order, the first of each key. */
function scan(source: string): BibEntry[] {
	const out = new Map<string, BibEntry>();
	let i = 0;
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
		return source.slice(from);
	};
	const value = (): string => {
		let text = '';
		for (;;) {
			space();
			if (source[i] === '{') text += group('}');
			else if (source[i] === '"') text += group('"');
			else text += run(/[\s,#{}()"]/);
			space();
			if (source[i] !== '#') return text;
			i++;
		}
	};
	while ((i = source.indexOf('@', i)) >= 0) {
		i++;
		const type = run(/[^a-zA-Z]/).toLowerCase();
		space();
		const open = source[i];
		if (!type || (open !== '{' && open !== '(')) continue;
		if (ASIDE.has(type)) {
			group(open === '{' ? '}' : ')');
			continue;
		}
		i++;
		space();
		const key = run(/[\s,{}()"@]/);
		if (!key) continue;
		const fields: Record<string, string> = {};
		for (;;) {
			while (i < source.length && /[\s,]/.test(source[i]!)) i++;
			const name = run(/[^\w-]/).toLowerCase();
			space();
			if (!name || source[i] !== '=') break;
			i++;
			fields[name] ??= value();
		}
		if (out.has(key)) continue;
		const title = plain(fields.title ?? '');
		const year = /\d{4}/.exec(fields.year ?? fields.date ?? '')?.[0];
		out.set(key, {
			key,
			authors: people(fields.author ?? fields.editor ?? '')
				.map(family)
				.filter(Boolean),
			...(title && { title }),
			...(year && { year })
		});
	}
	return [...out.values()];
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
			const [entry] = scan(text);
			out.push({ text, work: true, ...(entry && { entry }) });
			from = end;
		}
		i = end;
	}
	if (from < source.length) out.push({ text: source.slice(from), work: false });
	return out;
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
	year: string;
	publisher: string;
	link: string;
}

const words = (text: string): string => text.replace(/\s+/g, ' ').trim();

const escaped = (text: string): string =>
	words(text).replace(/[\\{}$%#&_]/g, (c) => (c === '\\' ? '\\textbackslash{}' : `\\${c}`));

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

/** The BibTeX of `fields`, under a key new to `source`. A linked source is a `@report`: styles print
 *  an `@online` without its year or its publisher, and drop an address with no scheme. */
export function writeEntry(fields: SourceFields, source: string): string {
	const authors = names(fields.authors);
	const year = words(fields.year);
	const link = fields.link.trim().replace(/[\s{}\\]/g, encodeURIComponent);
	const url = !link || /^[a-z][a-z\d+.-]*:/i.test(link) ? link : `https://${link}`;
	const type = url ? 'report' : 'book';
	const values: [string, string][] = [
		['title', escaped(fields.title)],
		[
			'author',
			authors.map((n) => (n.includes(',') ? escaped(n) : `{${escaped(n)}}`)).join(' and ')
		],
		['publisher', escaped(fields.publisher)],
		['year', escaped(year)],
		['url', url]
	];
	const name = authors[0]?.split(',', 1)[0] ?? words(fields.title).split(' ', 1)[0]!;
	const lines = values
		.filter(([, value]) => value)
		.map(([name, value]) => `  ${name} = {${value}}`);
	return `@${type}{${keyFor(source, name, year)},\n${lines.join(',\n')}\n}`;
}
