// What a reference points at, and the `@` menu that picks it: the entries of the document's
// bibliography, and what the leaf itself holds that has a name (its figures, tables, listings,
// display equations and headings).
//
// A label is plumbing. A pick, or a typed key, names its target by the label it has, and a target
// that has none is given one by the same pick (`labelFor`); no control shows or edits a label.
//
// The bibliography is scanned to list its entries and never to judge a key: what a reference
// resolves to is the engine's to say, and its word arrives as `RefScope.unresolved`.
import type { Node as PMNode } from 'prosemirror-model';
import {
	Plugin,
	PluginKey,
	TextSelection,
	type EditorState,
	type Transaction
} from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { bibEntries, type BibEntry } from './bibtex.js';
import { ISLAND_SLOT, placeInline, type IslandNodeAttrs } from './islands.js';
import {
	ending,
	highlight,
	triggerPlugin,
	type MenuState,
	type Trigger,
	type TriggerRun
} from './trigger.js';
import { joinStep } from './undo.js';

/** The document's bibliography, as the main card declares it. */
export interface Bibliography {
	/** The field's title. */
	title: string;
	/** The BibTeX it holds, empty where it holds none. */
	source: string;
	/** Move the focus to the field. */
	focus(): void;
}

/** What a leaf's references can name past its own content, and what the engine says of them. */
export interface RefScope {
	/** Absent where the quill declares no bibliography. */
	bibliography?: Bibliography;
	/** The keys the engine reported as naming nothing (`ref::unresolved`). */
	unresolved?: ReadonlySet<string>;
}

/** A thing a leaf holds that a reference can name. */
export type RefKind = 'figure' | 'table' | 'listing' | 'equation' | 'section';

export interface RefStrings {
	/** The `@` menu's accessible name. */
	refLabel: string;
	/** A row's kind, at its end; `citation` for a bibliography entry. */
	refKind: (kind: RefKind | 'citation') => string;
	/** A bibliography entry's name, by its authors' family names and its year, either of which it
	 *  may not give. */
	refCitation: (authors: readonly string[], year: string | undefined) => string;
	/** The one row over an empty bibliography, by the field's title; a pick goes to the field. */
	refNoEntries: (field: string) => string;
	/** The title of a reference whose key names nothing. */
	refUnresolved: (key: string) => string;
}

const KINDS: Record<RefKind | 'citation', string> = {
	citation: 'Citation',
	figure: 'Figure',
	table: 'Table',
	listing: 'Listing',
	equation: 'Equation',
	section: 'Section'
};

export const DEFAULT_REF_STRINGS: RefStrings = {
	refLabel: 'Refer to',
	refKind: (kind) => KINDS[kind],
	refCitation: ([first = '', second, ...more], year) => {
		const who = more.length ? `${first} et al.` : second ? `${first} and ${second}` : first;
		return [who, year].filter(Boolean).join(', ');
	},
	refNoEntries: (field) => `Paste BibTeX into ${field} to cite it`,
	refUnresolved: (key) => `Nothing in this document is named ${key}`
};

/** The leaf a reference is written in. */
export interface RefHost {
	scope: () => RefScope;
	strings: () => RefStrings;
	/** The view holding what a reference can name, where it is not the one written in: a table
	 *  cell's leaf. */
	leaf?: () => EditorView;
}

/** A menu row: what it says, and what a pick does. */
export interface RefRow {
	id: string;
	name: string;
	/** Beside the name, muted: a work's title. */
	detail?: string;
	/** At the row's end; absent on the row that is no target. */
	kind?: string;
	target: { key: string } | { at: Target } | { focus: () => void };
}

// ── What a leaf holds ───────────────────────────────────────────────────────

interface Target {
	pos: number;
	kind: RefKind;
	/** The figure's own kind, where it is a word of the writer's: `algorithm`. */
	word?: string;
	/** Its caption, heading or TeX. */
	text: string;
	label?: string;
}

const PREFIX: Record<RefKind, string> = {
	figure: 'fig',
	table: 'tbl',
	listing: 'lst',
	equation: 'eq',
	section: 'sec'
};

const labelIn = (attrs: unknown): string | undefined => {
	const label = (attrs as { label?: unknown } | null)?.label;
	return typeof label === 'string' ? label : undefined;
};

