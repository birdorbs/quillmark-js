// Islands: the `U+FFFC` slot + `ContentIsland` entry ↔ a PM leaf node. Every slot sits in a `para`
// block; the island's type says which node it is, a `table` a block alone in its block and every
// other type inline. The node carries `id`, `islandType`, `props` and `slots` verbatim, and a block
// island the id of the block it fills.
//
// `ContentIsland.props` is the typed union at the boundary (INVARIANTS §"The boundary"), so a
// discriminant check narrows it; `props` still crosses the DOM as opaque JSON, which
// `table.ts` §`tableOfNode` guards.
import {
	Fragment,
	Slice,
	type DOMOutputSpec,
	type Node as PMNode,
	type NodeSpec
} from 'prosemirror-model';
import { Plugin, type EditorState, type Transaction } from 'prosemirror-state';
import type { Content, ContentIsland, TableProps } from '@quillmark/wasm';
import { core } from '../lifecycle.js';
import { stores } from './storable.js';
import { storableUrl } from './urls.js';

/** The `U+2028` line separator that is a break inside a block's text. */
export const HARD_BREAK = '\u2028';

/** The `U+FFFC` object-replacement char that occupies one island slot in `text`. */
export const ISLAND_SLOT = '￼';

// The three island node attributes carry the content entry verbatim: `id` is the stable identity
// (rebases like an anchor), `islandType` the discriminator, `props` the payload preserved
// byte-for-byte. `islandType` and `props` declare no default: a node standing for an island holds
// one.
const islandAttrs = {
	id: { default: '' },
	islandType: {},
	props: {},
	slots: { default: null }
};

// All three attributes cross the DOM, since a copy and a paste inside one body run the document
// through `toDOM`/`parseDOM` and an island's tags alone say only
// `[table]`. `props` crosses as JSON. The names are `data-qm-*`, and the id is required: an island
// is a leaf, so a rule reading someone else's tag would swallow that element's whole subtree.

/** The DOM an island node writes and reads back, for either spec. */
function islandDOM(node: PMNode): Record<string, string> {
	return {
		'data-qm-island': node.attrs.islandType as string,
		'data-qm-island-id': node.attrs.id as string,
		'data-qm-island-props': JSON.stringify(node.attrs.props ?? null),
		'data-qm-island-slots': JSON.stringify(node.attrs.slots ?? null)
	};
}

/**
 * The island types the content model names, each with whether its markup is a block (deciding the
 * node its slot decodes to) and whether a leaf edits it. A `Record` over the boundary's union, so a
 * member added upstream is a missing key here. Every known type is edited: a footnote, an equation
 * and a reference are atoms like an image, edited from their own view (`inline-atoms.ts`). `line`
 * is whether a one-line field, a table cell and a note hold one.
 */
type KnownIsland = Exclude<ContentIsland['type'], `x-${string}`>;
const ISLANDS: Record<KnownIsland, { block: boolean; edited: boolean; line: boolean }> = {
	table: { block: true, edited: true, line: false },
	image: { block: false, edited: true, line: false },
	footnote: { block: false, edited: true, line: false },
	math: { block: false, edited: true, line: true },
	ref: { block: false, edited: true, line: true }
};

/** A reference's payload: what it names, and the form it prints in. */
export type RefProps = Extract<ContentIsland, { type: 'ref' }>['props'];

/** Whether an island of `type` is block markup: a `table` stands alone in its block. */
export function isBlockIsland(type: ContentIsland['type']): boolean {
	return Object.hasOwn(ISLANDS, type) && ISLANDS[type as KnownIsland].block;
}

/** Whether a leaf edits an island of `type`; one holding any other is held (`fitsLeaf`). */
export function isEditedIsland(type: ContentIsland['type']): boolean {
	return Object.hasOwn(ISLANDS, type) && ISLANDS[type as KnownIsland].edited;
}

/** Whether an island of `type` sits in a field of lines and in a table cell. */
export function isLineIsland(type: ContentIsland['type']): boolean {
	return Object.hasOwn(ISLANDS, type) && ISLANDS[type as KnownIsland].line;
}

/** An equation's props set in its line: one a line holds is no display equation, and only a display
 *  equation has a label or a number. */
