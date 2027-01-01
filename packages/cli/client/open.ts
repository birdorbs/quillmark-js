// One quill and one document: what the page mounts the surfaces and the workspace over, and
// what a repack replaces.
import type { Diagnostic, Document, Quill } from '@quillmark/wasm';
import type { Quiver } from '@quillmark/quiver';
import { messageOf } from './notes';
import { stampedExample } from './quiver';

/** How the document got here, and what the landing cost. */
interface Carry {
	/** `seeded`: the schema's seed, for a first open or a different quill picked.
	 *  `example`: the deployer's example or the quill's own, in the seed's stead.
	 *  `carried`: the previous document, landed under the schema in hand.
	 *  `reseeded`: the previous document was refused, so the seed stands in.
	 *  `restored`: a stored document, conformed to the quill in hand. */
	how: 'seeded' | 'example' | 'carried' | 'reseeded' | 'restored';
	/** The `conform::*` diagnostics for the values the schema in hand will not take,
	 *  or the one refusal that dropped the document or the example. */
	stranded: Diagnostic[];
}

export interface Opened {
	/** Canonical ref, `name@x.y.z`. */
	ref: string;
	/** Borrowed from the quiver, never freed here: `getQuill` hands every caller one quill per
	 *  ref for the quiver's lifetime, and dropping the quiver drops the last reference. */
	quill: Quill;
	/** The page's own, freed when the document leaves the screen. */
	doc: Document;
	carry: Carry;
}

/** The document the deployer opens this quill on. It was checked against the newest version, so
 *  an older one it does not fit opens on its own example. */
function deployed(quill: Quill, ref: string): Document | undefined {
	const text = stampedExample(ref.split('@')[0]!);
	if (text === undefined) return undefined;
	let doc: Document | undefined;
	try {
		doc = quill.parse(text);
		if (doc.warnings.length === 0) return doc;
	} catch {
		// Refused whole.
	}
	doc?.free();
	return undefined;
}

/**
 * Open `ref` from `quiver`, over `carry`: the canonical markdown of the document the
 * surfaces were holding, a stored document the open takes ownership of, or `undefined` for a fresh document: the quill's example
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
export async function openRef(
	quiver: Quiver,
	ref: string,
	carry: string | Document | undefined,
	examples: boolean
): Promise<Opened> {
	const quill = await quiver.getQuill(ref);

	let doc: Document | undefined;
	let landed: Carry = { how: 'seeded', stranded: [] };
	if (typeof carry === 'object') {
		// A stored document names the version it was written for; one this site no longer
		// serves lands on the version in hand, and what it will not take is named.
		try {
			if (carry.quillRef !== ref) carry.setQuillRef(ref);
			landed = { how: 'restored', stranded: [...carry.warnings, ...quill.conform(carry)] };
			doc = carry;
		} catch (err) {
			carry.free();
			throw err;
		}
	} else if (carry !== undefined) {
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
		doc = deployed(quill, ref) ?? quill.exampleDocument();
		if (doc) landed = { how: 'example', stranded: [] };
	}
	doc ??= quill.seedDocument();

	return { ref, quill, doc, carry: landed };
}
