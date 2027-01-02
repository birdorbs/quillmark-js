// A URL pasted over a selection links it. Selecting words
// and pasting an address is how a writer links them in every editor they have used, and
// the words are what they meant to keep. Pasted at a caret, it lands as a link to itself.
import type { MarkType } from 'prosemirror-model';
import { Plugin, TextSelection, type EditorState, type Transaction } from 'prosemirror-state';
import { rendersHref } from './urls.js';

/** One URL and nothing else: a scheme, then no whitespace. */
const URL_ALONE = /^(?:[a-z][a-z0-9+.-]*:|www\.)\S+$/i;

/** The href of a URL as typed, a bare `www.` read as `https://`. */
export const typedHref = (url: string): string => (/^www\./i.test(url) ? `https://${url}` : url);

/** Whether a link can be written at the caret. */
export function takesLink({ schema, selection }: EditorState): boolean {
	const { link } = schema.marks;
	return (
		!!link &&
		selection instanceof TextSelection &&
		selection.empty &&
		selection.$from.parent.type.allowsMarkType(link)
	);
}

/** `text` at the caret, linked to `href`, the caret after it. */
export function insertLink(state: EditorState, href: string, text: string): Transaction {
	const { schema, selection, storedMarks } = state;
	const marks = schema.marks
		.link!.create({ href })
		.addToSet(storedMarks ?? selection.$from.marks());
	return state.tr.replaceSelectionWith(schema.text(text, marks), false).scrollIntoView();
}

/**
 * Links a selection within one block where the clipboard's text is one URL naming a
 * scheme the mark renders, or lands that URL linked at a caret, unless the clipboard holds a link
 * of its own, whose words are the source's. A selection crossing blocks, or held in one taking no
 * link (a code block), keeps the default paste, and so does a URL nothing would follow.
 *
 * The ops are `setLink`'s pair (`visual/links.ts`), so the mark diff lowers the paste
 * as one link exchanged for another.
 */
export function linkPastePlugin(link: MarkType): Plugin {
	return new Plugin({
		props: {
			handlePaste(view, event) {
				const { selection } = view.state;
				if (!(selection instanceof TextSelection)) return false;
				const { $from, $to } = selection;
				if (!$from.sameParent($to) || !$from.parent.type.allowsMarkType(link)) return false;
				const url = event.clipboardData?.getData('text/plain').trim() ?? '';
				const href = typedHref(url);
				if (!URL_ALONE.test(url) || !rendersHref(href)) return false;
				const { from, to } = selection;
				if (selection.empty) {
					const { code } = view.state.schema.marks;
					if (code?.isInSet(view.state.storedMarks ?? $from.marks())) return false;
					if (/<a\s/i.test(event.clipboardData!.getData('text/html'))) return false;
					view.dispatch(insertLink(view.state, href, url));
					return true;
				}
				view.dispatch(
					view.state.tr.removeMark(from, to, link).addMark(from, to, link.create({ href }))
				);
				return true;
			}
		}
	});
}
