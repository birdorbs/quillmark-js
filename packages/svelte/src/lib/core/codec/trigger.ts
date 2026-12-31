// The run a trigger character opens and the menu over it, shared by `/` (`slash.ts`) and `@`
// (`refs.ts`). A trigger typed at a word boundary starts a run, the text typed after it filters a
// list, and a pick consumes exactly the run.
//
// The plugin owns the whole menu model (the run, the query, the highlighted index, the offers) and
// the chrome owns only its pixels, so ↑/↓/Enter/Escape are the leaf's keys while the caret stays
// in the contenteditable, not a focus-taking listbox that would move the selection a pick is
// measured against.
import { keydownHandler } from 'prosemirror-keymap';
import {
	Plugin,
	type Command,
	type EditorState,
	type PluginKey,
	type Transaction
} from 'prosemirror-state';
import type { EditorProps, EditorView } from 'prosemirror-view';
import { rangeAnchor, type RangeAnchor } from './anchor.js';
import { ISLAND_SLOT } from './islands.js';
import { isRemote } from './remote.js';

/**
 * A menu as the chrome sees it: the offers the query matched, the keyboard's cursor, and the
 * trigger's anchor to hang off. `undefined` is a closed menu. An empty `items` is a live trigger
 * with nothing to offer, drawn as nothing: the run is the shape of the text and the menu the shape
 * of the match, so a query typed past the last match can narrow back into one.
 */
export interface MenuState<T> {
	items: T[];
	index: number;
	query: string;
	/**
	 * The trigger's caret to hang off, live rather than measured (`anchor.ts`): an open menu
	 * outlives any one scroll position.
	 */
	anchor: RangeAnchor;
}

/**
 * The live trigger: where its character sits, what has been typed after it, and which offer the
 * keyboard is on.
 */
export interface TriggerRun {
	from: number;
	query: string;
	index: number;
	/** The run was pressed open at an empty line, so no character starts it: `from` is where the query
	 *  does, and a dismissal leaves nothing. */
	pressed?: boolean;
}

type TriggerMeta = { op: 'open' } | { op: 'dismiss' } | { op: 'index'; index: number };

/** What tells one trigger from another. */
export interface Trigger<T> {
	key: PluginKey<TriggerRun | null>;
	char: string;
	/** Whether the run goes on through spaces, for a trigger whose line is text of its own: they are
	 *  skipped ahead of the query and part of it after, so words that match nothing hide the menu and
	 *  deleting them brings it back. */
	spaced?: boolean;
	/** Whether the character just typed at `pos` opens a run. */
	opensAt(state: EditorState, pos: number): boolean;
	/** The offers a live run has. */
	offers(state: EditorState, run: TriggerRun): T[];
	/** Consume the run and do what `item` names. */
	pick(view: EditorView, run: TriggerRun, item: T): void;
	/** What Escape makes of the run, where it is more than text left as typed. */
	escape?(view: EditorView, run: TriggerRun): void;
}

/** The trigger run's text: everything between its character and the caret, `null` once the run is
 *  over. A space ends it, but for a `spaced` trigger's: a menu that survives one is a menu that eats a
 *  sentence. */
function runQuery<T>(
	{ char, spaced }: Trigger<T>,
	state: EditorState,
	from: number,
	pressed = false
): string | null {
	const { $head, head, empty } = state.selection;
	if (pressed) {
		if (!empty || from !== $head.start()) return null;
		const typed = state.doc.textBetween(from, head, ISLAND_SLOT, ISLAND_SLOT);
		return /[\s￼]/.test(typed) ? null : typed;
	}
	if (!empty || head <= from) return null;
	if (state.doc.textBetween(from, from + 1, ISLAND_SLOT, ISLAND_SLOT) !== char) return null;
	const typed = state.doc.textBetween(from + 1, head, ISLAND_SLOT, ISLAND_SLOT);
	if (spaced) return typed.includes(ISLAND_SLOT) ? null : typed.trimStart();
	return /[\s￼]/.test(typed) ? null : typed;
}

/** Mark `tr` as ending the run. */
export function ending<T>(trigger: Trigger<T>, tr: Transaction): Transaction {
	return tr.setMeta(trigger.key, { op: 'dismiss' } satisfies TriggerMeta);
}

/** Open the menu at the empty line the caret is on, or close the one open there: a press on what
 *  names it. */
export function pressTrigger<T>(trigger: Trigger<T>, view: EditorView): void {
	const op = trigger.key.getState(view.state) ? 'dismiss' : 'open';
	view.dispatch(view.state.tr.setMeta(trigger.key, { op } satisfies TriggerMeta));
}

/** Close the menu. The text stays as typed. */
const dismiss = <T>(trigger: Trigger<T>, view: EditorView): void =>
	view.dispatch(ending(trigger, view.state.tr));

/** Move the keyboard cursor onto the offer `named` picks out (a pointer entering an item): one
 *  highlight lane. */
export function highlight<T>(
	trigger: Trigger<T>,
	view: EditorView,
	named: (item: T) => boolean
): void {
	const run = trigger.key.getState(view.state);
	const index = run ? trigger.offers(view.state, run).findIndex(named) : -1;
	if (index < 0) return;
	view.dispatch(view.state.tr.setMeta(trigger.key, { op: 'index', index } satisfies TriggerMeta));
}