export function inLine(props: unknown): unknown {
	const { display: _d, label: _l, numbered: _n, ...rest } = props as Record<string, unknown>;
	return rest;
}

/**
 * An island node's attributes off that DOM, or `false` where the id is absent, the type is one no
 * leaf edits (an unknown name) or of the other spec's shape, an equation carries no TeX or a
 * footnote no note, or the store holds no such island, so the element's text arrives as text. An
 * id the store takes on no island arrives empty, which the paste's island pass mints over.
 */
function islandAttrsFromDOM(el: HTMLElement, block: boolean): IslandNodeAttrs | false {
	const id = el.getAttribute('data-qm-island-id');
	// Asserted off an untrusted attribute and checked against the set on the next line.
	const type = el.getAttribute('data-qm-island') as ContentIsland['type'] | null;
	if (id == null || type == null || !isEditedIsland(type) || isBlockIsland(type) !== block)
		return false;
	const json = (name: string): unknown => {
		const raw = el.getAttribute(name);
		try {
			return raw == null ? null : JSON.parse(raw);
		} catch {
			return null;
		}
	};
	const raw = json('data-qm-island-slots');
	const slots = typeof raw === 'object' && raw !== null ? (raw as Record<string, Content>) : null;
	const props = storableProps(type, json('data-qm-island-props'));
	const tex = (props as { tex?: unknown } | null)?.tex;
	if (type === 'math' && typeof tex !== 'string') return false;
	if (type === 'footnote' && !isContent(slots?.note)) return false;
	const holds = (as: string) =>
		stores({
			text: ISLAND_SLOT,
			blocks: [{ id: 'b0', kind: 'para' }],
			islands: [islandEntryFromNode({ id: as, islandType: type, props, slots })]
		});
	if (holds(id)) return { id, islandType: type, props, slots };
	return holds('isl-0') && { id: '', islandType: type, props, slots };
}

/** Whether `value` has the shape of a `Content`: its text and its block records. */
function isContent(value: unknown): value is Content {
	if (typeof value !== 'object' || value === null) return false;
	const { text, blocks } = value as Record<string, unknown>;
	return typeof text === 'string' && Array.isArray(blocks);
}

/**
 * An island's Markdown where it has one that reads as text: an equation its TeX between the dollars
 * that write it, a reference as the engine spells it, any other `undefined`.
 */
export function islandSource(island: Pick<ContentIsland, 'type' | 'props'>): string | undefined {
	if (island.type === 'ref')
		return (
			core().exportMarkdown({
				text: ISLAND_SLOT,
				blocks: [{ id: 'b0', kind: 'para' }],
				islands: [{ ...island, id: 'isl-0' } as ContentIsland]
			}) as string
		).trim();
	if (island.type !== 'math') return undefined;
	const props = island.props as { tex?: unknown; display?: unknown } | null;
	if (typeof props?.tex !== 'string') return undefined;
	const fence = props.display ? '$$' : '$';
	return `${fence}${props.tex}${fence}`;
}

/** The props of the one reference `markdown` spells, or `undefined` where it spells anything else. */
export function refFromSource(markdown: string): RefProps | undefined {
	return onlyIsland(markdown, 'ref') as RefProps | undefined;
}

function onlyIsland(markdown: string, type: KnownIsland): unknown {
	try {
		const { text, islands } = core().importMarkdown(markdown).content;
		const [island] = islands ?? [];
		return text === ISLAND_SLOT && island?.type === type ? island.props : undefined;
	} catch {
		return undefined;
	}
}

/**
 * `typed` as TeX that markdown can hold between its dollars, which every equation is saved in. The
 * fence a paste brings with it comes off. A dollar outside braces and a percent sign are escaped,
 * since one ends the equation there and the other comments out the rest of it; a brace left open
 * is closed, one that closes nothing is escaped, and a backslash with nothing after it goes.
 */
