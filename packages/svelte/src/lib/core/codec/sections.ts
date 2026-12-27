// A body cut where a card starts, and two bodies made one: what Enter in a `# ` line and
// Backspace at the head of a card's title come to, over a document whose cards are its sections.
//
// Both answer with content and edit nothing. The cards are the editor's, so it writes the document
// and the leaves read it back, and one undo restores both cards.
import { Fragment, type Node as PMNode } from 'prosemirror-model';
import type { EditorState } from 'prosemirror-state';
import type { Content } from '@quillmark/wasm';
import { pmToContent } from './encode.js';
import { HASH } from './hash.js';
import { isLineIsland, landIslands } from './islands.js';
import type { CardKind } from './kinds.js';
import { buildLineIndex, pmToOffset } from './positions.js';
import type { AnchorPos } from './marks.js';

/** A body cut at the paragraph a card starts at. */
export interface SectionCut {
	/** The body up to the line. */
	before: Content;
	/** The line. */
	title: Content;
	/** The body past it. */
	after: Content;
	/** The body uncut and the caret in it, what an undo restores. */
	literal: Content;
	caret: number;
}

/** A body cut where a card of a kind picked or written starts. */
export type KindCut = Omit<SectionCut, 'title' | 'after'> &
	Partial<Pick<SectionCut, 'title' | 'after'>> & {
		/** Off the menu, so the title is still to be written or looked over. */
		picked?: boolean;
	};

const part = (doc: PMNode, blocks: PMNode[]): PMNode =>
	doc.type.create(null, blocks.length ? blocks : doc.type.schema.nodes.paragraph!.create());

/** The `anchors` standing whole in `[from, to]`, from `from`. */
const within = (anchors: readonly AnchorPos[], from: number, to: number): AnchorPos[] =>
	anchors
		.filter((a) => a.start >= from && a.end <= to)
		.map((a) => ({ ...a, start: a.start - from, end: a.end - from }));

/** The cut Enter makes in the `# ` line the caret is in: its words up to the caret are the title, all
 *  of them with the caret at their head, and what is past it opens the body. `anchors` are the leaf's, as
 *  content offsets. */
export function cutSection(state: EditorState, anchors: readonly AnchorPos[]): SectionCut {
	const { $from } = state.selection;
	const { doc, schema } = state;
	const line = $from.parent;
	const at = $from.index(0);
	const blocks = Array.from({ length: doc.childCount }, (_, i) => doc.child(i));
	const index = buildLineIndex(doc);
	const head = pmToOffset(index, $from.start());
	const caret = pmToOffset(index, $from.pos);
	const end = pmToOffset(index, $from.end());
	const size = pmToContent(doc).text.length;
	const { paragraph } = schema.nodes;
	const split = $from.parentOffset > HASH.length ? $from.parentOffset : line.content.size;
	const said = line.textBetween(HASH.length, split, null, '\uFFFC');
	const past = line.textBetween(split, line.content.size, null, '\uFFFC');
	const lead = past.length - past.trimStart().length;
	const rest = line.cut(split + lead).content;
	const title = paragraph!.create(
		null,
		line.cut(HASH.length, HASH.length + said.trimEnd().length).content
	);
	const under = [...(rest.size ? [paragraph!.create(null, rest)] : []), ...blocks.slice(at + 1)];
	return {
		before: pmToContent(part(doc, blocks.slice(0, at)), within(anchors, 0, Math.max(0, head - 1))),
		title: pmToContent(
			part(doc, [title]),
			within(anchors, head + HASH.length, rest.size ? caret : end)
		),
		after: pmToContent(part(doc, under), within(anchors, rest.size ? caret + lead : end + 1, size)),
		literal: pmToContent(doc, [...anchors]),
		caret
	};
}

/** `state` with a blank paragraph under the line the caret ends, where text stands there: what is
 *  typed on past the line is its own paragraph, as it is past any other Enter. */
