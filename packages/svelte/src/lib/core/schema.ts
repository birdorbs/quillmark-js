import type {
	Addr,
	Document,
	Quill,
	QuillCardSchema,
	QuillDocumentSchema,
	QuillFieldSchema,
	QuillFieldType
} from '@quillmark/wasm';

type QuillSchema = Quill['schema'];

/** The name a card's title goes by in an address, whether or not its kind declares a field of it. */
export const TITLE = 'title';

/** The name the document's bibliography goes by in an address. A quill that declares the slot has
 *  no field of the name, and under one that does not, a field of the name is a field. */
export const BIBLIOGRAPHY = 'bibliography';

/** The type the slot stands as among the document card's fields, which no quill can declare. */
const SLOT = 'bibliography' as QuillFieldType;

const schemas = new WeakMap<Quill, QuillSchema>();

/**
 * `quill.schema` with each card's title among its `fields` as {@link TITLE}, and the document's
 * bibliography last among the document card's as {@link BIBLIOGRAPHY}, built once per handle:
 * the getter rebuilds and serializes the whole schema on every read, and a handle's schema never
 * changes. Shared, so read-only. `document` holds one only where the quill declares it, since the page
 * prints no other and the host names the document.
 */
export function schemaOf(quill: Quill): QuillSchema {
	let schema = schemas.get(quill);
	if (!schema) {
		schema = Object.fromEntries(
			Object.entries(quill.schema).map(([kind, card]) => [kind, titled(card, kind === 'document')])
		) as QuillSchema;
		schema.document = cited(schema.document);
		schemas.set(quill, schema);
	}
	return schema;
}

function titled(card: QuillCardSchema, isDocument: boolean): QuillCardSchema {
	if (Object.hasOwn(card.fields, TITLE) || (isDocument && !card.title)) return card;
	const { description, max } = card.title ?? {};
	const title: QuillFieldSchema = {
		type: 'richtext',
		...(description !== undefined && { description }),
		...(max !== undefined && { max })
	};
	return { ...card, fields: { [TITLE]: title, ...card.fields } };
}

function cited(document: QuillDocumentSchema): QuillDocumentSchema {
	if (!document.bibliography) return document;
	const { description } = document.bibliography;
	const slot: QuillFieldSchema = {
		type: SLOT,
		...(description !== undefined && { description })
	};
	return { ...document, fields: { ...document.fields, [BIBLIOGRAPHY]: slot } };
}

/** Whether `f` is the document's bibliography as {@link schemaOf} lists it. */
export const isBibliography = (f: QuillFieldSchema | undefined): boolean => f?.type === SLOT;

/** Whether `quill` declares a bibliography. */
export const hasBibliography = (quill: Quill): boolean =>
	isBibliography(schemaOf(quill).document.fields[BIBLIOGRAPHY]);

const namesSlot = (quill: Quill, addr: Addr): boolean =>
	addr.card === undefined && addr.field === BIBLIOGRAPHY && hasBibliography(quill);

/** What `doc` stores at `addr`, the bibliography included. */
export function storedAt(quill: Quill, doc: Document, addr: Addr): unknown {
	return namesSlot(quill, addr) ? doc.bibliography : doc.getStored(addr);
}

/** Write `value` at the field `addr` names through the typed writer, `undefined` unsetting it.
 *  Throws what the document throws. */
export function writeAt(
	quill: Quill,
	doc: Document,
	addr: { card?: number; field: string },
	value: unknown
): void {
	const { card, field } = addr;
	if (namesSlot(quill, addr)) doc.setBibliography((value ?? null) as string | null);
	else if (value === undefined) doc.removeField(card === undefined ? field : { card, field });
	else if (card === undefined) quill.writer(doc).set(field, value);
	else quill.writer(doc).card(card).set(field, value);
}
