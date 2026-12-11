/**
 * `app.css`, an app's theme, held to the dials `@quillmark/svelte` documents as settable
 * (svelte's `THEMING.md`) and `color-scheme`: rules on `:root`, optionally inside `@media`, and
 * nothing else. A selector reaches markup that is the client's to change, and a `url()` or an
 * `@import` fetches what nobody reviewed, so either is refused by line rather than shipped
 * (INVARIANTS §"The app").
 */

import { Usage } from '../quill/target.js';

/** The names a theme may set. */
export const DIALS: readonly string[] = [
	'--qm-bg',
	'--qm-fg',
	'--qm-accent',
	'--qm-danger',
	'--qm-review',
	'--qm-font',
	'--qm-font-mono',
	'--qm-font-size',
	'--qm-radius',
	'--qm-space',
	'--qm-tail',
	'color-scheme'
];

/** What a value may not hold: a fetch, an escape that could spell one, or a nested rule. */
const FORBIDDEN = /url\s*\(|image(-set)?\s*\(|src\s*\(|\\|@|[{}<]/i;

export class ThemeError extends Usage {
	override readonly helps = false;
}

/** `css` with each comment blanked, newlines kept, so a line number still names the line. */
function uncommented(css: string): string {
	return css.replace(/\/\*[\s\S]*?(\*\/|$)/g, (c) => c.replace(/[^\n]/g, ' '));
}

/**
 * `css` checked; it throws a `ThemeError` naming `file` and the line of the first thing it
 * does not take.
 */
export function checkTheme(css: string, file = 'app.css'): void {
	const text = uncommented(css);
	let at = 0;
	const lineOf = (i: number): number => text.slice(0, i).split('\n').length;
	const fail = (i: number, why: string): never => {
		throw new ThemeError(`${file}:${lineOf(i)}: ${why}`);
	};
	const skip = (): void => {
		while (at < text.length && /\s/.test(text[at]!)) at++;
	};

	const declarations = (end: number): void => {
		for (const raw of text.slice(at, end).split(';')) {
			const start = at;
			at += raw.length + 1;
			if (raw.trim() === '') continue;
			const offset = start + raw.length - raw.trimStart().length;
			const colon = raw.indexOf(':');
			if (colon === -1) fail(offset, `\`${raw.trim()}\` is not a declaration`);
			const name = raw.slice(0, colon).trim();
			const value = raw.slice(colon + 1).trim();
			if (!DIALS.includes(name))
				fail(
					offset,
					`${name} is not a theme dial: a theme sets ${DIALS.slice(0, -1).join(', ')} and color-scheme`
				);
			if (value === '') fail(offset, `${name} has no value`);
			if (FORBIDDEN.test(value))
				fail(offset, `${name}'s value fetches or nests something: a theme sets values alone`);
		}
		at = end + 1;
	};

	const rootRule = (): void => {
		const open = text.indexOf('{', at);
		if (open === -1 || text.slice(at, open).trim() !== ':root')
			fail(at, 'a theme holds :root rules, optionally inside @media, and nothing else');
		at = open + 1;
		const close = text.indexOf('}', at);
		if (close === -1) fail(open, ':root is not closed');
		const inner = text.indexOf('{', at);
		if (inner !== -1 && inner < close) fail(inner, 'a :root rule holds declarations alone');
		declarations(close);
	};

	for (skip(); at < text.length; skip()) {
		if (text.startsWith('@media', at)) {
			const open = text.indexOf('{', at);
			if (open === -1) fail(at, '@media has no block');
			const prelude = text.slice(at + 6, open);
			if (FORBIDDEN.test(prelude)) fail(at, '@media names something other than a condition');
			at = open + 1;
			for (skip(); text[at] !== '}'; skip()) {
				if (at >= text.length) fail(open, '@media is not closed');
				rootRule();
			}
			at++;
		} else if (text[at] === '@') fail(at, `${/^@[\w-]*/.exec(text.slice(at))![0]} is not allowed`);
		else rootRule();
	}
}
