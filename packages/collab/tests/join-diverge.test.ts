import { expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { joinSession } from '../src/session.js';
import { localLog } from '../src/local.js';
import { Diverged } from '../src/document.js';
import { init } from '../src/core.js';
import { CARDS, KIND } from '../src/shape.js';
import { quill } from './helpers.js';

it('a join whose first pull diverges rejects with Diverged, frees what it made, and never ends', async () => {
	const data = new Map<string, string>();
	const storage = {
		get length() {
			return data.size;
		},
		key: (i: number) => [...data.keys()][i] ?? null,
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, String(v)),
		removeItem: (k: string) => void data.delete(k),
		clear: () => data.clear()
	} as Storage;
	const q = quill();
	const mk = () => localLog({ room: 'r', storage, events: new EventTarget() });
	const onEnded = vi.fn();
	const join = () =>
		joinSession({
			log: mk(),
			quill: q,
			initial: () => q.exampleDocument()!,
			saveDelay: 60_000,
			onEnded,
			onError: () => {}
		});
	await (await join()).leave();
	const log = mk();
	const cur = (await log.current())!;
	const read = (await log.since(cur.epoch))!;
	const y = new Y.Doc();
	Y.applyUpdate(y, Y.mergeUpdates([cur.seed, ...read.updates]));
	const before = Y.encodeStateVector(y);
	y.transact(() => {
		y.getMap('bogus').set(KIND, 'Not A Kind!');
		y.getArray<string>(CARDS).push(['bogus']);
	});
	expect(await log.append(cur.epoch, Y.encodeStateAsUpdate(y, before))).toBe('appended');

	const { Document } = await init();
	const free = vi.spyOn(Document.prototype, 'free');
	const destroy = vi.spyOn(Y.Doc.prototype, 'destroy');
	await expect(join()).rejects.toBeInstanceOf(Diverged);
	expect(onEnded).not.toHaveBeenCalled();
	expect(destroy).toHaveBeenCalled();
	expect(free.mock.calls.length).toBe(2);
});
