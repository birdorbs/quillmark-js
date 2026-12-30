// The system's own formatting controls: the Format menu iOS raises over a selection, the buttons on an
// iPad's keyboard. Each arrives as a `beforeinput` before the browser changes the DOM.
import { Plugin } from 'prosemirror-state';
import { markToggle } from './mark-toggle.js';

/** The mark each format the system offers sets. */
const NATIVE: Record<string, string> = {
	formatBold: 'strong',
	formatItalic: 'em',
	formatUnderline: 'underline',
	formatStrikeThrough: 'strike'
};

/** Whether the system formats a selection itself. An iPad may report itself a Mac, which has no
 *  touch screen. */
export function formatsNatively(): boolean {
	if (typeof navigator === 'undefined') return false;
	const { platform, maxTouchPoints } = navigator;
	return /^iP(hone|ad|od)/.test(platform) || (/^Mac/.test(platform) && maxTouchPoints > 1);
}

/** Run a system format as its mark's toggle, and drop every other: the browser's own edit is markup
 *  the leaf may not hold. */
export function nativeFormatPlugin(): Plugin {
	return new Plugin({
		props: {
			handleDOMEvents: {
				beforeinput: (view, event) => {
					if (!event.inputType.startsWith('format')) return false;
					event.preventDefault();
					const type = view.state.schema.marks[NATIVE[event.inputType] ?? ''];
					if (type) markToggle(type)(view.state, view.dispatch);
					return true;
				}
			}
		}
	});
}
