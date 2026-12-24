/**
 * The render pool's replacements other than a timeout's, which `serve.api` reaches over HTTP:
 * after a set number of jobs, after a child dies unasked, and after a recycle. The pool is
 * `dist/`'s, since it forks the compiled worker, and its children are read from `ps`.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { quillmark } from './helpers/bin.js';
import { scratch } from './helpers/collection.js';

const POOL = new URL('../dist/serve/pool.js', import.meta.url).href;

type PoolModule = typeof import('../src/serve/pool.js');

const temp = scratch('quillmark-serve-pool-');
let quiver: string;
let Pool: PoolModule['Pool'];

/** The pool's children: this process's own render workers, as `ps` lists them. */
const children = (): number[] =>
	execFileSync('ps', ['-o', 'pid=,stat=,args=', '--ppid', String(process.pid)], {
		encoding: 'utf8'
	})
		.split('\n')
		.map((line) => line.trim().split(/\s+/))
		.filter(([, stat, ...args]) => !stat?.startsWith('Z') && args.join(' ').includes('worker.js'))
		.map(([pid]) => Number(pid));

async function until(test: () => boolean): Promise<void> {
	for (let i = 0; i < 200 && !test(); i++) await new Promise((ok) => setTimeout(ok, 50));
	expect(test()).toBe(true);
}

const pools: InstanceType<PoolModule['Pool']>[] = [];
/** A pool of one child over the packed quills, closed with the test. */
function started(options: Partial<ConstructorParameters<PoolModule['Pool']>[0]> = {}) {
	const pool = new Pool({
		quiver,
		workers: 1,
		queue: 4,
		timeoutMs: 30_000,
		recycleAfter: 200,
		recycleRssMb: 100_000,
		...options
	});
	pools.push(pool);
	return pool;
}
afterEach(() => pools.splice(0).forEach((pool) => pool.close()));

const job = { document: '~~~\n$quill: showcase\n~~~\n' };

beforeAll(async () => {
	const source = await temp.collection();
	quiver = join(await temp.dir(), 'quiver');
	await quillmark(['pack', '-o', quiver], source);
	({ Pool } = (await import(POOL)) as PoolModule);
});

afterAll(() => temp.cleanup());

describe('the render pool', () => {
	it('replaces a child after its set number of jobs', async () => {
		const pool = started({ recycleAfter: 2 });
		await pool.whenReady();
		const [first] = children();
		for (let i = 0; i < 2; i++)
			expect((await pool.run('validate_document', job, true)).status).toBe(200);
		await until(() => pool.ready === 1 && !children().includes(first!));
		expect((await pool.run('validate_document', job, true)).status).toBe(200);
	});

	it('answers at once when no child starts, and starts again on a recycle', async () => {
		const later = join(await temp.dir(), 'quiver');
		const pool = started({ quiver: later });
		await expect(pool.whenReady()).rejects.toThrow();
		expect((await pool.run('validate_document', job, true)).status).toBe(503);
		await cp(quiver, later, { recursive: true });
		pool.recycle();
		await pool.whenReady();
		expect((await pool.run('validate_document', job, true)).status).toBe(200);
	});

	it('replaces a child that dies unasked, and answers on', async () => {
		const pool = started();
		await pool.whenReady();
		const [first] = children();
		process.kill(first!, 'SIGKILL');
		await until(() => pool.ready === 1 && children().some((pid) => pid !== first));
		expect((await pool.run('validate_document', job, true)).status).toBe(200);
	});

	it('refuses a job it cannot pass to a child, and answers on', async () => {
		// The first is assigned to the idle child, and the rest wait and are drained.
		const unsendable = { document: () => {} };
		const pool = started();
		await pool.whenReady();
		const [ran, ...refused] = await Promise.all([
			pool.run('validate_document', job, true),
			pool.run('validate_document', unsendable, true),
			pool.run('validate_document', unsendable, true)
		]);
		expect(ran!.status).toBe(200);
		expect(refused.map((a) => a.status)).toEqual([400, 400]);
		expect((await pool.run('validate_document', unsendable, true)).status).toBe(400);
		expect((await pool.run('validate_document', job, true)).status).toBe(200);
	});

	it('gives a job that did not reach its child to the next one', async () => {
		const pool = started();
		await pool.whenReady();
		process.kill(children()[0]!, 'SIGKILL');
		// Held on this thread, so the child is gone and its `exit` is not delivered yet.
		execFileSync('sleep', ['0.3']);
		expect((await pool.run('validate_document', job, true)).status).toBe(200);
	});

	it('drops a waiting job whose client left, and its place in the queue with it', async () => {
		const pool = started({ queue: 1 });
		await pool.whenReady();
		const left = new AbortController();
		const running = pool.run('validate_document', job, true);
		const waiting = pool.run('validate_document', job, true, left.signal);
		expect((await pool.run('validate_document', job, true)).status).toBe(503);
		left.abort();
		const next = pool.run('validate_document', job, true);
		expect((await waiting).status).not.toBe(200);
		expect((await running).status).toBe(200);
		expect((await next).status).toBe(200);
	});
});
