/**
 * `entry` with its marks as plain decimal writes them, where they can be read one way: a comma
 * standing for the `.`, and a mark that groups thousands left out where it repeats or the other
 * follows it, as in `1,250.50` and `1.250,50`. `1,500` reads two ways and comes back as it is,
 * which no plain grammar takes (INVARIANTS §"A number is saved as typed or refused").
 */
export function plainMarks(entry: string): string {
	if (/^[+-]?[1-9]\d{0,2},\d{3}$/.test(entry)) return entry;
	const grouped = /^[+-]?[1-9]\d{0,2}(?:([.,])\d{3}(?:\1\d{3})*(?!\1)[.,]\d+|(?:,\d{3}){2,})$/;
	const mark = grouped.test(entry) && /[.,]/.exec(entry)?.[0];
	return (mark ? entry.replaceAll(mark, '') : entry).replace(',', '.');
}
