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
import { blockOf, captionOf } from './figure-shape.js';
import {
	ISLAND_SLOT,
	islandText,
	placeInline,
	type IslandNodeAttrs,
	type RefProps
} from './islands.js';
import { labelOf, labels } from './labels.js';
import {
	ending,
	highlight,
	triggerPlugin,
	type MenuState,
	type Trigger,
	type TriggerRun
} from './trigger.js';
import { joinStep } from './undo.js';

/** The document's bibliography, as the document card declares it. */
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
	/** What kind of thing a reference to one of the leaf's own names, drawn before its name. */
	refKind: (kind: RefKind) => string;
	/** The same kind at the end of its row in the `@` menu, by the word the `/` menu makes it
	 *  under. */
	refRowKind: (kind: RefKind) => string;
	/** A bibliography entry's name, by its authors' family names and its year, either of which it
	 *  may not give. */
	refCitation: (authors: readonly string[], year: string | undefined) => string;
	/** The one row over an empty bibliography, by the field's title; a pick goes to the field. */
	refNoEntries: (field: string) => string;
	/** What a reference to something of the document's own draws: its target's kind, and its caption,
	 *  heading or TeX. */
	refNamed: (kind: string, name: string) => string;
	/** What a citation in the sentence draws: its authors, and its year and page. */
	refSentence: (who: string, within: string) => string;
	/** The title of a reference whose key names nothing. */
	refUnresolved: (key: string) => string;
}

const KINDS: Record<RefKind, string> = {
	figure: 'Figure',
	table: 'Table',
	listing: 'Listing',
	equation: 'Equation',
	section: 'Section'
};

const ROW_KINDS: Partial<Record<RefKind, string>> = { listing: 'Code', section: 'Heading' };

export const DEFAULT_REF_STRINGS: RefStrings = {
	refLabel: 'Refer to',
	refKind: (kind) => KINDS[kind],
	refRowKind: (kind) => ROW_KINDS[kind] ?? KINDS[kind],
	refCitation: ([first = '', second, ...more], year) => {
		const who = more.length ? `${first} et al.` : second ? `${first} and ${second}` : first;
		return [who, year].filter(Boolean).join(', ');
	},
	refNoEntries: (field) => `Paste BibTeX into ${field}`,
	refNamed: (kind, name) => `${kind}: ${name}`,
	refSentence: (who, within) => `${who} (${within})`,
	refUnresolved: (key) => `Nothing in this document is named ${key}`
};

/** The leaf a reference is written in. */
export interface RefHost {
	scope: () => RefScope;
	strings: () => RefStrings;
	/** The views of the leaf's table cells, whose references can name what the leaf holds. */
	cells?: () => Iterable<EditorView>;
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
	/** At the row's end; absent on a work, whose title says it is one. */
	kind?: string;
	/** The TeX of a row that is an equation, which draws in place of its name. */
	tex?: string;
	target: { key: string } | { at: Target } | { focus: () => void };
}

// ── What a leaf holds ───────────────────────────────────────────────────────

interface Target {
	pos: number;
	kind: RefKind;
	/** Its caption, heading or TeX. */
	text: string;
	label?: string;
	/** It prints no number, so a reference already written names it and no menu offers it. */
	unnumbered?: boolean;
}

const PREFIX: Record<RefKind, string> = {
	figure: 'fig',
	table: 'tbl',
	listing: 'lst',
	equation: 'eq',
	section: 'sec'
};

/** The words of a caption or a heading, without the references in it, which are named by keys. */
const wordsOf = (node: PMNode): string =>
	node
		.textBetween(0, node.content.size, '', (leaf) =>
			leaf.attrs.islandType === 'ref' ? '' : (islandText(leaf) ?? '')
		)
		.replace(/\s+(?=[\s,.;:)])/g, '')
		.trim();

function figureTarget(node: PMNode, pos: number): Target | undefined {
	const line = captionOf(node);
	const text = line ? wordsOf(line) : '';
	const label = labelOf(node);
	if (!text && !label) return undefined;
	const { name } = blockOf(node).type;
	const kind = name === 'island_block' ? 'table' : name === 'code_block' ? 'listing' : 'figure';
	return { pos, kind, text, label };
}

const targetsOf = new WeakMap<PMNode, Target[]>();

/** What `doc` holds that a reference can name, in its order: a figure with a caption or a label, a
 *  display equation, and a heading. */
