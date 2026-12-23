// jsdom stand-ins for what the preview reads off a compile and off the page: a session
// answering only geometry, an observer a test reports through, and a canvas context.
import type { ChangeSet, Document, LiveSession, WorkerSession } from '@quillmark/wasm';

/** A session stub answering the verbs the paint loop and the bridge call at build. */
export function mockSession(pageCount = 1): LiveSession {
	return {
		pageCount,
		pageSize: () => ({ widthPt: 612, heightPt: 792 }),
		paint: () => {},
		regions: () => [],
		fieldBoxes: () => [],
		links: () => [],
		positionAt: () => undefined,
		locate: () => undefined
	} as unknown as LiveSession;
}

/** The members a worker session answers later than it is asked. */
const AWAITED = new Set<PropertyKey>([
	'update',
	'attach',
	'render',
	'paint',
	'fieldAt',
	'positionAt',
	'locate',
	'fit',
	'coverage'
]);

/**
 * `session` answering as a worker session does: each call runs once those before it have, and only
 * when `turn` is called, as a Worker's own thread is. `update` reads its document in the call.
 */
export function inWorker(session: LiveSession): {
	session: WorkerSession;
	/** Run the calls waiting, in order; those their answers make wait for the next turn. */
	turn(): Promise<void>;
	/** The calls waiting, by member. */
	waiting(): PropertyKey[];
} {
	let queue: { member: PropertyKey; run: () => void }[] = [];
	const proxy = new Proxy(session, {
		get(target, member) {
			const value = Reflect.get(target, member, target) as unknown;
			if (typeof value !== 'function') return value;
			if (!AWAITED.has(member)) return value.bind(target) as unknown;
			return (...args: unknown[]) => {
				const read = member === 'update' ? [(args[0] as Document).clone()] : args;
				return new Promise((resolve, reject) => {
					const run = () => {
						try {
							resolve((value as (...a: unknown[]) => unknown).apply(target, read));
						} catch (err) {
							reject(err as Error);
						}
					};
					queue.push({ member, run });
				});
			};
		}
	});
	return {
		session: proxy as unknown as WorkerSession,
		async turn() {
			const due = queue;
			queue = [];
			for (const { run } of due) run();
			await new Promise((resolve) => setImmediate(resolve));
		},
		waiting: () => queue.map(({ member }) => member)
	};
}

/** A recompile that moved the page count and dirtied nothing. */
export const change = (pageCount: number): ChangeSet => ({ pageCount, dirtyPages: [] });

/** The paint loop learns visibility from its observer alone, so the last one built can
 *  play "scrolled into view" and "hidden" in turn. */
export class FakeIO {
	static last: FakeIO | undefined;
	targets: Element[] = [];
	constructor(private cb: IntersectionObserverCallback) {
		FakeIO.last = this;
	}
	observe(el: Element): void {
		this.targets.push(el);
	}
	unobserve(el: Element): void {
		this.targets = this.targets.filter((t) => t !== el);
	}
	disconnect(): void {
		this.targets = [];
	}
	/** Report every observed page at once, which is what a short document does. */
	report(isIntersecting: boolean): void {
		this.cb(
			this.targets.map((target) => ({ target, isIntersecting })) as IntersectionObserverEntry[],
			this as unknown as IntersectionObserver
		);
	}
}

/** Installs `FakeIO`, and a stub 2d context: jsdom's canvas has none, which the loop
 *  reads as a page it must not register, and the pixels are the mocked session's. */
export function stubPaintGlobals(): void {
	(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIO;
	HTMLCanvasElement.prototype.getContext =
		(() => ({})) as unknown as HTMLCanvasElement['getContext'];
}
