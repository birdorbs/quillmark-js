/** `entry` without the spaces and currency signs at its ends, which stand outside its digits. */
const bare = (entry: string): string => entry.replace(/^[\s$€£¥]+|[\s$€£¥]+$/g, '');

/** Thousands grouped by commas, and by dots before a decimal comma. No group follows a leading
 *  zero, so `0,500` holds none. */
const COMMAS = /^[+-]?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?(?:[eE][+-]?\d+)?$/;
const DOTS = /^[+-]?[1-9]\d{0,2}(?:\.\d{3})+,\d+$/;

/**
 * `entry` with its marks as plain decimal writes them: a mark that groups thousands left out, as
 * in `1,200`, `1,250.50` and `1.250,50`, and any other comma standing for the `.`. A currency sign
 * at either end goes (INVARIANTS §"A number is saved as typed or refused").
 */
export function plainMarks(entry: string): string {
	const number = bare(entry);
	if (COMMAS.test(number)) return number.replaceAll(',', '');
	return (DOTS.test(number) ? number.replaceAll('.', '') : number).replace(',', '.');
}

const INTEGER = /^[+-]?\d+$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** The number an entry spells, `NaN` where it spells none. */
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
	const grouped = COMMAS.test(number);
	const plain = sign + plainMarks(number);
	if (!Number.isFinite(readNumber(plain, integer))) return undefined;
	const around = [before, after].map((s) => s.trim()).filter(Boolean);
	if (around.length > 1 || /\s/.test(around[0] ?? '')) return { plain };
	const extra = around[0] ?? (spaced || before || after ? ' ' : grouped ? ',' : undefined);
	return extra === undefined ? undefined : { plain, extra };
}
