// What a reference points at, and the `@` menu that picks it: the entries of the document's
// bibliography, what the leaf itself holds that has a name (its figures, tables, listings,
// display equations and headings), and what the rest of the document does, its cards among it.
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
import { joinStep, pairStep } from './undo.js';

/** The document's bibliography. */
export interface Bibliography {
	/** The BibTeX it holds, empty where it holds none. */
	source: string;
	/** Open it on a new work, `added` told its key where one is added. */
	open(added: (key: string) => void): void;
	/** Open it on the work `key` names. */
	edit(key: string): void;
}

/** What a leaf's references can name past its own content, and what the engine says of them. */
export interface RefScope {
	/** Absent where the quill declares no bibliography. */
	bibliography?: Bibliography;
	/** The keys the engine reported as naming nothing (`ref::unresolved`). */
	unresolved?: ReadonlySet<string>;
	/** Absent where the leaf stands alone. */
	around?: Around;
}

/** The document past the leaf. */
export interface Around {
	/** What of it a reference can name, in its order. */
	targets(): readonly OutsideTarget[];
	/** What its labels stand for, as one string: the references are drawn again as it changes. */
	words: string;
	/** Every label the document holds, the leaf's own among them. */
	labels(): ReadonlySet<string>;
}

/** A thing a leaf holds that a reference can name. */
export type RefKind = 'figure' | 'table' | 'listing' | 'equation' | 'section';

export interface RefStrings {
	/** The `@` menu's accessible name. */
	refLabel: string;
	/** What kind of thing a reference to one of the document's own names, drawn before its name. A
	 *  card is called by its own kind. */
	refKind: (kind: RefKind) => string;
	/** The same kind at the end of its row in the `@` menu, by the word the `/` menu makes it
	 *  under. */
	refRowKind: (kind: RefKind) => string;
	/** A bibliography entry's name, by its authors' family names and its year, either of which it
	 *  may not give. */
	refCitation: (authors: readonly string[], year: string | undefined) => string;
	/** The row that opens the bibliography on a new work. */
	refNew: string;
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
	refNew: 'New reference',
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
	/** Beside the name, muted: a work's title, or the card that holds what the row names. */
	detail?: string;
	/** At the row's end; absent on a work, whose title says it is one. */
	kind?: string;
	/** The TeX of a row that is an equation, which draws in place of its name. */
	tex?: string;
	/** It stays in sight under the rows that scroll. */
	foot?: boolean;
	target: { key: string } | { at: Target | OutsideTarget } | { open: Bibliography['open'] };
}

// ── What a leaf holds ───────────────────────────────────────────────────────

interface Named {
	kind: RefKind;
	/** Its caption, heading or TeX, or the card's title. */
	text: string;
	label?: string;
	/** It prints no number, so a reference already written names it and no menu offers it. */
	unnumbered?: boolean;
}

export interface Target extends Named {
	pos: number;
}

