// A `# ` line, text until Enter ends it: then a card where the caller starts one, or a heading. The
// deeper levels are the shorthand's (`inputrules.ts`), at their space.
import { Plugin, PluginKey, TextSelection, type EditorState } from 'prosemirror-state';
import type { Node as PMNode } from 'prosemirror-model';
import { closeHistory } from 'prosemirror-history';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { consuming, toHeading } from './blocks.js';
import { isRemote } from './remote.js';

/** The text that opens the line. */
export const HASH = '# ';

const key = new PluginKey<number | null>('quill-hash');

const opens = (line: PMNode, at = HASH.length): boolean =>
	line.type.name === 'paragraph' &&
	line.textBetween(0, Math.min(at, line.content.size)) === HASH.slice(0, at);

/** The start of the `# ` line last typed. */
const typedAt = (state: EditorState): number | null => key.getState(state) ?? null;

/**
 * Enter in the `# ` line last typed. `start` may start a card there and answer true, having edited
 * the document itself; `kept` says a `#` at a position was left as text, its menu closed over it,
 * and the line is then no heading.
 */
export function hashPlugin(
	start?: (state: EditorState) => boolean,
	kept?: (state: EditorState, at: number) => boolean,
	/** What Enter makes of the line, by name, drawn at its end while the caret is in it. */
	makes?: (state: EditorState) => string
): Plugin {
	return new Plugin<number | null>({
		key,
		state: {
			init: () => null,
			apply: (tr, prev, old, next) => {
				const { $from, empty } = next.selection;
				const was = old.selection.$from;
				if (
					tr.docChanged &&
					!isRemote(tr) &&
					empty &&
					$from.parentOffset === HASH.length &&
					opens($from.parent) &&
					was.parentOffset === 1 &&
					opens(was.parent, 1) &&
					!kept?.(old, was.start())
				)
					return $from.start();
				if (prev === null) return null;
				const at = tr.mapping.map(prev, -1);
				const line = next.doc.resolve(at).parent;
				return line.isTextblock && opens(line) ? at : null;
			}
		},
		props: {
			decorations: (state) => {
				const { $from, empty } = state.selection;
				if (!makes || !empty || typedAt(state) !== $from.start()) return null;
				if ($from.parent.content.size <= HASH.length) return null;
				return DecorationSet.create(state.doc, [
					Decoration.node($from.before(), $from.after(), {
						class: 'qm-hash-hint',
						'data-makes': makes(state)
					})
				]);
			},
			handleKeyDown: (view, e) => {
				if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return false;
				const { state } = view;
				const { $from, empty } = state.selection;
				if (view.composing || !empty || typedAt(state) !== $from.start()) return false;
				if ($from.parentOffset < HASH.length) return false;
				if (start?.(state)) return true;
				if ($from.parent.content.size === HASH.length) return false;
				const head = $from.start();
				const words = TextSelection.create(state.doc, head + HASH.length);
				const atWords = state.apply(state.tr.setSelection(words));
				const done = consuming(atWords, head, head + HASH.length, toHeading(2));
				if (!done) return false;
				const { tr } = done;
				// With the caret at the head of the words the line is only made a heading: nothing stands
				// before it to part from.
				if ($from.parentOffset > HASH.length) {
					const at = $from.pos - HASH.length;
					tr.split(at, 1, [{ type: state.schema.nodes.paragraph! }]);
					tr.setSelection(TextSelection.create(tr.doc, at + 2));
				}
				view.dispatch(closeHistory(tr).scrollIntoView());
				return true;
			}
		}
	});
}
