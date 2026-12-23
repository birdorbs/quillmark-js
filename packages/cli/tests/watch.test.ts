/**
 * The repack trigger. The pack itself lands whole in quiver, so what is left here is
 * what provokes one: a change to what the pack reads and nothing else, a burst of watcher
 * events collapsed to a single repack, and a queue that survives a failure.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serialize, settle, watchQuills } from '../src/watch.js';
import { scratch } from './helpers/collection.js';

describe('settle', () => {
	it('fires once for a burst', async () => {
		let calls = 0;
		const fire = settle(10, () => calls++);
		for (let i = 0; i < 5; i++) fire();
		await new Promise((ok) => setTimeout(ok, 40));
		expect(calls).toBe(1);
	});

	it('takes a burst again after a cancel', async () => {
		let calls = 0;
		const fire = settle(10, () => calls++);
		fire();
		fire.cancel();
		fire();
		await new Promise((ok) => setTimeout(ok, 40));
		expect(calls).toBe(1);
	});
});

describe('watchQuills', () => {
	const temp = scratch('quillmark-watch-');
	afterEach(() => temp.cleanup());

	it('close() ends the scheduled repack, not just the registration', async () => {
		const at = await temp.dir();
		let packs = 0;
		const watcher = watchQuills(at, 0, () => packs++);
		await writeFile(join(at, 'Quill.yaml'), 'quill:\n');
		// Inside the settle window, which is the whole of what `close` has to answer
		// for: the event has landed and the repack has not.
		await new Promise((ok) => setTimeout(ok, 10));
		watcher.close();
		await new Promise((ok) => setTimeout(ok, 200));
		expect(packs).toBe(0);
	});

	it('repacks on what a quill holds and on nothing a pack leaves out', async () => {
		// A log the server writes beside `quills/` would otherwise repack it on every line.
		const at = await temp.dir();
		const quill = join(at, 'quills', 'memo', '1.0.0');
		await mkdir(join(quill, 'out'), { recursive: true });
		let packs = 0;
		const watcher = watchQuills(join(at, 'quills'), 2, () => packs++);
		await writeFile(join(at, 'serve.log'), 'repacked\n');
		await writeFile(join(quill, 'out', 'memo.pdf'), '%PDF');
		await new Promise((ok) => setTimeout(ok, 300));
		expect(packs).toBe(0);
		await writeFile(join(quill, 'Quill.yaml'), 'quill:\n');
		await new Promise((ok) => setTimeout(ok, 300));
		watcher.close();
		expect(packs).toBe(1);
	});

	it('follows the directory when another takes its place', async () => {
		const at = join(await temp.dir(), 'quills');
		const quill = join(at, 'memo', '1.0.0');
		await mkdir(quill, { recursive: true });
		let packs = 0;
		const watcher = watchQuills(at, 2, () => packs++);
		const settled = () => new Promise((ok) => setTimeout(ok, 300));
		await rename(at, `${at}.aside`);
		await settled();
		await rename(`${at}.aside`, at);
		await settled();
		packs = 0;
		await writeFile(join(quill, 'Quill.yaml'), 'quill:\n');
		await settled();
		expect(packs).toBe(1);

		await rename(at, `${at}.aside`);
		await mkdir(quill, { recursive: true });
		await settled();
		packs = 0;
		await writeFile(join(quill, 'Quill.yaml'), 'quill:\n');
		await settled();
		watcher.close();
		expect(packs).toBe(1);
	});

	it('repacks a collection that itself lives under node_modules', async () => {
		// A quiver is consumed as a dependency, so `serve` is run against a root whose
		// own path holds the segment the filter refuses. Reading it there answers every
		// edit in the collection with silence.
		const at = join(await temp.dir(), 'node_modules', '@acme', 'quills');
		await mkdir(at, { recursive: true });
		let packs = 0;
		const watcher = watchQuills(at, 0, () => packs++);
		await writeFile(join(at, 'Quill.yaml'), 'quill:\n');
		await new Promise((ok) => setTimeout(ok, 300));
		watcher.close();
		expect(packs).toBe(1);
	});
});

describe('serialize', () => {
	it('runs one at a time, in order', async () => {
		const order: number[] = [];
		let n = 0;
		const run = serialize(async () => {
			const mine = ++n;
			await new Promise((ok) => setTimeout(ok, 10 - mine));
			order.push(mine);
		});

		await Promise.all([run(), run(), run()]);
		expect(order).toEqual([1, 2, 3]);
	});

	it('a failure does not end the queue', async () => {
		// A queue chaining onto its own result would answer every later call with the
		// first failure instead of running it, so one half-written `Quill.yaml` would
		// end the loop until the process restarts.
		let calls = 0;
		const run = serialize(async () => {
			if (++calls === 1) throw new Error('mid-edit');
		});

		await expect(run()).rejects.toThrow('mid-edit');
		await expect(run()).resolves.toBeUndefined();
		expect(calls).toBe(2);
	});
});
