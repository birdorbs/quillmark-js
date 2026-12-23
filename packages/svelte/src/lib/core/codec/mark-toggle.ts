// The mark toggle and what it reads. The format bar's button and the keymap run one command, and
// the button's pressed state is that command's own question: a mark the whole selection carries
// comes off, and one it carries in part or not at all goes on over all of it.
import { toggleMark } from 'prosemirror-commands';
import type { MarkType } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';

/** Put `type` on the whole selection, or take it off where the whole selection carries it. */
export const markToggle = (type: MarkType): Command =>
	toggleMark(type, null, { removeWhenPresent: false });

/** Whether every character of the selection that can carry `type` does, blanks aside. */
export function carriesMark(state: EditorState, type: MarkType): boolean {
	let carried = false;
	let missing = false;
	for (const { $from, $to } of state.selection.ranges)
		state.doc.nodesBetween($from.pos, $to.pos, (node, pos, parent) => {
			if (missing) return false;
			if (!node.isInline || !parent?.type.allowsMarkType(type)) return true;
			if (type.isInSet(node.marks)) carried = true;
			else if (!node.isText || node.text!.slice(Math.max(0, $from.pos - pos), $to.pos - pos).trim())
				missing = true;
			return true;
		});
	return carried && !missing;
}
