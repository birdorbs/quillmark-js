// The `#` menu, where a document has several kinds of card: `#` at the head of a paragraph lists
// them, and a pick starts a card there. Spaces after the `#` leave the list up, and words that name
// no kind hide it, the line then `hash.ts`'s, until they are deleted. Escape makes the line a heading.
import { Plugin, PluginKey, TextSelection, type EditorState } from 'prosemirror-state';
import type { DecorationSet, EditorView } from 'prosemirror-view';
import { closeHistory } from 'prosemirror-history';
import { consuming, toHeading } from './blocks.js';
import { HASH, kindAhead, restGhost } from './hash.js';
import { ISLAND_SLOT } from './islands.js';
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
}

/** The kinds a query names, by the start of any word of theirs. */
function kindsNamed(kinds: readonly CardKind[], query: string): CardKind[] {
	const q = query.toLowerCase();
	return kinds.filter(({ name }) =>
		[name, ...name.split(/\s+/)].some((word) => word.toLowerCase().startsWith(q))
	);
}

const key = new PluginKey<TriggerRun | null>('quill-kinds');

const hostOf = (state: EditorState): KindHost => key.get(state)!.spec.host as KindHost;

const trigger: Trigger<CardKind> = {
	key,
	char: '#',
	spaced: true,
	opensAt(state, pos) {
		const $pos = state.doc.resolve(pos);
		return (
			$pos.depth === 1 &&
			$pos.parentOffset === 0 &&
			$pos.parent.type === state.schema.nodes.paragraph
		);
	},
	offers(state, run) {
		return kindsNamed(hostOf(state).kinds(), run.query);
	},
	pick(view, _run, kind) {
		const { state } = view;
		view.dispatch(ending(trigger, state.tr));
		hostOf(state).start(state, kind);
	},
	escape(view, run) {
		const { state } = view;
		const words = state.selection.head - run.query.length;
		// `toHeading` answers with the caret at the head of the line alone.
		const atWords = state.apply(state.tr.setSelection(TextSelection.create(state.doc, words)));
		const done = consuming(atWords, run.from, words, toHeading(1));
		if (!done) return view.dispatch(ending(trigger, state.tr));
		const caret = run.from + run.query.length;
		const tr = done.tr.setSelection(TextSelection.create(done.tr.doc, caret));
		view.dispatch(closeHistory(ending(trigger, tr)));
	}
};

/** The kind the menu's cursor is on, while it is up. */
function kindOffered(state: EditorState): { run: TriggerRun; kind: CardKind } | null {
	const run = key.getState(state);
	const offers = run ? trigger.offers(state, run) : [];
	const kind = run && offers[Math.min(run.index, offers.length - 1)];
	return run && kind ? { run, kind } : null;
}

export const kindMenuUp = (state: EditorState): boolean => !!kindOffered(state);

/** What the file's line has that this one lacks, were the kind the cursor is on picked. */
function kindGhost(state: EditorState): DecorationSet | null {
	const { $from } = state.selection;
	const offered = kindOffered(state);
	if (!offered) return null;
	const { run, kind } = offered;
	if ($from.parentOffset !== $from.parent.content.size)
		return !run.query && $from.parentOffset === HASH.length ? kindAhead(state, kind.id) : null;
	if (!kind.id.toLowerCase().startsWith(run.query.toLowerCase())) return null;
	const space = $from.pos === run.from + 1 ? ' ' : '';
	return restGhost(state, `${space}${kind.id.slice(run.query.length)} ::`);
}

export function kindPlugin(
	host: KindHost,
	onState: (state: KindMenuState | undefined) => void
): Plugin {
	const plugin = triggerPlugin(trigger, onState, kindGhost);
	plugin.spec.host = host;
	return plugin;
}

/** A `# ` line written as a card's is in the file, `# finding :: Loose railing`. */
export interface CardLine {
	kind: CardKind;
	/** The offset in the line its title starts at. */
	title: number;
	/** What is left to type of the ` ::`, empty once it stands. */
	rest: string;
}

/** The card the `# ` line the caret is in is written as: a kind's id or its name, as the add buttons
 *  read, in either case, then a ` ::` or no more of one than is typed. */
export function cardLine(state: EditorState, kinds: readonly CardKind[]): CardLine | undefined {
	const { $from } = state.selection;
	if ($from.depth !== 1) return undefined;
	const line = $from.parent;
	const typed = line.textBetween(HASH.length, line.content.size, ISLAND_SLOT, ISLAND_SLOT);
	const said = typed.trimStart();
	const head = HASH.length + typed.length - said.length;
	for (const kind of kinds)
		for (const word of [kind.id, kind.name]) {
			if (!said.toLowerCase().startsWith(word.toLowerCase())) continue;
			const past = said.slice(word.length);
			const mark = /^\s+::(?:\s+|$)/.exec(past);
			if (mark) return { kind, title: head + word.length + mark[0].length, rest: '' };
			if ($from.parentOffset === line.content.size && ' ::'.startsWith(past))
				return { kind, title: line.content.size, rest: ' ::'.slice(past.length) };
		}
	return undefined;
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
