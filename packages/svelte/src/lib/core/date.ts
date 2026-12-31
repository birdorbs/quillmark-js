const MONTHS = [
	'january',
	'february',
	'march',
	'april',
	'may',
	'june',
	'july',
	'august',
	'september',
	'october',
	'november',
	'december'
];

/** A year as typed, one or two digits read in this century. */
export function wholeYear(typed: string): number {
	const year = Number(typed);
	return year < 100 ? 2000 + year : year;
}

/** The parts of a date, in the order a field draws them. */
type Order = readonly ('year' | 'month' | 'day')[];

const WEEKDAY = '(?:[a-z]+\\.?,?\\s+)?';
const DAY = '(?<day>\\d{1,2})(?:st|nd|rd|th)?';
const MONTH = '(?<name>[a-z]{3,})\\.?';
const WORDED = [
	`${WEEKDAY}${MONTH}\\s+${DAY},?\\s+`,
	`${WEEKDAY}${DAY}[\\s-]+${MONTH},?[\\s-]+`
].map((start) => new RegExp(`^${start}(?<year>\\d{4})$`, 'i'));
const NUMERIC = /^(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4})$/;

/**
 * The date `text` spells, as `YYYY-MM-DD`: with its year first, all in numbers in `order`, or with
 * its month in English words. The day may be one its month lacks. `undefined` where it reads as
 * none.
 */
export function readDate(text: string, order: Order): string | undefined {
	const entry = text.trim();
	const numbers = NUMERIC.exec(entry);
	let part: Partial<Record<Order[number], string>>;
	if (numbers) {
		const [, a, , b, c] = numbers;
		const read: Order = a.length > 2 ? ['year', 'month', 'day'] : order;
		part = Object.fromEntries([a, b, c].map((n, i) => [read[i], n]));
		if (part.month!.length > 2 || part.day!.length > 2 || part.year!.length === 3) return undefined;
	} else {
		const { name, ...rest } = WORDED.map((w) => w.exec(entry)).find(Boolean)?.groups ?? {};
		if (!name) return undefined;
		const word = name.toLowerCase().replace(/^sept$/, 'sep');
		part = { ...rest, month: String(MONTHS.findIndex((m) => m.startsWith(word)) + 1) };
	}
	const [month, day] = [Number(part.month), Number(part.day)];
	if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
	const pad = (n: number, width = 2) => String(n).padStart(width, '0');
	return `${pad(wholeYear(part.year!), 4)}-${pad(month)}-${pad(day)}`;
}

/** Whether `date`, spelled `YYYY-MM-DD`, is a day its month has. */
export function dayExists(date: string): boolean {
	const [year, month, day] = date.split('-').map(Number);
	const at = new Date(Date.UTC(year, month - 1, day));
	return at.getUTCMonth() === month - 1 && at.getUTCDate() === day;
}

/** A stored date as the date field's segments draw it; `today`, or any other text, as it is. */
export function drawnDate(stored: string): string {
	return stored.replace(/^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d:\d\d).*)?$/, (_, year, month, day, time) =>
		[`${month}/${day}/${year}`, time].filter(Boolean).join(' ')
	);
}
