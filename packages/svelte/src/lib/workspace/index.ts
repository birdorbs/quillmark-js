// The workspace: one document's session, recompile, diagnostics, review projection and caret
// bridge over the two surfaces, an opt-in layer the root re-exports. Neither surface imports it
// (`check:deps`).
export { createWorkspace } from './workspace.js';
export { backendTrapped } from './trap.js';
export type {
	Workspace,
	WorkspaceEditor,
	WorkspaceOptions,
	WorkspacePreview,
	WorkspaceState,
	WorkspaceStatus
} from './workspace.js';

// The browser door a shell prints a file through.
export { beginPrint } from './print.js';
export type { Printing } from './print.js';
