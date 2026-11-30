// The workspace: one document's session, recompile, diagnostics, review projection and caret
// bridge over the two surfaces, an opt-in layer the root re-exports. Neither surface imports it
// (`check:deps`).
export { createWorkspace } from './workspace.js';
export { backendTrapped } from './trap.js';
// What lives as long as the app: the boot, and the open race above one workspace a document.
export { createRuntime } from './runtime.js';
export type { Loaded, Runtime, RuntimeOptions } from './runtime.js';
export type {
	Workspace,
	WorkspaceEditor,
	WorkspaceOptions,
	WorkspacePreview,
	WorkspaceState,
	WorkspaceStatus
} from './workspace.js';

// The two browser doors a shell hands a file through.
export { saveFile } from './save.js';
export { beginPrint } from './print.js';
export type { Printing } from './print.js';
