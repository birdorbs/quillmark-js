// A figure's keys, and what holds one to its shape: one picture alone in its paragraph, table or code
// block, and its caption. The caption is a line of its own: Enter leaves the figure from it, and no
// join carries text across its edges, which would make a body line of the caption or a caption of
// one. The figure's own edges are `isolating` (`schema.ts`), so upstream's joins and lifts stop there.
import { chainCommands } from 'prosemirror-commands';
import {
	Fragment,
	NodeRange,
	Slice,
	type Node as PMNode,
	type ResolvedPos,
	type Schema
} from 'prosemirror-model';
import {
	Plugin,
	Selection,
	TextSelection,
	type Command,
	type EditorState,
	type Transaction
} from 'prosemirror-state';
import { ReplaceAroundStep } from 'prosemirror-transform';
import type { EditorView } from 'prosemirror-view';
import { dropCaption, inEmptyCaption } from './figure-chrome.js';
import { blockOf, captionOf, isSound } from './figure-shape.js';
import { isRemote } from './remote.js';
import { inCaption } from './schema.js';

/** Whether the caret's block stands directly in a figure. */
function inFigure($pos: ResolvedPos): boolean {
	return $pos.depth > 1 && $pos.node(-1).type.name === 'figure';
}

/** Whether `node` is a line with nothing in it. */
function isEmptyLine(node: PMNode): boolean {
	return node.isTextblock && node.content.size === 0;
}

/** Enter in a caption: what stands after the caret goes to a paragraph under the figure. */
const leaveCaption: Command = (state, dispatch) => {
	const { $from, $to } = state.selection;
	if (!inCaption($from) || $from.parent !== $to.parent) return false;
	if (!dispatch) return true;
	const tail = $from.parent.slice($to.parentOffset).content;
	const tr = state.tr.delete($from.pos, $from.end());
	const at = tr.mapping.map($from.after(-1));
	tr.insert(at, state.schema.nodes.paragraph.create(null, tail));
	dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
	return true;
};

/** A line of its own beside the figure whose picture the caret is at, the caret in it: over the
 *  figure from before the picture, under it from after. `undefined` anywhere else. */
function lineBeside({ selection, tr, schema }: EditorState): Transaction | undefined {
	const { $from } = selection;
	if (!(selection instanceof TextSelection) || !selection.empty || !inFigure($from))
		return undefined;
	if ($from.parent.type !== schema.nodes.paragraph) return undefined;
	const at = $from.parentOffset ? $from.after(-1) : $from.before(-1);
	tr.insert(at, schema.nodes.paragraph.create());
	return tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView();
}

/** Enter at a figure's picture. */
const leavePicture: Command = (state, dispatch) => {
	const tr = lineBeside(state);
	if (tr) dispatch?.(tr);
	return !!tr;
};

/**
 * A delete across a caption's edge, from either side of it: an empty line of the two goes, and
 * where neither is empty the key is held and nothing changes. A table or a divider beside the
 * caption is the atom link's (`atoms.ts`).
 */
function againstCaption(side: -1 | 1): Command {
	return (state, dispatch) => {
		const { $from, empty } = state.selection;
		if (!empty || !inFigure($from) || !$from.parent.isTextblock) return false;
		if ($from.parentOffset !== (side < 0 ? 0 : $from.parent.content.size)) return false;
		const index = $from.index(-1);
		const figure = $from.node(-1);
		const beside = figure.maybeChild(index + side);
		if (!beside || beside.isAtom) return false;
		if (!inCaption($from) && beside.type.name !== 'caption') return false;
		if (!dispatch) return true;
		const cut = side < 0 ? $from.before() : $from.after();
		const tr = state.tr;
		if (isEmptyLine($from.parent)) {
			tr.delete($from.before(), $from.after());
			tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.map(cut)), side));
		} else if (isEmptyLine(beside)) {
			if (side < 0) tr.delete(cut - beside.nodeSize, cut);
			else tr.delete(cut, cut + beside.nodeSize);
		} else return true;
		dispatch(tr.scrollIntoView());
		return true;
	};
}

/** The figure link of the body's key chains: `{}` for a schema with no figure. */
export function figureKeymap(schema: Schema): Record<string, Command> {
	if (!schema.nodes.figure) return {};
	return {
		Enter: chainCommands(leaveCaption, leavePicture),
		Backspace: chainCommands(dropCaption, againstCaption(-1)),
		Delete: againstCaption(1)
	};
}

/** The figure at `pos` out of the way: its block where it stood, and its caption beside it, a
 *  paragraph where it holds anything. Neither is written again, so a comment on it holds. */
function unwrap(tr: Transaction, pos: number): void {
	const figure = tr.doc.nodeAt(pos)!;
	const block = blockOf(figure);
	const line = captionOf(figure);
	const above = line === figure.firstChild;
	let start = pos + 1;
	if (line) {
		const from = above ? start : start + block.nodeSize;
		const to = from + line.nodeSize;
		if (line.content.size) {
			const rest = figure.type.create(figure.attrs);
			const words = tr.doc.type.schema.nodes.paragraph!.create();
			const over = above
				? new Slice(Fragment.from([words, rest]), 0, 1)
				: new Slice(Fragment.from([rest, words]), 1, 0);
			const [open, close] = above ? [pos, to] : [from, to + 1];
			tr.step(new ReplaceAroundStep(open, close, from + 1, to - 1, over, above ? 1 : 2, true));
			if (above) start = to;
		} else tr.delete(from, to);
	}
	const [$from, $to] = [tr.doc.resolve(start), tr.doc.resolve(start + block.nodeSize)];
	tr.lift(new NodeRange($from, $to, $from.depth), $from.depth - 1);
}

/**
 * Holds each figure to one thing and its caption. What is typed or pasted at a figure's picture lands
 * on a line of its own beside the figure, and an edit that leaves a figure around anything else, such as a
 * picture deleted from over its caption, takes the figure away and keeps what it held.
 */
export function figurePlugin(): Plugin {
	/** The Backspace held down began in an empty caption, so its repeats stop at the block. */
	let spent = false;
	return new Plugin({
		props: {
			handleDOMEvents: {
				keydown(view, event) {
					if (event.key !== 'Backspace') return false;
					const empty = inEmptyCaption(view.state);
					if (empty || !event.repeat) {
						spent = empty;
						return false;
					}
					if (spent) event.preventDefault();
					return spent;
				}
			},
			handleTextInput(view: EditorView, _from, _to, text) {
				const tr = lineBeside(view.state);
				if (!tr) return false;
				view.dispatch(tr);
				const { from, to } = view.state.selection;
				const plain = () => view.state.tr.insertText(text, from, to);
				if (!view.someProp('handleTextInput', (f) => f(view, from, to, text, plain)))
					view.dispatch(plain());
				return true;
			},
			handlePaste(view: EditorView, event, slice) {
				const tr = lineBeside(view.state);
				if (!tr) return false;
				view.dispatch(tr);
				if (!view.someProp('handlePaste', (f) => f(view, event, slice)))
					view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());
				return true;
			}
		},
		appendTransaction(trs, _before, state) {
			if (!trs.some((tr) => tr.docChanged && !isRemote(tr))) return null;
			const found: number[] = [];
			state.doc.descendants((node, pos) => {
				if (node.type.name === 'figure' && !isSound(node)) found.unshift(pos);
				return !node.isTextblock;
			});
			if (!found.length) return null;
			// Named before `undoStepPlugin` reads it, so one undo takes back both.
			const tr = state.tr.setMeta('appendedTransaction', trs[0]);
			for (const pos of found) unwrap(tr, pos);
			return tr;
		}
	});
}