/**
 * The trigger plugin. It holds the run in PM state, so a caret move out of it, an undo or a
 * re-hydrate fail the recompute and close the menu without a listener. A dismissal edits no text;
 * only a pick does, consuming exactly the run.
 *
 * Its keys decline on an empty offer list rather than a dead run (§`MenuState`), so a body with no
 * menu on screen keeps Enter, Escape and the arrows as it had them. Mounted ahead of every other
 * link that binds them: Escape has three claimants over a table (this menu, the format popover, an
 * island selection), and this is the innermost that can be open over a caret in text.
 */
export function triggerPlugin<T>(
	trigger: Trigger<T>,
	onState: (state: MenuState<T> | undefined, view: EditorView) => void,
	decorations?: EditorProps['decorations']
): Plugin<TriggerRun | null> {
	const { key } = trigger;
	const live = (state: EditorState): { run: TriggerRun; items: T[] } | undefined => {
		const run = key.getState(state);
		const items = run ? trigger.offers(state, run) : [];
		return run && items.length ? { run, items } : undefined;
	};
	const move =
		(delta: number) =>
		(state: EditorState, dispatch?: (tr: Transaction) => void): boolean => {
			const menu = live(state);
			if (!menu) return false;
			const { run, items } = menu;
			const index = (run.index + delta + items.length) % items.length;
			dispatch?.(state.tr.setMeta(key, { op: 'index', index } satisfies TriggerMeta));
			return true;
		};
	const take: Command = (state, _dispatch, view) => {
		const menu = live(state);
		if (!menu || !view) return false;
		const { run, items } = menu;
		trigger.pick(view, run, items[Math.min(run.index, items.length - 1)]!);
		return true;
	};
	return new Plugin<TriggerRun | null>({
		key,
		state: {
			init: () => null,
			apply: (tr, prev, old, next) => {
				const meta = tr.getMeta(key) as TriggerMeta | undefined;
				if (meta?.op === 'dismiss') return null;
				if (meta?.op === 'open') {
					const from = next.selection.head;
					return { from, query: '', index: 0, pressed: true };
				}
				if (meta?.op === 'index' && prev) return { ...prev, index: meta.index };
				if (prev) {
					const from = tr.mapping.map(prev.from, -1);
					const query = runQuery(trigger, next, from, prev.pressed);
					if (query === null) return null;
					// A key that changed the line and typed nothing, as Backspace does, is done with the menu.
					if (prev.pressed && tr.docChanged && !isRemote(tr) && !query && !prev.query) return null;
					// A caret walked back through words written past the menu is not a query retyped.
					const walked = !tr.docChanged && !next.selection.eq(old.selection);
					if (trigger.spaced && walked && !trigger.offers(old, prev).length) return null;
					// A query nothing matches keeps the run and loses the menu (§`MenuState`);
					// ending the run would leave only the bare character as the way back.
					return { ...prev, from, query, index: query === prev.query ? prev.index : 0 };
				}
				// Another writer's edit types no trigger, whatever the caret stands after.
				if (!tr.docChanged || isRemote(tr) || !next.selection.empty) return null;
				const head = next.selection.head;
				const typed = next.doc.textBetween(Math.max(0, head - 1), head, ISLAND_SLOT, ISLAND_SLOT);
				if (typed !== trigger.char) return null;
				if (!trigger.opensAt(next, head - 1)) return null;
				return { from: head - 1, query: '', index: 0 };
			}
		},
		props: {
			...(decorations && { decorations }),
			handleKeyDown: keydownHandler({
				ArrowDown: move(1),
				ArrowUp: move(-1),
				Enter: take,
				Tab: take,
				Escape: (state, _dispatch, view) => {
					const menu = live(state);
					if (!menu || !view) return false;
					if (trigger.escape) trigger.escape(view, menu.run);
					else dismiss(trigger, view);
					return true;
				}
			}),
			// A press in the text closes the menu wherever it lands, the caret it is at included,
			// where no selection change would end the run.
			// A run belongs to a focused caret. A blur dispatches no transaction, so the run outlives
			// it while the chrome's outside-press layer closes the menu; refocusing the same caret
			// would leave the surface shut over keys it still claims. An item's own press never
			// reaches here: the chrome swallows its `mousedown`.
			handleDOMEvents: {
				mousedown: (view) => {
					if (live(view.state)) dismiss(trigger, view);
					return false;
				},
				blur: (view) => {
					if (key.getState(view.state)) dismiss(trigger, view);
					return false;
				}
			}
		},
		view: (view) => {
			// One report per state, and only when something the chrome draws changed.
			let last = '';
			const push = () => {
				const run = key.getState(view.state);
				const signature = run ? `${run.from}\0${run.query}\0${run.index}` : '';
				if (signature === last) return;
				last = signature;
				if (!run) return onState(undefined, view);
				const items = trigger.offers(view.state, run);
				onState(
					{
						items,
						index: Math.min(run.index, Math.max(0, items.length - 1)),
						query: run.query,
						anchor: rangeAnchor(view, run.from, run.from)
					},
					view
				);
			};
			push();
			return { update: push, destroy: () => last && onState(undefined, view) };
		}
	});
}