export function storableTex(typed: string): string {
	const fenced = /^\\\((.*)\\\)$|^\\\[(.*)\\\]$/.exec(typed.trim());
	const inner = fenced?.[1] ?? fenced?.[2];
	const tex = inner !== undefined && !/\\[()[\]]/.test(inner) ? inner : typed.trim();
	const tokens = tex.match(/\\.|[^]/g) ?? [];
	const dollars: number[] = [];
	let depth = 0;
	const out = tokens.map((token, i) => {
		if (token === '{') depth++;
		else if (token === '}' && !depth) return '\\}';
		else if (token === '}') depth--;
		else if (token === '%') return '\\%';
		else if (token === '\\') return '';
		else if (token === '$' && !depth) dollars.push(i);
		return token;
	});
	const last = tokens.length - 1;
	const fence = [[0, last].join(), [0, 1, last - 1, last].join()].includes(dollars.join());
	for (const i of dollars) out[i] = fence ? '' : '\\$';
	return (out.join('') + '}'.repeat(depth)).trim();
}

/** The props of the one equation `markdown` spells, or `undefined` where it spells anything else. */
export function mathFromSource(markdown: string): unknown {
	return onlyIsland(markdown, 'math');
}

/** `text` with each slot as its island's {@link islandSource}, and nothing where it has none. */
export function sourceText({ text, islands }: Pick<Content, 'text' | 'islands'>): string {
	let i = 0;
	return text.replaceAll(ISLAND_SLOT, () => {
		const island = islands?.[i++];
		return (island && islandSource(island)) ?? '';
	});
}

/** The text a copy carries for an inline island ({@link islandSource}). */
export function islandText(node: PMNode): string | undefined {
	if (node.type.name !== 'island_inline') return undefined;
	const { islandType, props } = node.attrs as IslandNodeAttrs;
	return islandSource({ type: islandType, props } as ContentIsland);
}

/** What a copy as text writes for an inline leaf: an equation its TeX, a hard break its line end. */
export function inlineText(node: PMNode): string {
	return islandText(node) ?? (node.type.name === 'hard_break' ? '\n' : '');
}

/** A slice as text, its blocks a blank line apart. */
export function sliceText(slice: Slice): string {
	return slice.content.textBetween(0, slice.content.size, '\n\n', inlineText);
}

/**
 * `props` with the one key the authored lane refuses made storable: an `image`'s `src` carrying a
 * line ending, which a write refuses.
 */
function storableProps(type: ContentIsland['type'], props: unknown): unknown {
	if (type !== 'image' || typeof props !== 'object' || props === null) return props;
	const src = (props as { src?: unknown }).src;
	return typeof src === 'string' ? { ...props, src: storableUrl(src) } : props;
}

/** Block island node (a table): a `U+FFFC` slot alone in its `para` block. Atom. */
export const islandBlockSpec: NodeSpec = {
	group: 'block',
	atom: true,
	selectable: true,
	attrs: { ...islandAttrs, block: { default: null } },
	parseDOM: [{ tag: 'div[data-qm-island]', getAttrs: (el) => islandAttrsFromDOM(el, true) }],
	toDOM: (node) => ['div', islandDOM(node), `[${node.attrs.islandType || 'island'}]`]
};

/** Inline island node (an image, a footnote, an equation, a reference): a `U+FFFC` slot inside a `para` block. */
export const islandInlineSpec: NodeSpec = {
	group: 'inline',
	inline: true,
	atom: true,
	selectable: true,
	attrs: islandAttrs,
	parseDOM: ['span', 'sup'].map((name) => ({
		tag: `${name}[data-qm-island]`,
		getAttrs: (el: HTMLElement) => islandAttrsFromDOM(el, false)
	})),
	toDOM: inlineIslandDOM,
	leafText: (node) => islandText(node) ?? ''
};

/**
 * An inline island's DOM: a footnote its reference mark (number drawn by `prose.css`, note as
 * title), an equation its TeX between dollars, a reference as it is written, an image its tag.
 */
function inlineIslandDOM(node: PMNode): DOMOutputSpec {
	const attrs = node.attrs as IslandNodeAttrs;
	const dom = islandDOM(node);
	if (attrs.islandType === 'footnote') {
		const note = attrs.slots?.note?.text;
		return ['sup', typeof note === 'string' ? { ...dom, title: note } : dom];
	}
	const tex = islandText(node);
	if (tex !== undefined) return ['span', dom, tex];
	return ['span', dom, `[${attrs.islandType || 'island'}]`];
}

/**
 * A PM island node's attributes: the content entry, with `islandType` because `type` on a PM node
 * is the node type; its set comes off the entry (INVARIANTS §"The boundary").
 */
