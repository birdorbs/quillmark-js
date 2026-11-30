// The render build is one instance per process, so a trap in it is one latch for every
// workspace in the process. `unlatch` is the tests' door and is not exported from the root.
import { isQuillmarkError } from '@quillmark/wasm';

export const TRAPPED = 'runtime::backend_trapped';

let latched = false;

/** Whether the render build has trapped in this process: its state is undefined from then, so
 *  nothing compiles, opens or paints on it again until the page reloads. */
export function backendTrapped(): boolean {
	return latched;
}

/** Whether `err` is the engine's trap. */
export function isBackendTrap(err: unknown): boolean {
	return isQuillmarkError(err) && err.diagnostics.some((d) => d.code === TRAPPED);
}

export function latch(): void {
	latched = true;
}

export function unlatch(): void {
	latched = false;
}
