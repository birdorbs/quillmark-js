// `@quillmark/svelte/preview`: the live-preview surface. Imports no editor-side code; it may reach
// modules in `core/` and nothing else (`check:deps`).

// The theme derivation the page slots read through `var()`; a subpath import reaches `core/`
// modules, never its barrel, which carries no sheet.
import '../core/theme.css';

// What a preview-only page needs beside the surface, so it opens a session without the root.
export { init } from '../core/lifecycle.js';
export type { DocPath, Landing, Place } from '../core/address.js';
export type { PreviewSession } from '../core/session.js';
export type { EditorError, EditorErrorCode, EditorErrorHandler } from '../core/errors.js';

export { createPreview } from './controller.js';
export type { PreviewOptions, PreviewController } from './controller.js';
export { default as Preview } from './Preview.svelte';

export type { PreviewStrings, PreviewStringsInput } from './strings.js';
