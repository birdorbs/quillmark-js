// The body's way out by the keyboard.
//
// A body holds Tab (`keymap.ts`), so a keyboard that walked into one cannot walk out by
// the key that brought it. Escape opens the way: the next Tab or Shift-Tab is the
// browser's, which moves the focus on from the leaf in either direction, and any other
// key, a press or an edit hands Tab back to the body. The focus stays in the leaf between
// the two keys, and Shift-Tab leaves backwards as Tab leaves forwards.
//
// The leaf names the way out in its accessible description, so a reader hears it on
// arriving, the moment a key it does not expect would trap it. Nothing is drawn: a
// pointer has no use for it, and a sighted keyboard finds the key in the shortcut list.
import { Plugin, PluginKey, type Command, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

/** The way out's wording. */
export interface LeaveStrings {
	/** The leaf's description: the way out, in keys. */
	leaveHint: string;
}

/** The package's English, beside the surface that says it; the visual `strings` set extends it. */
export const DEFAULT_LEAVE_STRINGS: LeaveStrings = {
	leaveHint: 'Esc, then Tab, to move on'
};

const leaveKey = new PluginKey<boolean>('qm.leave');

/** Keys that are part of the chord still being pressed, or the key that arms. */
const KEPT = new Set(['Shift', 'Control', 'Alt', 'Meta', 'Escape']);

/** Hand the next Tab to the browser. Declines in a state without {@link leavePlugin}. */
export const armLeave: Command = (state, dispatch) => {
	if (leaveKey.getState(state) === undefined) return false;
	dispatch?.(state.tr.setMeta(leaveKey, true));
	return true;
};

/** Whether the next Tab is the browser's. */
export const leaving = (state: EditorState): boolean => !!leaveKey.getState(state);

const repeating = new WeakSet<EditorView>();

/** Whether the key `view` is handling is one the keyboard repeats while it is held down. */
export function heldDown(view: EditorView | undefined): boolean {
	return !!view && repeating.has(view);
}

let minted = 0;

export function leavePlugin(strings: () => LeaveStrings): Plugin<boolean> {
	const rest = (view: EditorView): boolean => {
		if (leaveKey.getState(view.state)) view.dispatch(view.state.tr.setMeta(leaveKey, false));
		return false;
	};
	return new Plugin<boolean>({
		key: leaveKey,
		state: {
			init: () => false,
			apply: (tr, armed) =>
				(tr.getMeta(leaveKey) as boolean | undefined) ??
				(tr.docChanged || tr.selectionSet ? false : armed)
		},
		props: {
			handleDOMEvents: {
				// Ahead of every keymap, and answering `true` without preventing the default:
				// the view then runs no binding for the key, a list's indent included, and the
				// browser moves the focus.
				keydown: (view, e) => {
					if (e.repeat) repeating.add(view);
					else repeating.delete(view);
					if (!leaveKey.getState(view.state) || KEPT.has(e.key)) return false;
					if (e.key === 'Tab') return !e.ctrlKey && !e.altKey && !e.metaKey;
					return rest(view);
				},
				blur: rest,
				mousedown: rest
			}
		},
		view: (view) => {
			const note = document.createElement('span');
			note.className = 'qm-leave-hint';
			note.id = `qm-leave-${++minted}`;
			view.dom.after(note);
			// The leaf's own `attributes` prop owns `aria-describedby` and rewrites it when its
			// notes change, so the id goes back on after every update the view draws. A leaf
			// read and not edited holds no key, so it names no way out.
			const draw = (): void => {
				const text = strings().leaveHint;
				if (note.textContent !== text) note.textContent = text;
				const ids = (view.dom.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
				const kept = ids.filter((id) => id !== note.id);
				const want = view.editable ? [...kept, note.id] : kept;
				if (want.join(' ') === ids.join(' ')) return;
				if (want.length) view.dom.setAttribute('aria-describedby', want.join(' '));
				else view.dom.removeAttribute('aria-describedby');
			};
			draw();
			return { update: draw, destroy: () => note.remove() };
		}
	});
}