function figureTarget(node: PMNode, pos: number): Target | undefined {
	const blocks: PMNode[] = [];
	let caption = '';
	node.forEach((child) => {
		if (child.type.name === 'caption') caption = child.textContent.trim();
		else blocks.push(child);
	});
	const props = node.attrs.props as { kind?: unknown };
	const label = labelIn(props);
	if (!caption && !label) return undefined;
	const word = typeof props.kind === 'string' ? props.kind : undefined;
	const only = blocks.length === 1 ? blocks[0]!.type.name : '';
	const own = only === 'island_block' ? 'table' : only === 'code_block' ? 'listing' : 'figure';
	const kind = word === 'table' || word === 'listing' || word === 'figure' ? word : own;
	return { pos, kind, ...(word && word !== kind && { word }), text: caption, label };
}

const targetsOf = new WeakMap<PMNode, Target[]>();

/**
 * What `doc` holds that a reference can name, in its order: a figure with a caption or a label, a
 * numbered display equation, and a numbered heading. An unnumbered one prints no number to refer
 * by.
 */
export function refTargets(doc: PMNode): Target[] {
	const known = targetsOf.get(doc);
	if (known) return known;
	const out: Target[] = [];
	doc.descendants((node, pos) => {
		const name = node.type.name;
		if (name === 'figure') {
			const target = figureTarget(node, pos);
			if (target) out.push(target);
		} else if (name === 'heading') {
			const text = node.textContent.trim();
			if (text && node.attrs.numbered)
				out.push({ pos, kind: 'section', text, label: labelIn(node.attrs) });
		} else if (name === 'island_inline' && node.attrs.islandType === 'math') {
			const { display, numbered, tex } = node.attrs.props as Record<string, unknown>;
			if (display && numbered !== false && typeof tex === 'string' && tex)
				out.push({ pos, kind: 'equation', text: tex, label: labelIn(node.attrs.props) });
		}
		return true;
	});
	targetsOf.set(doc, out);
	return out;
}

/** Every label `doc` holds, a reference's reach or not. */
export function labels(doc: PMNode): Set<string> {
	const out = new Set<string>();
	doc.descendants((node) => {
		const label = labelIn(node.attrs.props ?? node.attrs);
		if (label !== undefined) out.add(label);
	});
	return out;
}

/** `text` without its case or its accents, as a query is compared. */
const folded = (text: string): string =>
	text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** How many words of a caption or a heading a label keeps. */
const SLUG_WORDS = 4;

/** A label for `target` that nothing in `doc` holds: its kind, then its first words in ASCII, or a
 *  number where it has none and for an equation. */
export function labelFor(doc: PMNode, target: Target): string {
	const held = labels(doc);
	const prefix = PREFIX[target.kind];
	const words = target.kind === 'equation' ? [] : (folded(target.text).match(/[a-z0-9]+/g) ?? []);
	const slug = words.slice(0, SLUG_WORDS).join('-');
	const first = slug && `${prefix}:${slug}`;
	if (first && !held.has(first)) return first;
	const stem = slug ? `${first}-` : `${prefix}:`;
	let n = slug ? 2 : 1;
	while (held.has(`${stem}${n}`)) n++;
	return `${stem}${n}`;
}

/** The steps giving the target at `pos` its label. */
function setLabel(tr: Transaction, { pos }: Target, label: string): void {
	const { props } = tr.doc.nodeAt(pos)!.attrs;
	if (props) tr.setNodeAttribute(pos, 'props', { ...(props as object), label });
	else tr.setNodeAttribute(pos, 'label', label);
}

// ── What a host can name ────────────────────────────────────────────────────

const leafDoc = (host: RefHost, state: EditorState): PMNode => host.leaf?.().state.doc ?? state.doc;

const entriesOf = (host: RefHost): BibEntry[] => {
	const source = host.scope().bibliography?.source;
	return source ? bibEntries(source) : [];
};

/** Whether `key` is exactly an entry of the bibliography or a label the leaf holds. */
export function namesSomething(host: RefHost, state: EditorState, key: string): boolean {
	return entriesOf(host).some((e) => e.key === key) || labels(leafDoc(host, state)).has(key);
}

/** The most rows a menu draws. */
const ROWS = 50;

