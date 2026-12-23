/**
 * The child processes every validate and render runs in, and the bounded queue in front of
 * them. Processes rather than worker threads: neither WASM build declares a memory maximum, so
 * a runaway render in a thread could take gigabytes inside the server's own process. A child is
 * replaced, its successor started first, after a trap, a timeout, a set number of jobs, memory
 * past the threshold, or any exit nobody asked for (INVARIANTS §"The app").
 */

import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fail, type Answer } from './operations.js';
import type { FromWorker, Job } from './worker.js';

const ENTRY = fileURLToPath(new URL('./worker.js', import.meta.url));

export interface PoolOptions {
	/** The built quiver each child loads. */
	quiver: string;
	workers: number;
	queue: number;
	timeoutMs: number;
	recycleAfter: number;
	recycleRssMb: number;
	/** Start the children on the first job rather than now: `--watch`'s, which may never be asked. */
	lazy?: boolean;
}

interface Child {
	process: ChildProcess;
	ready: boolean;
	jobs: number;
	busy?: { asked: Asked; sent: boolean; timer: NodeJS.Timeout };
	/** Leaving: it takes no new job, and exits once its last is answered. */
	retiring: boolean;
}

interface Asked {
	job: Job;
	done: (answer: Answer) => void;
	/** Put back in the queue once already, by a child that stopped before the job reached it. */
	again?: boolean;
}

const NO_WORKERS = (): Answer => fail(503, 'no_workers', 'the render workers do not start');

/** What the log shows of a request whose client left; no response carries it. */
const ABANDONED = (): Answer => fail(499, 'abandoned', 'the client left before its turn');

/** A child's JS heap, apart from the engine's WASM memory, which `RECYCLE_RSS_MB` bounds. */
const HEAP_MB = 512;

export class Pool {
	readonly #options: PoolOptions;
	readonly #children = new Set<Child>();
	readonly #waiting: Asked[] = [];
	#next = 0;
	#closed = false;
	#started = false;
	/** Children that failed to start in a row; past `workers` the pool stops starting more. */
	#failures = 0;

	constructor(options: PoolOptions) {
		this.#options = options;
		if (!options.lazy) this.#fill();
	}

