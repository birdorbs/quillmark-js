/** `entry` without the spaces and currency signs at its ends, which stand outside its digits. */
const bare = (entry: string): string => entry.replace(/^[\s$€£¥]+|[\s$€£¥]+$/g, '');

/**
 * `entry` with its marks as plain decimal writes them, where they can be read one way: a comma
 * standing for the `.`, and a mark that groups thousands left out where it repeats or the other
 * follows it, as in `1,250.50` and `1.250,50`. A currency sign at either end goes. `1,500` reads
 * two ways and keeps its comma, which no plain grammar takes (INVARIANTS §"A number is saved as
 * typed or refused").
 */
export function plainMarks(entry: string): string {
	const number = bare(entry);
	if (/^[+-]?[1-9]\d{0,2},\d{3}$/.test(number)) return number;
	const grouped = /^[+-]?[1-9]\d{0,2}(?:([.,])\d{3}(?:\1\d{3})*(?!\1)[.,]\d+|(?:,\d{3}){2,})$/;
	const mark = grouped.test(number) && /[.,]/.exec(number)?.[0];
	return (mark ? number.replaceAll(mark, '') : number).replace(',', '.');
}

const INTEGER = /^[+-]?\d+$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** The number an entry spells, `NaN` where it spells none or could be read as two. */
export function readNumber(entry: string, integer = false): number {
	const plain = plainMarks(entry);
	return (integer ? INTEGER : NUMBER).test(plain) ? Number(plain) : NaN;
}

/**
 * What a refused `entry` holds beside its one number, and that number in plain decimal. `extra` is
 * the character or word to leave out, `,` and a space where they group thousands, and absent where
 * more than one thing is. `undefined` where the entry holds no number, or several.
 */
export function numberWithin(
	entry: string,
	integer = false
): { plain: string; extra?: string } | undefined {
	const text = bare(entry);
	const spaced = /^[+-]?\d{1,3}(?:\s\d{3})+(?:[.,]\d+)?$/.test(text);
	const [, sign = '', before, digits, after] =
		/^([+-]?)(\D*?)([+-]?[.,]?\d+(?:[.,]\d+)*)(\D*)$/.exec(
			spaced ? text.replace(/\s/g, '') : text
		) ?? [];
	if (!digits) return undefined;
	// The mark after a word is the word's own, as in `No.5`.
	const number = /[a-z]$/i.test(before) ? digits.replace(/^[^\d]+/, '') : digits;
	const grouped = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(number);
	const plain = sign + (grouped ? number.replaceAll(',', '') : plainMarks(number));
	if (!Number.isFinite(readNumber(plain, integer))) return undefined;
	const around = [before, after].map((s) => s.trim()).filter(Boolean);
	if (around.length > 1 || /\s/.test(around[0] ?? '')) return { plain };
	const extra = around[0] ?? (spaced || before || after ? ' ' : grouped ? ',' : undefined);
	return extra === undefined ? undefined : { plain, extra };
}
