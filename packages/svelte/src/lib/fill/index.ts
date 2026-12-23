// Fill: the page as the place a reader answers, over the preview's lent planes. The root
// re-exports it; `/preview` does not, since it writes the document through the editor's codec.
/** @experimental */
export { createFill } from './surface.js';
export type { FillController, FillHistory, FillOptions, FillPreview } from './surface.js';
/** @experimental */
export { default as Fill } from './Fill.svelte';
export { FILL_FACES } from './faces.js';
export type { FillFaces } from './faces.js';
export type { FillStrings, FillStringsInput } from './strings.js';
