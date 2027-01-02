// The page's own failures as diagnostics: a quiver that will not open, a quill that will not
// materialize, an emit the engine refused. A `location` names the quill's source and is read
// off the compile-failure strip.
import { isQuillmarkError, type Diagnostic, type Location } from '@quillmark/wasm';

/** A source address, as an author's editor spells one. */
export const placeOf = (at: Location): string => `${at.file}:${at.line}:${at.column}`;

export function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/** What a browser, or the quiver over it, says of a request that reached nothing. An answer
 *  that was not the file, and a module, which a browser says no more of, are not among them. */
const UNREACHED = /failed to fetch(?! \w)|network ?error|load failed/i;
/** The runtime's codes for a build of its own that did not load. */
const UNLOADED = new Set([
	'runtime::init_failed',
	'runtime::backend_load_failed',
	'runtime::worker_failed'
]);

/** What a reader is told of a part of the page that did not load, the connection named only
 *  where it is the cause. `undefined` for any other failure. */
export function unloaded({ code, message }: Diagnostic): string | undefined {
	if (UNREACHED.test(message)) return 'The page didn’t load. Check your connection.';
	return code && UNLOADED.has(code) ? 'The page didn’t load.' : undefined;
}

/**
 * A throw as diagnostics: a `QuillmarkError`'s whole set, else one carrying the message.
 */
export function diagnosticsOf(err: unknown): Diagnostic[] {
	if (isQuillmarkError(err) && err.diagnostics.length > 0) return err.diagnostics;
	return [{ severity: 'error', message: messageOf(err) }];
}
