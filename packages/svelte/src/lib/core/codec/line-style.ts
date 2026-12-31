// What a selection's lines are set as, text or a heading of a level, and the command that sets them:
// the format bar's style menu (`visual/FormatPopover.svelte`). A fence and a caption are no line
// here, each being what it is by its place.
import type { Node as PMNode } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';
import { spaceBreaks } from './blocks.js';
import { linesIn } from './list-toggle.js';

/** A heading's level, `0` for text. */
const levelOf = (line: PMNode): number =>
	line.type.name === 'heading' ? (line.attrs.level as number) : 0;

function styledLines({ doc, schema, selection }: EditorState): { pos: number; line: PMNode }[] {
	const { heading, paragraph } = schema.nodes;
	if (!heading || !paragraph) return [];
	return linesIn(doc, selection.from, selection.to)
		.map((pos) => ({ pos, line: doc.nodeAt(pos)! }))
		.filter(({ line }) => line.type === heading || line.type === paragraph);
}

/** The level every line of the selection is at, `0` for text; `null` where they differ, and
 *  `undefined` where the selection holds no line that takes one. */
export function lineStyle(state: EditorState): number | null | undefined {
	const [first, ...rest] = styledLines(state).map(({ line }) => levelOf(line));
	return rest.every((level) => level === first) ? first : null;
}

/** Set every line of the selection as text (`0`) or a heading `level` deep. A heading keeps its
 *  label and its numbering at any level, and a line that can be no heading where it stands, as a
 *  picture's in its figure, stays as it is. */
export function setLineStyle(level: number): Command {
	return (state, dispatch) => {
		const { heading, paragraph } = state.schema.nodes;
		const type = level ? heading : paragraph;
		if (!type) return false;
		const tr = state.tr;
		for (const { pos, line } of styledLines(state)) {
			if (levelOf(line) === level) continue;
			const $line = tr.doc.resolve(pos + 1);
			const parent = $line.node(-1);
			if (!parent.canReplaceWith($line.index(-1), $line.indexAfter(-1), type)) continue;
			spaceBreaks(tr, $line, type);
			const { label, numbered } = line.attrs;
			const kept = line.type === heading ? { label, numbered } : null;
			tr.setBlockType(pos + 1, pos + 1, type, level ? { ...kept, level } : null);
		}
		if (!tr.docChanged) return false;
		dispatch?.(tr.scrollIntoView());
		return true;
	};
}
