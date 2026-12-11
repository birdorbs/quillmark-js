import type { QuillSchema } from '@quillmark/wasm';
import type { BodyPlaceholder } from '@quillmark/svelte';

/** Each kind's empty body worded from its schema title, so a postscript's reads "Write the
 *  postscript…". A title set in capitals keeps them, so a "P.S." stays one; a kind with no title
 *  takes the package's word. */
export function bodyGhostByKind(schema: QuillSchema): BodyPlaceholder {
	return ({ kind }) => {
		const title = schema[kind]?.title?.trim();
		if (!title) return undefined;
		return `Write the ${title === title.toUpperCase() ? title : title.toLowerCase()}…`;
	};
}