/** Whether `query` starts a word of any of `texts`, or the whole of one. */
function matches(query: string, texts: readonly (string | undefined)[]): boolean {
	const q = folded(query);
	return (
		!q ||
		texts.some((text) => {
			if (!text) return false;
			const t = folded(text);
			return t.startsWith(q) || t.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(q));
		})
	);
}

/** An entry's name: its authors and year, or its title or key where it gives no author. */
function entryName(entry: BibEntry, strings: RefStrings): string {
	return entry.authors.length
		? strings.refCitation(entry.authors, entry.year)
		: (entry.title ?? entry.key);
}

const kindOf = (target: Target, strings: RefStrings): string =>
	target.word
		? target.word.charAt(0).toUpperCase() + target.word.slice(1)
		: strings.refKind(target.kind);

/** The scopes a command opens the menu over (`slash.ts`). */
export type RefMenuScope = 'citation' | 'reference';

function offers(host: RefHost, state: EditorState, { query, scope }: TriggerRun): RefRow[] {
	const strings = host.strings();
	const out: RefRow[] = [];
	const bibliography = host.scope().bibliography;
	if (scope !== 'reference') {
		const kind = strings.refKind('citation');
		for (const entry of entriesOf(host)) {
			const { key, title } = entry;
			const name = entryName(entry, strings);
			if (!matches(query, [name, ...entry.authors, title, kind, key])) continue;
			out.push({
				id: `@${key}`,
				name,
				...(title && title !== name && { detail: title }),
				kind,
				target: { key }
			});
		}
		if (scope === 'citation' && bibliography && !entriesOf(host).length)
			out.push({
				id: 'none',
				name: strings.refNoEntries(bibliography.title),
				target: { focus: bibliography.focus }
			});
	}
	if (scope !== 'citation')
		for (const at of refTargets(leafDoc(host, state))) {
			const kind = kindOf(at, strings);
			if (!matches(query, [at.text, kind, at.label, PREFIX[at.kind]])) continue;
			out.push({ id: String(at.pos), name: at.text || at.label!, kind, target: { at } });
		}
	return out.slice(0, ROWS);
}

// ── The menu ────────────────────────────────────────────────────────────────

/** The chrome's view of a live `@` menu. */
export type RefMenuState = MenuState<RefRow>;

export const refsKey = new PluginKey<TriggerRun | null>('quill-refs');

/** What stands before an `@` that points at something, rather than one inside a word or an
 *  address; an `@` after a `[` is spelling a reference out (`inputrules.ts`). */
