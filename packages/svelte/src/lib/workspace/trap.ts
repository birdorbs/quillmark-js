import { isQuillmarkError } from '@quillmark/wasm';

export const TRAPPED = 'runtime::backend_trapped';

/** Whether `err` is the engine's trap. The engine latches it, so every later call into the trapped
 *  build rejects with it. */
export function isBackendTrap(err: unknown): boolean {
	return isQuillmarkError(err) && err.diagnostics.some((d) => d.code === TRAPPED);
}
