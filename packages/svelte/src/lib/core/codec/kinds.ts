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

export interface KindHost {
	kinds: () => readonly CardKind[];
	/** Start a card of `kind` at the run the caret ends; false edits nothing. */
	start: (state: EditorState, kind: CardKind) => boolean;
	/** Start a section at the heading the caret is in; false edits nothing. */
	section: (state: EditorState) => boolean;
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

/** What became of a run since it ended: `literal`, a `#` whose menu was closed over it, and
 *  `heading`, the one a space after it made, while the caret is in it. */
interface Spent {
	literal: number | null;
	heading: number | null;
}

const spentKey = new PluginKey<Spent>('quill-kinds-spent');

/** Mounted past {@link kindPlugin}, whose run it reads on both sides of a transaction. Enter in
 *  a `# ` heading just typed starts a card: of the kind it names, as the add buttons read, or else a
 *  section where the quill has one. */
export function spentHashPlugin(host: KindHost): Plugin {
	return new Plugin<Spent>({
		key: spentKey,
		state: {
			init: () => ({ literal: null, heading: null }),
			apply: (tr, prev, old, next) => {
				const run = key.getState(old);
				const ended = run && !key.getState(next) ? run : undefined;
				const { $from } = next.selection;
				const heading = $from.parent.type === next.schema.nodes.heading ? $from.start() : null;
				const kept = prev.heading === null ? null : tr.mapping.map(prev.heading, -1);
				const at = prev.literal === null ? undefined : tr.mapping.mapResult(prev.literal);
				return {
					literal:
						ended && !tr.docChanged && trigger.offers(old, ended).length
							? ended.from
							: at && !at.deletedAfter
								? at.pos
								: null,
					heading:
						heading !== null && ((ended && tr.docChanged) || heading === kept) ? heading : null
				};
			}
		},
		props: {
			handleKeyDown: (view, e) => {
				const { state } = view;
				const { $from, empty } = state.selection;
				if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return false;
				if (view.composing || !empty || spentKey.getState(state)?.heading !== $from.start())
					return false;
				if ($from.depth !== 1) return false;
				const said = $from.parent.textContent.trim().toLowerCase();
				const kind =
					$from.parentOffset === $from.parent.content.size &&
					host.kinds().find(({ name }) => name.toLowerCase() === said);
				return kind ? host.start(state, kind) : host.section(state);
			}
		}
	});
}

/** Keeps a `#` whose menu was closed over it as text: a space after it is a space, where it would
 *  start a heading. Mounted ahead of that shorthand. */
export function literalHashPlugin(): Plugin {
	return new Plugin({
		props: {
			handleTextInput: (view, from, to, text) => {
				const at = spentKey.getState(view.state)?.literal;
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