/** A thing the document holds past the leaf. */
export interface OutsideTarget extends Named {
	/** Its own among them, and the same each time it is listed. */
	id: string;
	/** The kind of card it is, by its key and by its name; absent on what a card holds. */
	card?: { kind: string; name: string };
	/** The leaf's own card holds it, ahead of the leaf or past it. */
	own?: 'before' | 'after';
	/** What the card holding it is called. */
	within?: string;
	/** Give it a label, and whether it took; absent where nothing can be written to it. */
	setLabel?(label: string): boolean;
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
export function targetsIn(doc: PMNode): Target[] {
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

const namesOf = new WeakMap<PMNode, string>();

/** What the labels of `doc` stand for, as one string: every word of the leaf's own that a reference
 *  draws, so an edit that leaves it alone redraws none. */
export function labelledWords(doc: PMNode): string {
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

/** What a label for `target` opens with. A card's is its kind's key, but for a kind named as a thing
 *  of a leaf's is. */
function prefixOf(target: Target | OutsideTarget): string {
	const { kind } = target;
	const card = isOutside(target) ? target.card : undefined;
	if (!card) return PREFIX[kind];
	return Object.hasOwn(PREFIX, card.kind)
		? PREFIX[card.kind as RefKind]
		: (folded(card.kind).match(/[a-z0-9]+/g) ?? [PREFIX[kind]]).join('-');
}

/** A label for `target` that is none of `held`: its kind, then its first words in ASCII, or a
 *  number where it has none and for an equation. */
function labelFor(held: ReadonlySet<string>, target: Target | OutsideTarget): string {
	const prefix = prefixOf(target);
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

/** Give `target` of `view` a label for a reference written elsewhere, and whether it took. No step
 *  of the view's own history, where undone alone it would leave that reference naming nothing. */
export function labelTarget(view: EditorView, target: Target, label: string): boolean {
	const tr = view.state.tr;
	setLabel(tr, target, label);
	view.dispatch(tr.setMeta('addToHistory', false));
	const node = view.state.doc.nodeAt(target.pos);
	return !!node && labelOf(node) === label;
}

// ── What a host can name ────────────────────────────────────────────────────

const leafDoc = (host: RefHost, state: EditorState): PMNode => host.leaf?.().state.doc ?? state.doc;

const entriesOf = (host: RefHost): BibEntry[] => {
	const source = host.scope().bibliography?.source;
	return source ? bibEntries(source) : [];
};

const isOutside = (target: Target | OutsideTarget): target is OutsideTarget => !('pos' in target);

/** What the document holds past the leaf, what the leaf's own card holds first. */
function outside(host: RefHost): OutsideTarget[] {
	const all = host.scope().around?.targets() ?? [];
	const near = (target: OutsideTarget) => !!target.own && !target.card;
	return [...all.filter(near), ...all.filter((target) => !near(target))];
}

/** The labels the document holds past the leaf. */
export const labelsPast = (host: RefHost | undefined): ReadonlySet<string> =>
	new Set((host ? outside(host) : []).flatMap(({ label }) => label ?? []));

/** What each label means in a leaf: its first holder in the leaf's own card, else its first in the
 *  document, as the engine reads it. */
function meanings(
	here: readonly Target[],
	past: readonly OutsideTarget[]
): Map<string, Target | OutsideTarget> {
	const out = new Map<string, Target | OutsideTarget>();
	const before = past.filter((target) => target.own === 'before');
	const after = past.filter((target) => target.own !== 'before');
	for (const target of [...before, ...here, ...after])
		if (target.label !== undefined && !out.has(target.label)) out.set(target.label, target);
	return out;
}

/** What a menu offers of the document's own: each thing a reference written here can name. One whose
 *  label means another thing here is none. */
function targetsFor(host: RefHost, state: EditorState): (Target | OutsideTarget)[] {
	const here = targetsIn(leafDoc(host, state));
	const past = outside(host);
	const means = meanings(here, past);
	return [...here, ...past].filter(
		(target) =>
			!target.unnumbered &&
			(target.label === undefined
				? !isOutside(target) || target.setLabel
				: means.get(target.label) === target)
	);
}

/** Whether `key` is exactly an entry of the bibliography or a label the document holds. */
export function namesSomething(host: RefHost, state: EditorState, key: string): boolean {
	return (
		entriesOf(host).some((e) => e.key === key) ||
		labels(leafDoc(host, state)).has(key) ||
		outside(host).some((target) => target.label === key)
	);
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

function offers(host: RefHost, state: EditorState, { query }: TriggerRun): RefRow[] {
	const strings = host.strings();
	const out: RefRow[] = [];
	for (const entry of entriesOf(host)) {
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
	for (const at of targetsFor(host, state)) {
		const elsewhere = isOutside(at) ? at : undefined;
		const kind = elsewhere?.card?.name ?? strings.refRowKind(at.kind);
		if (!matches(query, [at.text, kind, kindOf(at, strings), at.label, prefixOf(at)])) continue;
		const tex = at.kind === 'equation' && inLine(at.text) ? at.text : undefined;
		const detail = elsewhere && !elsewhere.own ? elsewhere.within : undefined;
		out.push({
			id: isOutside(at) ? at.id : String(at.pos),
			name: at.text || kind,
			...(detail && { detail }),
			kind,
			...(tex && { tex }),
			target: { at }
		});
	}
	// A name the query opens stands ahead of one it is only somewhere in, the order kept in each.
	const q = folded(query);
	const opens = (row: RefRow): boolean => folded(row.name).startsWith(q);
	const rows = [...out.filter(opens), ...out.filter((row) => !opens(row))].slice(0, ROWS);
	const bibliography = host.scope().bibliography;
	if (bibliography && matches(query, [strings.refNew]))
		rows.push({ id: 'new', name: strings.refNew, foot: true, target: { open: bibliography.open } });
	return rows;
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

/** Where the run stood that a new work was asked for from, for the reference it will take: the
 *  writer may edit the text or move the caret before the work is added. */
const placeKey = new PluginKey<number | null>('quill-ref-place');
const placePlugin = (): Plugin =>
	new Plugin<number | null>({
		key: placeKey,
		state: {
			init: () => null,
			apply: (tr, at) => tr.getMeta(placeKey) ?? (at === null ? null : tr.mapping.map(at))
		}
	});

/** Every label a new one stands beside. */
const heldLabels = (host: RefHost, doc: PMNode): ReadonlySet<string> =>
	new Set([...labels(doc), ...(host.scope().around?.labels() ?? [])]);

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
				then();
			};
			if ('open' in target) {
				const tr = view.state.tr.delete(run.from, to);
				land(tr.setMeta(placeKey, run.from));
				target.open((key) => {
					const at = placeKey.getState(view.state);
					if (view.isDestroyed || at == null || !view.state.doc.resolve(at).parent.inlineContent)
						return;
					// The work and its citation are one step, since the page shows only the second.
					const tr = placeRef(view.state.tr, at, at, { items: [{ key }] }).scrollIntoView();
					pairStep(() => view.dispatch(tr));
					view.focus();
				});
				return;
			}
			if ('key' in target) {
				land(placeRef(view.state.tr, run.from, to, { items: [{ key: target.key }] }));
				return;
			}
			const { at } = target;
			const leaf = host.leaf?.() ?? view;
			const key = at.label ?? labelFor(heldLabels(host, leaf.state.doc), at);
			const props = { items: [{ key }] };
			if (isOutside(at)) {
				// The label and the reference are one step of a history that spans the leaves.
				const joined = at.label === undefined;
				if (joined) {
					if (!at.setLabel?.(key)) return;
				}
				const tr = placeRef(view.state.tr, run.from, to, props);
				land(tr, () => (joined ? pairStep(() => view.dispatch(tr)) : view.dispatch(tr)));
				return;
			}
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
export function refMenuPlugins(
	host: RefHost,
	onState: (state: RefMenuState | undefined, view: EditorView) => void
): Plugin[] {
	const plugin = triggerPlugin(trigger(host), onState);
	plugin.spec.host = host;
	return [plugin, placePlugin()];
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
	if (!('open' in row.target)) view.focus();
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

/** How many words of its caption or heading a reference to the document's own draws. The kind before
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

/** What a key names in a leaf. */
type Found = Target | OutsideTarget | BibEntry;

/** What each key names in the leaf of `doc`: something the document holds, or an entry of the
 *  bibliography. `undefined` where neither holds it, or the engine reported it. */
function naming(host: RefHost, doc: PMNode): (key: string) => Found | undefined {
	const { unresolved } = host.scope();
	const means = meanings(targetsIn(doc), outside(host));
	const entries = entriesOf(host);
	return (key) =>
		unresolved?.has(key)
			? undefined
			: (means.get(key) ?? entries.find((entry) => entry.key === key));
}

const isEntry = (found: Found): found is BibEntry => 'key' in found;

/** What kind of thing `target` is, as a reference to it says. */
const kindOf = (target: Target | OutsideTarget, strings: RefStrings): string =>
	(isOutside(target) && target.card?.name) || strings.refKind(target.kind);

/** The whole of what `found` is called, for a title. */
function described(found: Found, strings: RefStrings): string {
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
	/** Open the bibliography on the work `key` names. */
	edit?(key: string): void;
}

/** What a reference draws, in the form its markdown has: a citation in brackets, one in the sentence
 *  and a reference to the document's own without. A key that names nothing stands as it is written, and
 *  a reference of none that does draws nothing of its own. */
function drawing(
	{ items, form }: RefProps,
	found: readonly (Found | undefined)[],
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
	const target = (it: Target | OutsideTarget) => {
		const kind = kindOf(it, strings);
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
	const edit = (key: string): void => host.scope().bibliography?.edit(key);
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
				const { bibliography, unresolved, around } = host.scope();
				const doc = leafDoc(host, state);
				const strings = host.strings();
				const reads = [
					state.doc,
					labelledWords(doc),
					bibliography?.source,
					unresolved,
					around?.words,
					strings
				];
				if (held && reads.every((read, i) => read === held!.reads[i])) return held.set;
				const marks: Decoration[] = [];
				const names = naming(host, doc);
				state.doc.descendants((node, pos) => {
					const { islandType, props } = node.attrs as Partial<IslandNodeAttrs>;
					if (node.type.name !== 'island_inline' || islandType !== 'ref') return true;
					const ref = props as RefProps;
					const found = ref.items.map(({ key }) => names(key));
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
							{ ...drawing(ref, found, strings), edit }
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
