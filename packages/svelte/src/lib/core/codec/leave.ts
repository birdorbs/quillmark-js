// The body's way out by the keyboard.
//
// A body holds Tab (`keymap.ts`), so a keyboard that walked into one cannot walk out by
// the key that brought it. Escape opens the way: the next Tab or Shift-Tab is the
// browser's, which moves the focus on from the leaf in either direction, and any other
// key, a press or an edit hands Tab back to the body. The focus stays in the leaf between
// the two keys, so the place is drawn and announced throughout, and Shift-Tab leaves
// backwards as Tab leaves forwards.
//
// The leaf says so at the point of need. A Tab the body held and did nothing with names
// the way out, and Escape names the key it now waits for. A Tab that made a paragraph a
// list item names the way out too, being the press a keyboard passing through would make,
// and a Shift-Tab that took an item out of its list says so. The words stand in a status
// region beside the editable, empty at rest, so a reader hears them as they arrive.
import {
	Plugin,
	PluginKey,
	type Command,
	type EditorState,
	type Transaction
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

/** The hint's wording, in each of its two states. */
export interface LeaveStrings {
	/** After a Tab the body held to no effect: the way out, in keys. */
	leaveTaught: string;
	/** After Escape, while the next Tab leaves. */
	leaveArmed: string;
	/** After a Tab that made a paragraph a list item: what changed, and the way out. */
	leaveNested: string;
	/** After a Shift-Tab that took a list item out to a paragraph. */
	leaveLifted: string;
}

/** The package's English, beside the surface that draws it; the visual `strings` set extends it. */
export const DEFAULT_LEAVE_STRINGS: LeaveStrings = {
	leaveTaught: 'Esc, then Tab, to move on',
	leaveArmed: 'Tab to move on',
	leaveNested: 'Made a list item. Esc, then Tab, to move on',
	leaveLifted: 'Moved out of the list'
};

type Leave = 'idle' | 'taught' | 'armed' | 'nested' | 'lifted';

const leaveKey = new PluginKey<Leave>('qm.leave');

/** Keys that are part of the chord still being pressed, or the key that arms. */
const KEPT = new Set(['Shift', 'Control', 'Alt', 'Meta', 'Escape']);

const enter =
	(to: Leave): Command =>
	(state, dispatch) => {
		if (leaveKey.getState(state) === undefined) return false;
		dispatch?.(state.tr.setMeta(leaveKey, to));
		return true;
	};

/** Hand the next Tab to the browser. Declines in a state without {@link leavePlugin}. */
export const armLeave: Command = enter('armed');
/** Name the way out, after a Tab the body held. Declines as {@link armLeave}. */
export const teachLeave: Command = enter('taught');

/** `tr`, which a Tab or Shift-Tab is about to dispatch, carrying the words for what it did
 *  to the list around the caret. Unchanged in a state without {@link leavePlugin}. */
export function announce(
	state: EditorState,
	tr: Transaction,
	what: 'nested' | 'lifted'
): Transaction {
	return leaveKey.getState(state) === undefined ? tr : tr.setMeta(leaveKey, what);
}

const repeating = new WeakSet<EditorView>();

/** Whether the key `view` is handling is one the keyboard repeats while it is held down. */
export function heldDown(view: EditorView | undefined): boolean {
	return !!view && repeating.has(view);
}

const WORDS: Record<Exclude<Leave, 'idle'>, (words: LeaveStrings) => string> = {
	taught: (w) => w.leaveTaught,
	armed: (w) => w.leaveArmed,
	nested: (w) => w.leaveNested,
	lifted: (w) => w.leaveLifted
};

export function leavePlugin(strings: () => LeaveStrings): Plugin<Leave> {
	const rest = (view: EditorView): boolean => {
		if (leaveKey.getState(view.state) !== 'idle')
			view.dispatch(view.state.tr.setMeta(leaveKey, 'idle' satisfies Leave));
		return false;
	};
	return new Plugin<Leave>({
		key: leaveKey,
		state: {
			init: () => 'idle',
			apply: (tr, prev) =>
				(tr.getMeta(leaveKey) as Leave | undefined) ??
				(tr.docChanged || tr.selectionSet ? 'idle' : prev)
		},
		props: {
			handleDOMEvents: {
				// Ahead of every keymap, and answering `true` without preventing the default:
				// the view then runs no binding for the key, a list's indent included, and the
				// browser moves the focus.
				keydown: (view, e) => {
					if (e.repeat) repeating.add(view);
					else repeating.delete(view);
					const at = leaveKey.getState(view.state);
					if (at === 'idle' || KEPT.has(e.key)) return false;
					if (e.key === 'Tab') return at === 'armed' && !e.ctrlKey && !e.altKey && !e.metaKey;
					return rest(view);
				},
				blur: rest,
				mousedown: rest
			}
		},
		view: (view) => {
			const note = document.createElement('span');
			note.className = 'qm-leave-hint';
			note.setAttribute('role', 'status');
			view.dom.after(note);
			const draw = (): void => {
				const at = leaveKey.getState(view.state);
				const words = strings();
				const text = !at || at === 'idle' ? '' : WORDS[at](words);
				if (note.textContent !== text) note.textContent = text;
			};
			draw();
			return { update: draw, destroy: () => note.remove() };
		}
	});
}
