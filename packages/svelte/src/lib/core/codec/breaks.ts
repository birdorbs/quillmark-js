// A within-block line break is a `hard_break`, in every document the leaf holds — and a
// space in a block that holds none.
//
// `paragraph` is `inline*` (`schema.ts`), so the schema admits a text node carrying a
// `\n`, and a range spanning a fence's edge leaves one: the fit that merges the two
// textblocks runs no `clearIncompatible` pass, so the fence's text arrives above with
// its newlines intact. The store reads one as the line boundary it is (`encode.ts`
// §`scanInline`) and the preview draws it, while the leaf's own DOM collapses it to a
// space and the next re-hydrate swaps in the break `decode` produces. A heading takes
// no break (`schema.ts` §`takesLineBreak`), and the space is what its own DOM was
// already drawing.
//
// One spelling, held over the document rather than at each command that can open one,
// so a paste and a drop are covered alongside the keys. The other line ends text arrives
// with (`storable.ts`) are the same boundary, and the characters a document holds none
// of go: a leaf holding either is one whose every later commit the store refuses.
//
// Shift-Enter is the one gesture that is *about* opening a break, and it binds here
// rather than beside the block shapes: a break is inline, and the key that mints one
// belongs with the pass that normalizes every other route to one.
import type { Node as PMNode, Schema } from 'prosemirror-model';
import { Plugin, TextSelection, type Command } from 'prosemirror-state';
import type { Transform } from 'prosemirror-transform';
import { FOREIGN, isLineEnd } from './storable.js';
import { inLine, isLineIsland, type IslandNodeAttrs } from './islands.js';
import { cellSchema, holdsIslands, isBlockSchema, takesLineBreak } from './schema.js';
import { BODY_KEYS } from './shortcuts.js';

/**
 * Rewrite, on `tr`, each character its document's text cannot hold: a line end to a
 * `hard_break` where the block takes one, to a space where it does not and to the `\n` a
 * code block's lines end in, and any other to nothing. Whether it wrote anything.
 */
export function storeText(tr: Transform): boolean {
	const schema = tr.doc.type.schema;
	const br = schema.nodes.hard_break;
	const at: { from: number; to: number; fill: PMNode | null }[] = [];
	tr.doc.descendants((node, pos, parent) => {
		if (!node.isText || !parent) return true;
		const code = !!parent.type.spec.code;
		// A space carries the marks the line end it stands in for was under, the way
		// PM's own `clearIncompatible` fills one: without them a bolded break
		// leaves an unbolded space, and one mark becomes two in the store.
		const fill = code
			? schema.text('\n')
			: br && takesLineBreak(parent.type)
				? br.create()
				: schema.text(' ', parent.type.allowedMarks(node.marks));
		for (const match of (node.text ?? '').matchAll(FOREIGN)) {
			// A code block's newlines are its content (`whitespace: 'pre'`).
			if (code && match[0] === '\n') continue;
			const from = pos + match.index;
			at.push({ from, to: from + match[0].length, fill: isLineEnd(match[0]) ? fill : null });
		}
		return true;
	});
	// Last first, so a character dropped moves none still to be written.
	for (const { from, to, fill } of at.reverse())
		if (fill) tr.replaceWith(from, to, fill);
		else tr.delete(from, to);
	return at.length > 0;
}

/**
 * Hold a line's islands, on `tr`, to the ones a line stores: a picture or a footnote pasted or
 * dropped into a one-line field, a field of lines or a table cell goes, and a display equation in
 * a field is set in its line. A block leaf holds every inline island. `line` is the schema the line
 * is for where `tr`'s document is read under another. Whether it wrote anything.
 */
export function lineIslands(tr: Transform, line: Schema = tr.doc.type.schema): boolean {
	if (isBlockSchema(line) || !holdsIslands(line)) return false;
	const at: { pos: number; node: PMNode; keep: boolean }[] = [];
	tr.doc.descendants((node, pos) => {
		if (node.type.name !== 'island_inline') return;
		const { islandType, props } = node.attrs as IslandNodeAttrs;
		const keep = isLineIsland(islandType);
		const display = !!(props as { display?: unknown } | null)?.display;
		if (!keep || (display && line !== cellSchema)) at.push({ pos, node, keep });
	});
	for (const { pos, node, keep } of at.reverse())
		if (keep) tr.setNodeMarkup(pos, null, { ...node.attrs, props: inLine(node.attrs.props) });
		else tr.delete(pos, pos + node.nodeSize);
	return at.length > 0;
}

/** {@link storeText} and {@link lineIslands} over every document a transaction leaves. */
export function linebreakPlugin(): Plugin {
	return new Plugin({
		appendTransaction(trs, _before, state) {
			if (!trs.some((tr) => tr.docChanged)) return null;
			const tr = state.tr;
			const text = storeText(tr);
			return lineIslands(tr) || text ? tr : null;
		}
	});
}

/**
 * Shift-Enter: a line break inside the caret's own block — the `continues` line a hard
 * break is, never a second block.
 *
 * A selection that is not a text range is swallowed outright: an island is the subject of
 * the next command, never a thing armed for replacement (`atoms.ts`). Otherwise the
 * caret's own block decides. It **declines** in a code block, where the newline Enter
 * takes already *is* that line and the code link binds the key one surface in
 * (`code.ts`); it **swallows** the key where the block holds no break (`takesLineBreak`),
 * a heading being the one of those; everywhere else it inserts the break.
 *
 * **Swallowing is the guard, not a spelling of declining.** A key the leaf declines is
 * the browser's, a contenteditable answers this one with a `<br>`, and a heading that
 * merely declined would take the space a `<br>` parses to.
 *
 * The break takes no marks and the caret keeps them: `decode` mints an unmarked break,
 * so an inherited mark would leave the leaf holding a shape a re-hydrate swaps out
 * (one spelling of each shape), while dropping the marks from the
 * *caret* would end a bold run at a line break the author only meant to wrap at.
 */
function insertBreak(schema: Schema): Command {
	const br = schema.nodes.hard_break;
	return (state, dispatch) => {
		if (!(state.selection instanceof TextSelection)) return true;
		const { parent } = state.selection.$from;
		if (parent.type.spec.code) return false;
		if (!takesLineBreak(parent.type)) return true;
		if (dispatch) {
			const marks = state.storedMarks ?? state.selection.$from.marks();
			dispatch(
				state.tr.replaceSelectionWith(br.create(), false).setStoredMarks(marks).scrollIntoView()
			);
		}
		return true;
	};
}

/**
 * The line-break link of the body's key chains, and a table cell's Shift-Enter
 * (`table-view.ts`): `{}` for the inline schemas, which declare no break node. A
 * `richtext(inline)` field is one line by construction
 * (`Content::is_inline`), so there the key is swallowed beside Enter (`field.ts`)
 * rather than answered here.
 */
export function breakKeymap(schema: Schema): Record<string, Command> {
	if (!schema.nodes.hard_break) return {};
	return { [BODY_KEYS.lineBreak]: insertBreak(schema) };
}