	/** How many children are ready, for `/healthz`. */
	get ready(): number {
		return [...this.#children].filter((c) => c.ready && !c.retiring).length;
	}

	get size(): number {
		return this.#options.workers;
	}

	/** Resolves once every child has said it is ready, or rejects with the first that failed. */
	whenReady(): Promise<void> {
		return new Promise((ok, no) => {
			const check = () => {
				if (this.ready >= this.#options.workers) return ok();
				if (this.#gaveUp) return no(new Error('the render workers do not start'));
				setTimeout(check, 50);
			};
			check();
		});
	}

	/** Run `op` in a child; a full queue answers 503 at once. Once `gone` aborts, nobody is there to
	 *  read the answer, and a job still waiting is dropped; one a child has is let finish, which
	 *  costs less than the child. */
	run(op: Job['op'], input: unknown, json: boolean, gone?: AbortSignal): Promise<Answer> {
		if (this.#closed) return Promise.resolve(fail(503, 'closing', 'the server is stopping'));
		if (!this.#started) this.#fill();
		if (this.#gaveUp) return Promise.resolve(NO_WORKERS());
		if (gone?.aborted) return Promise.resolve(ABANDONED());
		const job: Job = { id: ++this.#next, op, input, json };
		return new Promise((done) => {
			const idle = this.#idle();
			if (idle !== undefined) return this.#assign(idle, { job, done });
			if (this.#waiting.length >= this.#options.queue)
				return done(
					fail(
						503,
						'busy',
						'every render worker is busy and the queue is full',
						'Retry after a moment.'
					)
				);
			const asked = { job, done };
			this.#waiting.push(asked);
			gone?.addEventListener('abort', () => {
				const at = this.#waiting.indexOf(asked);
				if (at === -1) return;
				this.#waiting.splice(at, 1);
				done(ABANDONED());
			});
		});
	}

	/** Replace every child, as after a repack: each finishes its job and the new ones load the
	 *  quiver as it now stands, which may start where the last one did not. */
	recycle(): void {
		if (!this.#started) return;
		this.#failures = 0;
		// The children as they stand: a retirement starts a successor, which joins the set this
		// loop would otherwise go on to retire.
		for (const child of [...this.#children]) this.#retire(child);
		this.#fill();
	}

	async close(): Promise<void> {
		this.#closed = true;
		for (const { done } of this.#waiting.splice(0))
			done(fail(503, 'closing', 'the server is stopping'));
		await Promise.all(
			[...this.#children].map(
				(child) =>
					new Promise<void>((ok) => {
						child.process.once('exit', () => ok());
						child.process.kill();
					})
			)
		);
	}

	/** Past `workers` failed starts in a row, until a recycle loads another quiver. */
	get #gaveUp(): boolean {
		return this.#failures > this.#options.workers;
	}

	#idle(): Child | undefined {
		return [...this.#children].find((c) => c.ready && !c.busy && !c.retiring);
	}

	#fill(): void {
		this.#started = true;
		if (this.#closed) return;
		const live = [...this.#children].filter((c) => !c.retiring).length;
		for (let i = live; i < this.#options.workers; i++) this.#spawn();
	}

	#spawn(): void {
		if (this.#gaveUp) return;
		const process_ = fork(ENTRY, [this.#options.quiver], {
			serialization: 'advanced',
			execArgv: [...process.execArgv, `--max-old-space-size=${HEAP_MB}`],
			stdio: ['ignore', 'inherit', 'inherit', 'ipc']
		});
		const child: Child = { process: process_, ready: false, jobs: 0, retiring: false };
		this.#children.add(child);
		process_.on('message', (message: FromWorker) => {
			if ('ready' in message) {
				child.ready = true;
				this.#failures = 0;
				this.#drain();
			} else if ('failed' in message) {
				console.error(`a render worker did not start: ${message.failed}`);
			} else this.#answered(child, message.answer, message.rss);
		});
		process_.on('exit', () => this.#exited(child));
		// A fork the system refuses emits this and no `exit`.
		process_.on('error', () => this.#gone(child));
	}

	#assign(child: Child, asked: Asked): void {
		const { job, done } = asked;
		const timer = setTimeout(() => {
			child.busy = undefined;
			done(
				fail(
					504,
					'timeout',
					`the render passed its ${this.#options.timeoutMs} ms limit`,
					'A smaller document, fewer pages or a lower ppi renders sooner.'
				)
			);
			this.#retire(child, true);
		}, this.#options.timeoutMs);
		const busy = { asked, sent: false, timer };
		child.busy = busy;
		child.jobs++;
		try {
			// A child killed while idle may not have reported its exit yet, so the write to it fails.
			child.process.send(job, (err) => {
				if (err) this.#gone(child);
				else busy.sent = true;
			});
		} catch {
			// The job does not serialize, and the child never saw it.
			clearTimeout(timer);
			child.busy = undefined;
			done(fail(400, 'invalid_request', 'the request cannot be passed to a render worker'));
		}
	}

	/** A child that can no longer be reached, whether or not it goes on to report an exit. */
	#gone(child: Child): void {
		if (!this.#children.has(child)) return;
		this.#exited(child);
		// Last, since a kill that fails emits `error` in turn.
		child.process.kill();
	}

	#answered(child: Child, answer: Answer, rss: number): void {
		const busy = child.busy;
		if (busy === undefined) return;
		clearTimeout(busy.timer);
		child.busy = undefined;
		busy.asked.done(answer);
		if (
			answer.trapped ||
			child.jobs >= this.#options.recycleAfter ||
			rss > this.#options.recycleRssMb * 1024 * 1024
		)
			this.#retire(child, answer.trapped);
		this.#drain();
	}

	/** Out of service, its successor started first; `now` kills it rather than letting its job
	 *  finish. */
	#retire(child: Child, now = false): void {
		if (child.retiring && !now) return;
		child.retiring = true;
		this.#fill();
		if (now || !child.busy) child.process.kill();
	}

	#exited(child: Child): void {
		if (!this.#children.delete(child)) return;
		const busy = child.busy;
		if (busy !== undefined) {
			clearTimeout(busy.timer);
			if (!busy.sent && !busy.asked.again && !this.#closed)
				this.#waiting.unshift({ ...busy.asked, again: true });
			else
				busy.asked.done({
					...fail(500, 'worker_exited', 'the render worker stopped while rendering'),
					trapped: true
				});
		}
		if (!child.ready && !child.retiring) this.#failures++;
		if (!this.#closed) this.#fill();
		if (this.#gaveUp) for (const { done } of this.#waiting.splice(0)) done(NO_WORKERS());
		this.#drain();
	}

	#drain(): void {
		for (
			let idle = this.#idle();
			idle !== undefined && this.#waiting.length > 0;
			idle = this.#idle()
		) {
			this.#assign(idle, this.#waiting.shift()!);
		}
		// A retiring child whose last job is answered leaves now.
		for (const child of this.#children) if (child.retiring && !child.busy) child.process.kill();
	}
}
