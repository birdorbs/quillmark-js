// The entries of a BibTeX source, for the list a citation is picked from. A small tolerant scan and
// no judge: it never decides what a key resolves to, which is the engine's (`ref::unresolved`,
// `bibliography::*`), and a source it cannot follow yields the entries it could.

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

let held: { source: string; entries: BibEntry[] } | undefined;

/** The entries of `source`, scanned once for each source in turn: a menu asks per keystroke. */
export function bibEntries(source: string): BibEntry[] {
	if (held?.source !== source) held = { source, entries: scan(source) };
	return held.entries;
}
