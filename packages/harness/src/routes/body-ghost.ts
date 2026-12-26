import type { QuillSchema } from '@quillmark/wasm';
import type { BodyPlaceholder } from '@quillmark/svelte';

/** Each kind's empty body worded from its label, so a postscript's reads "Write the
 *  postscript…". A label set in capitals keeps them, so a "P.S." stays one; a kind with no label
 *  takes the package's word. */
export function bodyGhostByKind(schema: QuillSchema): BodyPlaceholder {
	return ({ kind }) => {
		const label = schema[kind]?.label?.trim();
		if (!label) return undefined;
		return `Write the ${label === label.toUpperCase() ? label : label.toLowerCase()}…`;
	};
}