export function withRoom(state: EditorState): EditorState {
	const { $from } = state.selection;
	const next = state.doc.maybeChild($from.index(0) + 1);
	const ends = $from.parentOffset === $from.parent.content.size;
	if (!ends || !next || (next.isTextblock && !next.content.size)) return state;
	return state.apply(state.tr.insert($from.after(), state.schema.nodes.paragraph!.create()));
}

const titles = (line: PMNode): boolean => {
	let fits = true;
	line.descendants((n) => {
		if (n.attrs.islandType && !isLineIsland(n.attrs.islandType)) fits = false;
	});
	return fits;
};

/** The cut a card of `kind` makes, what names it standing from the head of the line to the caret. The
 *  rest of the line is the card's title and what is under it the card's body. A line no printed
 *  title can hold goes into the body, and what the kind has no place for stays. A part with nothing
 *  to say is absent, and the card keeps what it is seeded with. */
export function cutKind(
	state: EditorState,
	anchors: readonly AnchorPos[],
	kind: CardKind
): Pick<KindCut, 'before' | 'title' | 'after'> {
	const { $from } = state.selection;
	const { doc } = state;
	const at = $from.index(0);
	const blocks = Array.from({ length: doc.childCount }, (_, i) => doc.child(i));
	const index = buildLineIndex(doc);
	const line = pmToOffset(index, $from.start());
	const head = pmToOffset(index, $from.pos);
	const end = pmToOffset(index, $from.end());
	const size = pmToContent(doc).text.length;
	const tail = $from.parent.cut($from.parentOffset);
	const named = kind.title && tail.content.size > 0 && titles(tail);
	const under = [...(named || !tail.content.size ? [] : [tail]), ...blocks.slice(at + 1)];
	const from = named || !tail.content.size ? end + 1 : head;
	const above = blocks.slice(0, at);
	const kept = within(anchors, 0, Math.max(0, line - 1));
	const moved = within(anchors, from, size);
	return {
		before: kind.body
			? pmToContent(part(doc, above), kept)
			: pmToContent(part(doc, [...above, ...under]), [
					...kept,
					...moved.map((a) => ({ ...a, start: a.start + line, end: a.end + line }))
				]),
		...(named && { title: pmToContent(part(doc, [tail]), within(anchors, head, end)) }),
		...(kind.body && under.length && { after: pmToContent(part(doc, under), moved) })
	};
}

const blank = (doc: PMNode): boolean =>
	doc.childCount === 1 && doc.firstChild!.isTextblock && doc.firstChild!.content.size === 0;

/** `into` with `title` and `body` after it, the title a paragraph where it says anything, and the
 *  offset the added text starts at. */
export function joinSection(
	into: PMNode,
	anchors: readonly AnchorPos[],
	title: PMNode,
	body: PMNode,
	bodyAnchors: readonly AnchorPos[]
): { content: Content; caret: number } {
	const { paragraph } = into.type.schema.nodes;
	const lead = blank(into) ? [] : into.children;
	const line = title.firstChild!;
	const named = line.content.size ? [paragraph!.create(null, line.content)] : [];
	const rest = blank(body) ? [] : body.children;
	const added = part(into, [...named, ...rest]).copy(
		landIslands(into, Fragment.from([...named, ...rest]))
	).children;
	const sizeOf = (blocks: readonly PMNode[]): number =>
		blocks.length ? pmToContent(part(into, [...blocks])).text.length + 1 : 0;
	const start = sizeOf(lead);
	const bodyStart = start + sizeOf(named);
	const doc = part(into, [...lead, ...added]);
	const kept = rest.length
		? bodyAnchors.map((a) => ({ ...a, start: a.start + bodyStart, end: a.end + bodyStart }))
		: [];
	const content = pmToContent(doc, [...(lead.length ? anchors : []), ...kept]);
	return { content, caret: added.length ? start : Math.max(0, start - 1) };
}