const BEFORE = /[\s(\-\u2010-\u2015"'\u2018\u201C\uFFFC]/;

function opensAt(state: EditorState, pos: number): boolean {
	const $pos = state.doc.resolve(pos);
	if (!$pos.parent.isTextblock || $pos.parent.type.spec.code) return false;
	if (
		state.doc
			.resolve(pos + 1)
			.marks()
			.some((m) => m.type.spec.code || m.type.name === 'code')
	)
		return false;
	return (
		$pos.parentOffset === 0 ||
		BEFORE.test(state.doc.textBetween(pos - 1, pos, ISLAND_SLOT, ISLAND_SLOT))
	);
}

/** A reference of `props` in place of `[from, to)`, the caret after it. */
export function placeRef(tr: Transaction, from: number, to: number, props: unknown): Transaction {
	placeInline(tr, from, to, 'ref', props);
	return tr.setSelection(TextSelection.create(tr.doc, from + 1));
}

function trigger(host: RefHost): Trigger<RefRow> {
	const self: Trigger<RefRow> = {
		key: refsKey,
		char: '@',
		opensAt,
		offers: (state, run) => offers(host, state, run),
		pick(view, run, { target }) {
			const to = view.state.selection.head;
			const land = (tr: Transaction, then: () => void = () => view.dispatch(tr)) => {
				ending(self, tr.scrollIntoView());
				// The character a command typed is no step of its own.
				if (run.scope === undefined) then();
				else joinStep(then);
			};
			if ('focus' in target) {
				land(view.state.tr.delete(run.from, to));
				target.focus();
				return;
			}
			if ('key' in target) {
				land(placeRef(view.state.tr, run.from, to, { items: [{ key: target.key }] }));
				return;
			}
			const { at } = target;
			const leaf = host.leaf?.() ?? view;
			const key = at.label ?? labelFor(leaf.state.doc, at);
			const props = { items: [{ key }] };
			if (leaf === view) {
				const tr = view.state.tr;
				if (at.label === undefined) setLabel(tr, at, key);
				land(placeRef(tr, run.from, to, props));
				return;
			}
			// A cell writes through its leaf, so its label lands there first and the reference
			// joins that step.
			const joined = at.label === undefined;
			if (joined) {
				const tr = leaf.state.tr;
				setLabel(tr, at, key);
				leaf.dispatch(tr);
			}
			const tr = placeRef(view.state.tr, run.from, to, props);
			land(tr, () => (joined ? joinStep(() => view.dispatch(tr)) : view.dispatch(tr)));
		}
	};
	return self;
}

/** The host a leaf's references are written through; `undefined` in a leaf mounted without. */
export function refHost(state: EditorState): RefHost | undefined {
	return refsKey.get(state)?.spec.host as RefHost | undefined;
}

/** The `@` menu of a leaf or a table cell. */
export function refMenuPlugin(
	host: RefHost,
	onState: (state: RefMenuState | undefined, view: EditorView) => void
): Plugin {
	const plugin = triggerPlugin(trigger(host), onState);
	plugin.spec.host = host;
	return plugin;
}

/** Move the menu's cursor onto the row `id`, or run it: a pointer's half of the keys. */
export function focusRefRow(view: EditorView, id: string): void {
	const host = refHost(view.state);
	if (host) highlight(trigger(host), view, (row) => row.id === id);
}

export function runRefRow(view: EditorView, id: string): void {
	const host = refHost(view.state);
	const run = refsKey.getState(view.state);
	if (!host || !run) return;
	const self = trigger(host);
	const row = self.offers(view.state, run).find((r) => r.id === id);
	if (!row) return;
	self.pick(view, run, row);
	if (!('focus' in row.target)) view.focus();
}

// ── What a reference says of itself ─────────────────────────────────────────

/** Each key a reference's props name. */
export function keysOf(props: unknown): string[] {
	const items = (props as { items?: unknown } | null)?.items;
	if (!Array.isArray(items)) return [];
	return items
		.map((item) => (item as { key?: unknown } | null)?.key)
		.filter((key): key is string => typeof key === 'string');
}

/** What `key` names, in words, or `undefined` where neither the leaf nor the bibliography holds it. */
function described(host: RefHost, doc: PMNode, key: string): string | undefined {
	const target = refTargets(doc).find((t) => t.label === key);
	if (target) return target.text || undefined;
	const entry = entriesOf(host).find((e) => e.key === key);
	if (!entry) return undefined;
	const name = entryName(entry, host.strings());
	return entry.title && entry.title !== name ? `${entry.title}. ${name}` : name;
}

/**
 * Each reference's title, what it names or that it names nothing, and the mark on one the engine
 * reported. Read per decoration pass and held while nothing it reads has moved.
 */
export function refMarksPlugin(host: RefHost): Plugin {
	let held: { reads: unknown[]; set: DecorationSet } | undefined;
	return new Plugin({
		props: {
			decorations(state) {
				const { bibliography, unresolved } = host.scope();
				const doc = leafDoc(host, state);
				const reads = [state.doc, doc, bibliography?.source, unresolved, host.strings()];
				if (held && reads.every((read, i) => read === held!.reads[i])) return held.set;
				const found: Decoration[] = [];
				state.doc.descendants((node, pos) => {
					const { islandType, props } = node.attrs as Partial<IslandNodeAttrs>;
					if (node.type.name !== 'island_inline' || islandType !== 'ref') return true;
					const keys = keysOf(props);
					const lost = keys.find((key) => unresolved?.has(key));
					const title =
						lost === undefined
							? keys
									.map((key) => described(host, doc, key))
									.filter(Boolean)
									.join('; ')
							: host.strings().refUnresolved(lost);
					if (title)
						found.push(
							Decoration.node(pos, pos + node.nodeSize, {
								title,
								...(lost !== undefined && { class: 'qm-ref-unresolved' })
							})
						);
					return true;
				});
				held = { reads, set: DecorationSet.create(state.doc, found) };
				return held.set;
			}
		}
	});
}
