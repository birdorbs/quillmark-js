/**
 * The render pool's replacements other than a timeout's, which `serve.api` reaches over HTTP:
 * after a set number of jobs, after a child dies unasked, and after a recycle. It runs against `dist/`, since the
 * pool forks the compiled worker, and reads the children from `ps`.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratch } from './helpers/collection.js';

const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));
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

const job = { document: '~~~\n$quill: showcase\n~~~\n' };

beforeAll(async () => {
	const source = await temp.collection();
	quiver = join(await temp.dir(), 'quiver');
	execFileSync(process.execPath, [BIN, 'pack', '-o', quiver], { cwd: source });
	({ Pool } = (await import(POOL)) as PoolModule);
}, 120_000);

afterAll(() => temp.cleanup());

describe('the render pool', () => {
	it('replaces a child after its set number of jobs', async () => {
		const pool = new Pool({
			quiver,
			workers: 1,
			queue: 4,
			timeoutMs: 30_000,
			recycleAfter: 2,
			recycleRssMb: 100_000
		});
		try {
			await pool.whenReady();
			const [first] = children();
			for (let i = 0; i < 2; i++)
				expect((await pool.run('validate_document', job, true)).status).toBe(200);
			await until(() => pool.ready === 1 && !children().includes(first!));
			expect((await pool.run('validate_document', job, true)).status).toBe(200);
		} finally {
			pool.close();
		}
	}, 60_000);

	it('answers at once when no child starts, and starts again on a recycle', async () => {
		const later = join(await temp.dir(), 'quiver');
		const pool = new Pool({
			quiver: later,
			workers: 1,
			queue: 4,
			timeoutMs: 30_000,
			recycleAfter: 200,
			recycleRssMb: 100_000
		});
		try {
			await expect(pool.whenReady()).rejects.toThrow();
			expect((await pool.run('validate_document', job, true)).status).toBe(503);
			await cp(quiver, later, { recursive: true });
			pool.recycle();
			await pool.whenReady();
			expect((await pool.run('validate_document', job, true)).status).toBe(200);
		} finally {
			pool.close();
		}
	}, 60_000);

	it('replaces a child that dies unasked, and answers on', async () => {
		const pool = new Pool({
			quiver,
			workers: 1,
			queue: 4,
			timeoutMs: 30_000,
			recycleAfter: 200,
			recycleRssMb: 100_000
		});
		try {
			await pool.whenReady();
			const [first] = children();
			process.kill(first!, 'SIGKILL');
			await until(() => pool.ready === 1 && children().some((pid) => pid !== first));
			expect((await pool.run('validate_document', job, true)).status).toBe(200);
		} finally {
			pool.close();
		}
	}, 60_000);

	it('refuses a job it cannot pass to a child, and answers on', async () => {
		const pool = new Pool({
			quiver,
			workers: 1,
			queue: 4,
			timeoutMs: 30_000,
			recycleAfter: 200,
			recycleRssMb: 100_000
		});
		// The first is assigned to the idle child, and the rest wait and are drained.
		const unsendable = { document: () => {} };
		try {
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
		} finally {
			pool.close();
		}
	}, 60_000);

	it('gives a job that did not reach its child to the next one', async () => {
		const pool = new Pool({
			quiver,
			workers: 1,
			queue: 4,
			timeoutMs: 30_000,
			recycleAfter: 200,
			recycleRssMb: 100_000
		});
		try {
			await pool.whenReady();
			process.kill(children()[0]!, 'SIGKILL');
			// Held on this thread, so the child is gone and its `exit` is not delivered yet.
			execFileSync('sleep', ['0.3']);
			expect((await pool.run('validate_document', job, true)).status).toBe(200);
		} finally {
			pool.close();
		}
	}, 60_000);

	it('drops a waiting job whose client left, and its place in the queue with it', async () => {
		const pool = new Pool({
			quiver,
			workers: 1,
			queue: 1,
			timeoutMs: 30_000,
			recycleAfter: 200,
			recycleRssMb: 100_000
		});
		try {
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
		} finally {
			pool.close();
		}
	}, 60_000);
});
