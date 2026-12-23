// A figure's keys. Its caption is a line of its own: Enter leaves the figure from it, and no join
// carries text across its edges, which would make a body line of the caption or a caption of one.
// The figure's own edges are `isolating` (`schema.ts`), so upstream's joins and lifts stop there
// and the Enter that leaves a figure from its last line is here.
import { chainCommands } from 'prosemirror-commands';
import type { Node as PMNode, ResolvedPos, Schema } from 'prosemirror-model';
import { Selection, TextSelection, type Command } from 'prosemirror-state';
import { dropCaption } from './figure-chrome.js';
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

/** Enter in an empty last line of a figure that holds more: the line moves out under the figure. */
const leaveFigure: Command = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if (!empty || !inFigure($from) || inCaption($from) || !isEmptyLine($from.parent)) return false;
	const figure = $from.node(-1);
	const index = $from.index(-1);
	if (index !== figure.childCount - 1 || !figure.canReplace(index, index + 1)) return false;
	if (figure.childCount === 1) return false;
	const tr = state.tr.delete($from.before(), $from.after());
	const at = tr.mapping.map($from.after(-1));
	tr.insert(at, state.schema.nodes.paragraph.create());
	dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
	return true;
};

/** Backspace in a figure that is one empty line: the figure becomes a paragraph. */
const dropEmptyFigure: Command = (state, dispatch) => {
	const { $from, empty } = state.selection;
	if (!empty || !inFigure($from) || !isEmptyLine($from.parent)) return false;
	if ($from.node(-1).childCount !== 1) return false;
	const at = $from.before(-1);
	const tr = state.tr.replaceWith(at, $from.after(-1), state.schema.nodes.paragraph.create());
	dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView());
	return true;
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
		Enter: chainCommands(leaveCaption, leaveFigure),
		Backspace: chainCommands(dropEmptyFigure, dropCaption, againstCaption(-1)),
		Delete: againstCaption(1)
	};
}
