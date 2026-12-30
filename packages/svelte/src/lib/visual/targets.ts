// What a document's cards hold that a reference in any of them can name: each card by its title, and
// what its prose leaves hold, read off the mounted views so a write to one lands where it is drawn.
import type { EditorView } from 'prosemirror-view';
import { labelledWords, labelTarget, targetsIn, type OutsideTarget } from '../core/codec/index.js';
import type { CardModel } from './structure.js';

export interface Holding {
	card: CardModel;
	/** What the card's kind is called. */
	kindName: string;
	/** Its leaves in the order it draws them, a form control's with no view. */
	leaves: readonly { key: string; view?: EditorView }[];
	setLabel(label: string): boolean;
	/** Run the write of a label to what a leaf holds. */
	labels(write: () => boolean): boolean;
}

/** What `holdings` hold past the leaf `key`, in their order. */
export function targetsAround(holdings: readonly Holding[], key: string): OutsideTarget[] {
	const out: OutsideTarget[] = [];
	for (const { card, kindName, leaves, setLabel, labels } of holdings) {
		const at = leaves.findIndex((leaf) => leaf.key === key);
		const own = (i: number) => (at < 0 ? undefined : i < at ? 'before' : 'after');
		const title = card.title.trim();
		if (!card.isDocument && (title || card.label !== undefined))
			out.push({
				id: card.id,
				kind: 'section',
				text: title,
				label: card.label,
				unnumbered: !title || !card.printsTitle,
				card: { kind: card.kind, name: kindName },
				own: own(-1),
				setLabel
			});
		leaves.forEach(({ key: leaf, view }, i) => {
			if (!view || i === at) return;
			for (const target of targetsIn(view.state.doc)) {
				const { pos, kind, text, label, unnumbered } = target;
				out.push({
					id: `${leaf}:${pos}`,
					kind,
					text,
					label,
					unnumbered,
					own: own(i),
					within: title || card.name,
					...(view.editable && { setLabel: (to) => labels(() => labelTarget(view, target, to)) })
				});
			}
		});
	}
	return out;
}

/** What the labels of `holdings` stand for, as one string, and which card holds each. */
export function labelledIn(holdings: readonly Holding[]): string {
	return JSON.stringify(
		holdings.map(({ card, kindName, leaves }) => [
			...(card.label === undefined ? [] : [card.label, kindName, card.title]),
			...leaves.flatMap(({ view }) => {
				const words = view && labelledWords(view.state.doc);
				return words && words !== '[]' ? [words] : [];
			})
		])
	);
}
