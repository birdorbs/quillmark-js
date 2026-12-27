// The `#` menu, where a document has several kinds of card: `#` at the head of a paragraph lists
// them, and a pick starts a card there. A space ends the run, and the
// line is then `hash.ts`'s.
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { HASH } from './hash.js';
import {
	ending,
	highlight,
	triggerPlugin,
	type MenuState,
	type Trigger,
	type TriggerRun
} from './trigger.js';

/** A kind of card the menu offers, and which of a printed title and a body it takes text
 *  into. */
export interface CardKind {
	id: string;
	name: string;
	title: boolean;
	body: boolean;
}

export type KindMenuState = MenuState<CardKind>;

export interface KindHost {
	kinds: () => readonly CardKind[];
	/** Start a card of `kind` at the run the caret ends; false edits nothing. `was` is the document an
	 *  undo restores, where the line was changed to be cut. */
	start: (state: EditorState, kind: CardKind, was?: EditorState) => boolean;
}

/** The kinds a query names, by the start of any word of theirs. */
export function kindsNamed(kinds: readonly CardKind[], query: string): CardKind[] {
	const q = query.toLowerCase();
	return kinds.filter(({ name }) =>
		[name, ...name.split(/\s+/)].some((word) => word.toLowerCase().startsWith(q))
	);
}

const key = new PluginKey<TriggerRun | null>('quill-kinds');

const hostOf = (state: EditorState): KindHost | undefined =>
	key.get(state)?.spec.host as KindHost | undefined;

const trigger: Trigger<CardKind> = {
	key,
	char: '#',
	opensAt(state, pos) {
		const $pos = state.doc.resolve(pos);
		return (
			$pos.depth === 1 &&
			$pos.parentOffset === 0 &&
			$pos.parent.type === state.schema.nodes.paragraph
		);
	},
	offers(state, run) {
		return kindsNamed(hostOf(state)?.kinds() ?? [], run.query);
	},
	pick(view, _run, kind) {
		const { state } = view;
		view.dispatch(ending(trigger, state.tr));
		hostOf(state)?.start(state, kind);
	}
};

export function kindPlugin(
	host: KindHost,
	onState: (state: KindMenuState | undefined) => void
): Plugin {
	const plugin = triggerPlugin(trigger, onState);
	plugin.spec.host = host;
	return plugin;
}

const keptKey = new PluginKey<number | null>('quill-kinds-kept');

/** Remembers the `#` last left as text, its menu closed over it by a dismissal or a caret moved off.
 *  Mounted past {@link kindPlugin}, whose run it reads on both sides of a transaction. */
export function keptHashPlugin(): Plugin {
	return new Plugin<number | null>({
		key: keptKey,
		state: {
			init: () => null,
			apply: (tr, prev, old, next) => {
				const run = key.getState(old);
				const closed = run && !tr.docChanged && !key.getState(next);
				if (closed && trigger.offers(old, run).length) return run.from;
				if (prev === null) return null;
				const at = tr.mapping.mapResult(prev);
				return at.deletedAfter ? null : at.pos;
			}
		}
	});
}

/** Whether the `#` at `at` was left as text. */
export const hashKept = (state: EditorState, at: number): boolean => keptKey.getState(state) === at;

/** The kind a `# ` line the caret ends names, and nothing else, as the add buttons read. */
export function kindNamed(state: EditorState, kinds: readonly CardKind[]): CardKind | undefined {
	const { $from } = state.selection;
	if ($from.depth !== 1 || $from.parentOffset !== $from.parent.content.size) return undefined;
	const said = $from.parent.textContent.slice(HASH.length).trim().toLowerCase();
	return kinds.find(({ name }) => name.toLowerCase() === said);
}

/** Move the menu's cursor onto the kind `id`, or pick it: a pointer's half of the keys. */
export function focusKind(view: EditorView, id: string): void {
	highlight(trigger, view, (kind) => kind.id === id);
}

export function pickKind(view: EditorView, id: string): void {
	const run = key.getState(view.state);
	const kind = run && trigger.offers(view.state, run).find((k) => k.id === id);
	if (run && kind) trigger.pick(view, run, kind);
}