export interface IslandNodeAttrs {
	id: string;
	islandType: ContentIsland['type'];
	props: unknown;
	slots: Record<string, Content> | null;
	/** A block island's: the id of the block its slot fills. */
	block?: string | null;
}

/**
 * Build a content island entry from a PM island node's attrs. The cast pairs a closed `type` with a
 * `props` that crossed the DOM as opaque JSON. The store is lenient about a table's shape, so a
 * payload the arm does not hold is stored, and `undefined` at its reader draws the placeholder
 * (`table.ts` §`tableOfNode`).
 */
export function islandEntryFromNode(attrs: IslandNodeAttrs): ContentIsland {
	return {
		id: attrs.id,
		type: attrs.islandType,
		props: attrs.props,
		...(attrs.slots && Object.keys(attrs.slots).length ? { slots: attrs.slots } : {})
	} as ContentIsland;
}

/**
 * The `TableProps` shape over a value that reached the node off the DOM: the column ids and the
 * rows mapping each to a slot id, which every reader indexes (`table.ts`).
 */
export function isTableProps(props: unknown): props is TableProps {
	if (typeof props !== 'object' || props === null) return false;
	const { columns, rows } = props as Record<string, unknown>;
	const ids = (v: unknown): v is string[] =>
		Array.isArray(v) && v.every((c) => typeof c === 'string');
	return (
		ids(columns) &&
		Array.isArray(rows) &&
		rows.every(
			(row) =>
				typeof row === 'object' &&
				row !== null &&
				typeof (row as { id?: unknown }).id === 'string' &&
				typeof (row as { cells?: unknown }).cells === 'object' &&
				(row as { cells?: unknown }).cells !== null
		)
	);
}

/**
 * A minter over one document: the positional `isl-{n}` sequence continued past the highest id the
 * field holds, so a caller placing several islands keeps one minter. A minted id is part of the
 * document's canonical bytes: a counter over the projection in hand, never a UUID
 * or clock reading, and never a re-numbering of existing ids.
 *
 * Reads the PM doc rather than stored content because that is what the caller holds and the commit
 * will project; a stale content could collide with an id the same transaction places.
 */
function islandMinter(doc: PMNode): () => string {
	return islandState(doc).mint;
}

/**
 * The ids a document holds and the minter continuing past them, off one sweep for the paste pass.
 */
function islandState(doc: PMNode): { held: Set<string>; mint: () => string } {
	const held = new Set<string>();
	let next = 0;
	doc.descendants((node) => {
		if (!isIsland(node)) return true;
		const id = node.attrs.id as string;
		held.add(id);
		const m = /^isl-(\d+)$/.exec(id);
		if (m) next = Math.max(next, Number(m[1]) + 1);
		return false;
	});
	return { held, mint: () => `isl-${next++}` };
}

/** The next island id for a field: one draw from {@link islandMinter}. */
export function mintIslandId(doc: PMNode): string {
	return islandMinter(doc)();
}

/** An inline island of `props` in place of `[from, to)`, under the marks standing there. */
export function placeInline(
	tr: Transaction,
	from: number,
	to: number,
	islandType: KnownIsland,
	props: unknown
): Transaction {
	const marks = tr.doc.resolve(from).marksAcross(tr.doc.resolve(to)) ?? [];
	const island = tr.doc.type.schema.nodes.island_inline!.create(
		{ id: mintIslandId(tr.doc), islandType, props },
		null,
		marks
	);
	return tr.replaceWith(from, to, island);
}

/** Either island node: the test the sweep and the paste pass share. */
function isIsland(node: PMNode): boolean {
	return node.type.name === 'island_block' || node.type.name === 'island_inline';
}

/**
 * `fragment` with every island whose id is empty or already `taken` minted afresh, or `null` where
 * none was, so an untouched paste stays the slice it arrived as. Every surviving id joins the set,
 * so a slice carrying one id twice comes apart in the same pass.
 */
