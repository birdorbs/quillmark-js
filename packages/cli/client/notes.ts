// The page's own failures as diagnostics: a quiver that will not open, a quill that will not
// materialize, an emit the engine refused. A `location` names the quill's source and is read
// off the compile-failure strip.
import { isQuillmarkError, type Diagnostic, type Location } from '@quillmark/wasm';

/** A source address, as an author's editor spells one. */
export const placeOf = (at: Location): string => `${at.file}:${at.line}:${at.column}`;

export function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/**
 * A throw as diagnostics: a `QuillmarkError`'s whole set, else one carrying the message.
 */
export function diagnosticsOf(err: unknown): Diagnostic[] {
	if (isQuillmarkError(err) && err.diagnostics.length > 0) return err.diagnostics;
	return [{ severity: 'error', message: messageOf(err) }];
}
