// What this package owns at the substrate seam, which the root re-exports.
//
// The `@quillmark/wasm` API is not re-exported: import it from the peer dependency. What earns a
// line here is what more than one surface speaks and no other package declares: the address
// vocabulary, the error channel, and the WASM init gate.

export { init } from './lifecycle.js';

// ── The address vocabulary ──────────────────────────────────────────────────
// `Place` is the caret payload the editor emits and the preview scrolls to, `Landing` the one the
// preview surfaces and the editor lands, whose caret is optional. Declared here because the preview
// and the editor both name a place in their hooks.
export type { DocPath, Landing, Place } from './address.js';
// What a preview shows: a live session or a worker one.
export type { PreviewSession } from './session.js';
// The text change `applyExternal` maps the caret through.
export type { Delta } from './codec/positions.js';

// ── The error channel ───────────────────────────────────────────────────────
// What every surface reports a recovered failure through, via its `onError` prop.
export type { EditorError, EditorErrorCode, EditorErrorHandler } from './errors.js';
