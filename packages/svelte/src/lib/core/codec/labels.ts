// A label names one thing in a document. A split and a paste each leave a second holder of the label
// they carry, and a reference to it then names one of the two, so the copy lets go of it.
import type { Node as PMNode } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import { isHistoryTransaction } from 'prosemirror-history';
import { dropMoves } from './drag-move.js';
import { isRemote } from './remote.js';

/** The attribute a node keeps its label's record in, where it can have one: a figure's and an
 *  equation's `props`, a heading's own attributes. */
export function labelOf(node: PMNode): string | undefined {
	const { label } = (node.attrs.props ?? node.attrs) as { label?: unknown };
	return typeof label === 'string' ? label : undefined;
}

function unlabelled(node: PMNode): Record<string, unknown> {
	if (!node.attrs.props) return { ...node.attrs, label: null };
	const { label: _label, ...props } = node.attrs.props as Record<string, unknown>;
	return { ...node.attrs, props };
}

/** Where each label is held in `doc`, in document order. */
function holders(doc: PMNode): Map<string, number[]> {
	const out = new Map<string, number[]>();
	doc.descendants((node, pos) => {
		const label = labelOf(node);
		if (label !== undefined) out.set(label, [...(out.get(label) ?? []), pos]);
	});
	return out;
}

/** Every label `doc` holds, a reference's reach or not. */
export const labels = (doc: PMNode): Set<string> => new Set(holders(doc).keys());

/**
 * Drops a label from the holders an edit added beside the ones it had: the holder that stood before
 * the edit keeps it, or the first where none did. Labels already held twice stay as they were
 * written, and neither a remote commit nor an undo is this leaf's to correct.
 *
 * `elsewhere` is what the rest of the document holds: a label from there that an edit adds is a
 * copy's too, but for one a drag is moving here, which its own leaf gives up after the drop.
 */
export function labelPlugin(elsewhere: () => ReadonlySet<string>): Plugin {
	return new Plugin({
		appendTransaction(trs, before, { doc, tr }) {
			if (!trs.some((t) => t.docChanged)) return null;
			if (trs.some((t) => isRemote(t) || isHistoryTransaction(t))) return null;
			const held = holders(before.doc);
			const now = [...holders(doc)].filter(
				([label, at]) => at.length > (held.get(label)?.length ?? 0)
			);
			if (!now.length) return null;
			const past = dropMoves() ? undefined : elsewhere();
			for (const [label, at] of now) {
				const prior = held.get(label) ?? [];
				const taken = !prior.length && past?.has(label);
				if (at.length === 1 && !taken) continue;
				const kept = new Set(prior.map((pos) => trs.reduce((p, t) => t.mapping.map(p, 1), pos)));
				const keep = at.filter((pos) => kept.has(pos));
				if (!keep.length && !taken) keep.push(at[0]);
				for (const pos of at)
					if (!keep.includes(pos)) {
						const node = doc.nodeAt(pos);
						if (node) tr.setNodeMarkup(pos, null, unlabelled(node));
					}
			}
			// Read before the state marks it: the undo step this joins is the edit's (`undo.ts`).
			return tr.docChanged ? tr.setMeta('appendedTransaction', trs[0]) : null;
		}
	});
}
