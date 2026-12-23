// The two sessions a surface reads a compile from, and the one way it takes an answer from either:
// a live session answers in the call, a worker session once its Worker does.
import type { LiveSession, WorkerSession } from '@quillmark/wasm';

/** A session a preview shows: one compiled on the page's thread, or in a Worker. */
export type PreviewSession = LiveSession | WorkerSession;

export type Awaitable<T> = T | Promise<T>;

/**
 * Hand what `ask` answers to `use`, and what it throws or rejects with to `fail`: in this call where
 * the answer is at hand, so a live session's surface never yields. What `use` throws is its own.
 */
export function take<T, R>(
	ask: () => Awaitable<T>,
	use: (answer: T) => Awaitable<R>,
	fail: (err: unknown) => Awaitable<R>
): Awaitable<R> {
	let answer: Awaitable<T>;
	try {
		answer = ask();
	} catch (err) {
		return fail(err);
	}
	return answer instanceof Promise ? answer.then(use, fail) : use(answer);
}
