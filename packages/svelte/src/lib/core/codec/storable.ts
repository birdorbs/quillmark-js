// What the store takes from outside the model. A value it refuses is one every later commit of the
// leaf holding it is refused for, so each door asks here before the value enters.
//
// Text reaches a leaf from outside the model by a
// paste, a drop or an input method, and may carry a line end the model spells its own way (Word and
// Slack write a manual break as `U+000B`), a bidirectional control, which reorders the text drawn
// around it, or a bare `U+FFFC`, which is an island's slot.
import type { Content } from '@quillmark/wasm';
import { core } from '../lifecycle.js';
import { HARD_BREAK } from './islands.js';

const LINE_ENDS = '\\n\\u000B\\f\\r\\u0085\\u2028\\u2029';
const CONTROLS = '\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069';

/** Each run a textblock's text node cannot hold: a line end, or one that is dropped. */
export const FOREIGN = new RegExp(`\\r\\n|[${LINE_ENDS}${CONTROLS}\\uFFFC]`, 'g');

const LINE_END = new RegExp(`[${LINE_ENDS}]`);

/** Whether a {@link FOREIGN} match ends a line. */
export const isLineEnd = (match: string): boolean => LINE_END.test(match);

/** `text` as the store holds it within one block, each line end written `brk`. */
export function storableText(text: string, brk = HARD_BREAK): string {
	return text.replace(FOREIGN, (match) => (isLineEnd(match) ? brk : ''));
}

/** A control's value as the store holds a line: a run of line ends a space. */
export const oneLine = (value: string): string =>
	storableText(value, ' ').replace(/ {2,}/g, ' ').trim();

/** Whether the store holds `content` as it stands. */
export function stores(content: Content): boolean {
	try {
		core().normalize(content);
		return true;
	} catch {
		return false;
	}
}

/** Whether the store holds a mark of the font family `name`. */
export const storesFamily = (name: string): boolean =>
	stores({
		text: '-',
		blocks: [{ id: 'b0', kind: 'para' }],
		marks: [{ start: 0, end: 1, type: 'font_family', attrs: { name } }]
	});

/** Whether the store holds a code block of the language `lang`. */
export const storesLang = (lang: string): boolean =>
	stores({ text: '', blocks: [{ id: 'b0', kind: 'code', attrs: { lang } }] });

/** Whether the store holds a heading labelled `label`. */
export const storesLabel = (label: string): boolean =>
	stores({ text: '', blocks: [{ id: 'b0', kind: 'heading', attrs: { level: 1, label } }] });

/** Whether the store holds a figure of the attributes `attrs`. */
export const storesFigure = (attrs: object): boolean =>
	stores({
		text: '',
		blocks: [{ id: 'b0', kind: 'para', path: ['f0'] }],
		containers: [{ id: 'f0', kind: 'figure', attrs }]
	});
