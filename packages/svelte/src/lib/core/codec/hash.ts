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

/** `rest` drawn at the end of the line the caret is in. */
export function restGhost(state: EditorState, rest: string): DecorationSet {
	const { $from } = state.selection;
	return DecorationSet.create(state.doc, [
		Decoration.node($from.before(), $from.after(), { class: 'qm-hash-rest', 'data-rest': rest })
	]);
}

/** `kind ::` drawn past the `# ` of the line the caret is in, ahead of its words. */
export function kindAhead(state: EditorState, kind: string): DecorationSet {
	const at = state.selection.$from.start();
	return DecorationSet.create(state.doc, [
		Decoration.inline(at, at + HASH.length, { class: 'qm-hash-kind', 'data-kind': kind })
	]);
}

/** The rest of a card's line in the file, drawn while the caret is in this one: the `kind ::` ahead
 *  of the title, or what is left of the `::` past a kind typed out. */
export type HashGhost = { kind: string } | { rest: string };

/**
 * Enter in the `# ` line last typed. `start` may start a card there and answer true, having edited
 * the document itself.
 */
export function hashPlugin(
	start?: (state: EditorState) => boolean,
	/** What the file's line has that this one lacks, where Enter starts a card at it. */
	makes?: (state: EditorState) => HashGhost | undefined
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
					opens(was.parent, 1)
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
				const ghost = makes(state);
				if (!ghost) return null;
				return 'rest' in ghost ? restGhost(state, ghost.rest) : kindAhead(state, ghost.kind);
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
				const done = consuming(atWords, head, head + HASH.length, toHeading(1));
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
