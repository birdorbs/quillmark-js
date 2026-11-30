// The document studio opens in a quill, and how it got there: what a repack replaces.
import type { Diagnostic, Document, Quill } from '@quillmark/wasm';
import { messageOf } from './notes';

/** How the document got here, and what the landing cost. */
interface Carry {
	/** `seeded`: the schema's seed, for a first open or a different quill picked.
	 *  `example`: the quill's example document, in the seed's stead.
	 *  `carried`: the previous document, landed under the schema in hand.
	 *  `reseeded`: the previous document was refused, so the seed stands in. */
	how: 'seeded' | 'example' | 'carried' | 'reseeded';
	/** The `conform::*` diagnostics for the values the schema in hand will not take,
	 *  or the one refusal that dropped the document or the example. Emptied at the first
	 *  edit. */
	stranded: Diagnostic[];
}

export interface Landed {
	/** Canonical ref, `name@x.y.z`. */
	ref: string;
	doc: Document;
	carry: Carry;
}

/**
 * Land `carry` in `quill`, opened as `ref`: the canonical markdown of the document the
 * surfaces were holding, or `undefined` for a fresh document: the quill's example
 * where `examples` holds and the quill ships one, else the seed.
 *
 * A plate-only change lands the same document verbatim, an additive schema change keeps
 * it and defaults the new fields, and an incompatible one leaves what the schema will not
 * take as authored, with a `conform::*` diagnostic naming each value.
 *
 * A card kind the schema does not declare strands nothing and produces no such
 * diagnostic: conform keeps the card whole, `quill.validate` names it, and the session
 * open refuses the document.
 */
export function landIn(
	quill: Quill,
	ref: string,
	carry: string | undefined,
	examples: boolean
): Landed {
	let doc: Document | undefined;
	let landed: Carry = { how: 'seeded', stranded: [] };
	if (carry !== undefined) {
		try {
			// Parse conforms against the schema in hand; `warnings` holds the `conform::*` set.
			doc = quill.parse(carry);
			landed = { how: 'carried', stranded: doc.warnings };
		} catch (err) {
			// `toMarkdown` round-trips and the ref is unchanged, so a refusal here is
			// outside the contract: seed, and say what refused.
			landed = { how: 'reseeded', stranded: [{ severity: 'warning', message: messageOf(err) }] };
		}
	}
	if (!doc && examples) {
		doc = quill.exampleDocument();
		if (doc) landed = { how: 'example', stranded: [] };
	}
	doc ??= quill.seedDocument();

	return { ref, doc, carry: landed };
}
