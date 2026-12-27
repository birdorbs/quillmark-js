import type { Quill, QuillCardSchema, QuillFieldSchema } from '@quillmark/wasm';

type QuillSchema = Quill['schema'];

/** The name a card's title goes by in an address, whether or not its kind declares a field of it. */
export const TITLE = 'title';

const schemas = new WeakMap<Quill, QuillSchema>();

/**
 * `quill.schema` with each card's title among its `fields` as {@link TITLE}, built once per handle:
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
		schemas.set(quill, schema);
	}
	return schema;
}

function titled(card: QuillCardSchema, isDocument: boolean): QuillCardSchema {
	if (Object.hasOwn(card.fields, TITLE) || (isDocument && !card.title)) return card;
	const { description, default: fallback, max } = card.title ?? {};
	const title: QuillFieldSchema = {
		type: 'richtext',
		...(description !== undefined && { description }),
		...(fallback !== undefined && { default: fallback }),
		...(max !== undefined && { max })
	};
	return { ...card, fields: { [TITLE]: title, ...card.fields } };
}