function targetsIn(doc: PMNode): Target[] {
	const known = targetsOf.get(doc);
	if (known) return known;
	const out: Target[] = [];
	doc.descendants((node, pos) => {
		const name = node.type.name;
		if (name === 'figure') {
			const target = figureTarget(node, pos);
			if (target) out.push(target);
		} else if (name === 'heading') {
			const text = wordsOf(node);
			const label = labelOf(node);
			if (text || label)
				out.push({ pos, kind: 'section', text, label, unnumbered: !node.attrs.numbered });
		} else if (name === 'island_inline' && node.attrs.islandType === 'math') {
			const { display, numbered, tex } = node.attrs.props as Record<string, unknown>;
			if (display && typeof tex === 'string' && tex) {
				const label = labelOf(node);
				out.push({ pos, kind: 'equation', text: tex, label, unnumbered: numbered === false });
			}
		}
		return true;
	});
	targetsOf.set(doc, out);
	return out;
}

/** What of `doc` a menu offers. */
export const refTargets = (doc: PMNode): Target[] =>
	targetsIn(doc).filter((target) => !target.unnumbered);

const namesOf = new WeakMap<PMNode, string>();

/** What the labels of `doc` stand for, as one string: every word of the leaf's own that a reference
 *  draws, so an edit that leaves it alone redraws none. */