function remintIslands(
	fragment: Fragment,
	taken: Set<string>,
	mint: () => string
): Fragment | null {
	const out: PMNode[] = [];
	let changed = false;
	fragment.forEach((node) => {
		if (!isIsland(node)) {
			const inner = node.isLeaf ? null : remintIslands(node.content, taken, mint);
			changed ||= inner !== null;
			out.push(inner ? node.copy(inner) : node);
			return;
		}
		let id = node.attrs.id as string;
		if (!id || taken.has(id)) {
			do id = mint();
			while (taken.has(id));
			changed = true;
		}
		taken.add(id);
		out.push(
			id === node.attrs.id ? node : node.type.create({ ...node.attrs, id }, null, node.marks)
		);
	});
	return changed ? Fragment.fromArray(out) : null;
}

/** `fragment` as it lands in `doc`, no island in it holding an id `doc` has. */
export function landIslands(doc: PMNode, fragment: Fragment): Fragment {
	const { held, mint } = islandState(doc);
	return remintIslands(fragment, held, mint) ?? fragment;
}

/** `fragment` as it lands in `doc` from outside it: an island whose id the document holds, or
 *  that carries none, takes a fresh one. */
export function arriving(doc: PMNode, fragment: Fragment): Fragment {
	const { held, mint } = islandState(doc);
	return remintIslands(fragment, held, mint) ?? fragment;
}

/** Each island of `doc` holding an anchor in a slot, with the ids of those anchors. */
function anchoredIslands(doc: PMNode): { node: PMNode; pos: number; anchors: string[] }[] {
	const out: { node: PMNode; pos: number; anchors: string[] }[] = [];
	doc.descendants((node, pos) => {
		if (!isIsland(node)) return true;
		const slots = Object.values((node.attrs as IslandNodeAttrs).slots ?? {});
		const anchors = slots.flatMap((slot) => (slot.anchors ?? []).map((a) => a.id));
		if (anchors.length) out.push({ node, pos, anchors });
		return false;
	});
	return out;
}

/** The step dropping each slot anchor a second island holds, kept by the one that held it in
 *  `before`; `null` where none is held twice. */
function freeCopies(before: PMNode, state: EditorState): Transaction | null {
	const now = anchoredIslands(state.doc);
	const ids = now.flatMap((i) => i.anchors);
	if (new Set(ids).size === ids.length) return null;
	const stood = new Set(anchoredIslands(before).map((i) => i.node.attrs.id as string));
	const held = new Set<string>();
	const tr = state.tr;
	const settled = (i: (typeof now)[number]): boolean => stood.has(i.node.attrs.id as string);
	for (const { node, pos, anchors: ids } of [
		...now.filter(settled),
		...now.filter((i) => !settled(i))
	]) {
		if (!ids.some((id) => held.has(id))) {
			ids.forEach((id) => held.add(id));
			continue;
		}
		const slots = Object.entries((node.attrs as IslandNodeAttrs).slots ?? {}).map(
			([key, { anchors = [], ...slot }]): [string, Content] => {
				const free = anchors.filter((a) => !held.has(a.id));
				for (const a of free) held.add(a.id);
				return [key, free.length ? { ...slot, anchors: free } : slot];
			}
		);
		tr.setNodeMarkup(pos, null, { ...node.attrs, slots: Object.fromEntries(slots) });
	}
	return tr;
}

/**
 * The paste's island pass: an id the field already holds is re-minted on the way in, and an island
 * arriving with none (a table read off foreign markup, `table-paste.ts`) takes its first.
 *
 * Ids are unique across the field, so two islands wearing one is a projection the store has no
 * shape for. That arrives by a copy or a paste from a second field; a cut pasted back collides with
 * nothing and keeps its identity.
 *
 * The test is the document as it stands, so a drag moving a selection over an island sees the
 * original still there and mints a fresh id for the arrival, which costs nothing next to a
 * duplicate.
 *
 * An anchor in a slot is one comment on one text, so a copy lands without the ones the document
 * still holds. That is read once the paste has landed, a drag having taken its original away by then.
 *
 * A plugin prop rather than a view option: which nodes carry an identity is the codec's to know.
 */
export function islandPastePlugin(): Plugin {
	return new Plugin({
		appendTransaction: (trs, before, state) =>
			trs.some((tr) => tr.docChanged) ? freeCopies(before.doc, state) : null,
		props: {
			transformPasted: (slice, view) => {
				const { held, mint } = islandState(view.state.doc);
				const content = remintIslands(slice.content, held, mint);
				return content ? new Slice(content, slice.openStart, slice.openEnd) : slice;
			}
		}
	});
}
