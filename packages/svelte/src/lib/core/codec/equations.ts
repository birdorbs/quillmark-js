// Where an equation stands in a body says how it is set: alone in its paragraph it is centered on a
// line of its own, and with anything beside it, a list's marker included, it is in the line. It is
// set as its paragraph is edited, in the same step, so a document opened reads as it was written.
import type { Node as PMNode } from 'prosemirror-model';
import { Plugin, type Transaction } from 'prosemirror-state';
import { isHistoryTransaction } from 'prosemirror-history';
import { holdRule } from './inputrules.js';
import { inLine, type IslandNodeAttrs } from './islands.js';
import { isRemote } from './remote.js';

type MathProps = { display?: unknown; label?: unknown; numbered?: unknown };

/** Whether only a centered equation can hold what `props` does: the label a reference names it by,
 *  or a number of its own. */
const staysCentered = ({ label, numbered }: MathProps): boolean =>
	label !== undefined || numbered !== undefined;

/** Whether `line` is a paragraph with no list marker beside it. */
function standsAlone(line: PMNode, parent: PMNode | null, index: number): boolean {
	return line.type.name === 'paragraph' && !(parent?.type.name === 'list_item' && index === 0);
}

/** The textblocks `trs` changed, by where each starts in the document they left. */
function edited(trs: readonly Transaction[], doc: PMNode): Map<number, boolean> {
	const lines = new Map<number, boolean>();
	const maps = trs.flatMap((tr) => tr.mapping.maps);
	maps.forEach((map, i) =>
		map.forEach((_from, _to, start, end) => {
			const [from, to] = [start, end].map((at, side) =>
				maps.slice(i + 1).reduce((pos, later) => later.map(pos, side ? 1 : -1), at)
			) as [number, number];
			doc.nodesBetween(from, to, (node, pos, parent, index) => {
				if (node.isTextblock) lines.set(pos + 1, standsAlone(node, parent, index));
				return !node.isTextblock;
			});
		})
	);
	return lines;
}

/** Sets each equation of a paragraph a writer's edit changed by where it stands. */
export function equationPlugin(): Plugin {
	return new Plugin({
		appendTransaction(trs, _before, state) {
			const own = trs.filter((tr) => tr.docChanged);
			if (!own.length || own.some((tr) => isHistoryTransaction(tr) || isRemote(tr))) return null;
			const { tr, doc } = state;
			for (const [start, alone] of edited(trs, doc)) {
				const line = doc.resolve(start).parent;
				line.forEach((node, offset) => {
					const { islandType, props } = node.attrs as IslandNodeAttrs;
					if (node.type.name !== 'island_inline' || islandType !== 'math') return;
					const math = props as MathProps;
					const center = alone && line.childCount === 1;
					if (center === !!math.display || (!center && staysCentered(math))) return;
					// An attribute's step moves nothing, so a selected equation stays selected.
					tr.setNodeAttribute(
						start + offset,
						'props',
						center ? { ...math, display: true } : inLine(math)
					);
				});
			}
			return tr.docChanged ? holdRule(state, tr) : null;
		}
	});
}