function labelledWords(doc: PMNode): string {
	let names = namesOf.get(doc);
	if (names === undefined) {
		const labelled = targetsIn(doc).filter((target) => target.label !== undefined);
		names = JSON.stringify(labelled.map(({ label, kind, text }) => [label, kind, text]));
		namesOf.set(doc, names);
	}
	return names;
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
export function entryName(entry: BibEntry, strings: RefStrings): string {
	return entry.authors.length
		? strings.refCitation(entry.authors, entry.year)
		: (entry.title ?? entry.key);
}

function offers(host: RefHost, state: EditorState, { query, typed }: TriggerRun): RefRow[] {
	const strings = host.strings();
	const out: RefRow[] = [];
	const bibliography = host.scope().bibliography;
	const entries = entriesOf(host);
	for (const entry of entries) {
		const { key, title } = entry;
		const name = entryName(entry, strings);
		if (!matches(query, [name, ...entry.authors, title, key])) continue;
		out.push({
			id: `@${key}`,
			name,
			...(title && title !== name && { detail: title }),
			target: { key }
		});
	}
	for (const at of refTargets(leafDoc(host, state))) {
		const kind = strings.refRowKind(at.kind);
		if (!matches(query, [at.text, kind, strings.refKind(at.kind), at.label, PREFIX[at.kind]]))
			continue;
		const tex = at.kind === 'equation' && inLine(at.text) ? at.text : undefined;
		out.push({
			id: String(at.pos),
			name: at.text || kind,
			kind,
			...(tex && { tex }),
			target: { at }
		});
	}
	if (!typed && !query && bibliography && !entries.length)
		out.push({
			id: 'none',
			name: strings.refNoEntries(bibliography.title),
			target: { focus: bibliography.focus }
		});
	// A name the query opens stands ahead of one it is only somewhere in, the order kept in each.
	const q = folded(query);
	const opens = (row: RefRow): boolean => folded(row.name).startsWith(q);
	return [...out.filter(opens), ...out.filter((row) => !opens(row))].slice(0, ROWS);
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
				if (run.typed) then();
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

/** How long a name a reference draws, its title holding the whole of it. */
const NAME = 32;

function cut(name: string): string {
	const chars = [...name];
	return chars.length > NAME
		? `${chars
				.slice(0, NAME - 1)
				.join('')
				.trimEnd()}…`
		: name;
}

/** How many words of its caption or heading a reference to the leaf's own draws. The kind before
 *  them says which thing it is, and a sentence of several references otherwise runs to twice the
 *  length it prints at. An equation of one row is drawn, and one of several keeps its TeX, which
 *  tells two apart at its end as often as at its start. */
const WORDS = 3;

/** Whether an equation's drawing sits in a line of words: it has one row. */
const inLine = (tex: string): boolean => !/\\\\|\\begin\b/.test(tex);

function brief(text: string): string {
	const words = text.split(/\s+/);
	return words.length > WORDS ? `${words.slice(0, WORDS).join(' ')}…` : text;
}

/** What `key` names: something the leaf holds, or an entry of the bibliography. `undefined` where
 *  neither holds it, or the engine reported it. */
function named(host: RefHost, doc: PMNode, key: string): Target | BibEntry | undefined {
	if (host.scope().unresolved?.has(key)) return undefined;
	return (
		targetsIn(doc).find((target) => target.label === key) ??
		entriesOf(host).find((entry) => entry.key === key)
	);
}

const isEntry = (found: Target | BibEntry): found is BibEntry => 'key' in found;

/** The whole of what `found` is called, for a title. */
function described(found: Target | BibEntry, strings: RefStrings): string {
	if (!isEntry(found)) return found.text;
	const name = entryName(found, strings);
	return found.title && found.title !== name ? `${found.title}. ${name}` : name;
}

/** What an inline reference's decoration carries to the view that draws it (`inline-atoms.ts`). */
export interface RefDrawing {
	/** Its words, by the names the `@` menu lists, a slot in them for each equation of `tex`. */
	drawn?: string;
	tex?: string[];
	/** What its one key names; absent where it has several or the one names nothing. */
	names?: 'work' | 'target';
}

/** What a reference draws, in the form its markdown has: a citation in brackets, one in the sentence
 *  and a reference to the leaf's own without. A key that names nothing stands as it is written, and
 *  a reference of none that does draws nothing of its own. */
function drawing(
	{ items, form }: RefProps,
	found: readonly (Target | BibEntry | undefined)[],
	strings: RefStrings
): RefDrawing {
	const [first] = found;
	if (!found.some(Boolean)) return {};
	const names = items.length > 1 || !first ? undefined : isEntry(first) ? 'work' : 'target';
	const work = ({ authors, title, ...entry }: BibEntry, year: string | undefined) =>
		entryName({ ...entry, year, authors: authors.map(cut), title: title && cut(title) }, strings);
	if (form === 'prose' && first && isEntry(first)) {
		const who = work(first, undefined);
		const within = [first.year, items[0]!.suffix].filter(Boolean).join(', ');
		return { names, drawn: within ? strings.refSentence(who, within) : who };
	}
	const tex: string[] = [];
	const target = (it: Target) => {
		const kind = strings.refKind(it.kind);
		// A caption's full stop would end the sentence that refers to it.
		const text = it.text.replace(/\.$/, '');
		if (it.kind === 'equation' && inLine(text)) {
			tex.push(text);
			return strings.refNamed(kind, ISLAND_SLOT);
		}
		return text ? cut(strings.refNamed(kind, it.kind === 'equation' ? text : brief(text))) : kind;
	};
	const parts = items.map(({ key, suffix }, i) => {
		const it = found[i];
		const name = !it ? `@${key}` : isEntry(it) ? work(it, it.year) : target(it);
		return suffix ? `${name}, ${suffix}` : name;
	});
	const line = parts.join('; ');
	return { names, tex, drawn: found.every((it) => it && !isEntry(it)) ? line : `[${line}]` };
}

/**
 * Each reference's words and title, by what it names, and the mark on one the engine reported. Read
 * per decoration pass and held while nothing it reads has moved.
 */
export function refMarksPlugin(host: RefHost): Plugin {
	let held: { reads: unknown[]; set: DecorationSet } | undefined;
	return new Plugin({
		// A cell hears nothing of an edit past it.
		view: () => ({
			update({ state }, prev) {
				if (state.doc === prev.doc || labelledWords(state.doc) === labelledWords(prev.doc)) return;
				for (const cell of host.cells?.() ?? []) cell.setProps({});
			}
		}),
		props: {
			decorations(state) {
				const { bibliography, unresolved } = host.scope();
				const doc = leafDoc(host, state);
				const strings = host.strings();
				const reads = [state.doc, labelledWords(doc), bibliography?.source, unresolved, strings];
				if (held && reads.every((read, i) => read === held!.reads[i])) return held.set;
				const marks: Decoration[] = [];
				state.doc.descendants((node, pos) => {
					const { islandType, props } = node.attrs as Partial<IslandNodeAttrs>;
					if (node.type.name !== 'island_inline' || islandType !== 'ref') return true;
					const ref = props as RefProps;
					const found = ref.items.map(({ key }) => named(host, doc, key));
					const lost = ref.items.find(({ key }) => unresolved?.has(key));
					const title = lost
						? strings.refUnresolved(lost.key)
						: found
								.map((it) => it && described(it, strings))
								.filter(Boolean)
								.join('; ');
					marks.push(
						Decoration.node(
							pos,
							pos + node.nodeSize,
							{ ...(title && { title }), ...(lost && { class: 'qm-ref-unresolved' }) },
							{ ...drawing(ref, found, strings) }
						)
					);
					return true;
				});
				held = { reads, set: DecorationSet.create(state.doc, marks) };
				return held.set;
			}
		}
	});
}
