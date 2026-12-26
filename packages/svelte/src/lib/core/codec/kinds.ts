// The `#` menu, where a document has several kinds of card: `#` at the head of a paragraph lists
// them, and a pick starts a card there. `# ` stays the heading shorthand (`inputrules.ts`), a space
// ending the run.
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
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

interface KindHost {
	kinds: () => readonly CardKind[];
	/** Start a card of `kind` at the run the caret ends; false edits nothing. */
	start: (state: EditorState, kind: CardKind) => boolean;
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
		const query = run.query.toLowerCase();
		return (hostOf(state)?.kinds() ?? []).filter(({ name }) =>
			[name, ...name.split(/\s+/)].some((word) => word.toLowerCase().startsWith(query))
		);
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

const literalKey = new PluginKey<number | null>('quill-kinds-literal');

/** Keeps a `#` whose menu was closed over it as text: a space after it is a space, where it would
 *  start a heading or a card. Mounted ahead of both shorthands. */
export function literalHashPlugin(): Plugin {
	return new Plugin<number | null>({
		key: literalKey,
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
		},
		props: {
			handleTextInput: (view, from, to, text) => {
				const at = literalKey.getState(view.state);
				if (text !== ' ' || from !== to || at == null || from !== at + 1) return false;
				view.dispatch(view.state.tr.insertText(' ', from));
				return true;
			}
		}
	});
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
