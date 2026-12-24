// A log that carries, or is offered, an update no Document accepts.
import { expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { Quill } from '@quillmark/wasm';
import { admits } from '../src/admit.js';
import { Diverged, seedDocument } from '../src/document.js';
import { joinSession, type SessionLog } from '../src/session.js';
import { localLog } from '../src/local.js';
import { core, memoryStorage, quill, unknownCard } from './helpers.js';

const join = (log: SessionLog, q: Quill, onEnded?: () => void) =>
	joinSession({
		log,
		quill: q,
		initial: () => q.exampleDocument()!,
		saveDelay: 60_000,
		onEnded,
		onError: () => {}
	});

it('admits an update a follower takes, and not one whose card list no Document accepts', async () => {
	const q = quill();
	const doc = q.exampleDocument()!;
	const stored = doc.toStored();
	const seed = seedDocument(doc, q);
	doc.free();
	const base = { quill: q, stored, seed, entries: [] };
	expect(await admits({ ...base, update: Y.encodeStateAsUpdate(new Y.Doc()) })).toBe(true);
	expect(await admits({ ...base, update: unknownCard([seed]) })).toBe(false);
	const garbled = new Uint8Array([255, 255, 255]);
	expect(await admits({ ...base, update: garbled })).toBe(false);
	const past = { ...base, entries: [garbled] };
	expect(await admits({ ...past, update: Y.encodeStateAsUpdate(new Y.Doc()) })).toBe(true);
	expect(await admits({ ...past, update: unknownCard([seed]) })).toBe(false);
});

it('a localLog given the quill refuses such an update, and the room stays joinable', async () => {
	const storage = memoryStorage();
	const q = quill();
	const mk = () => localLog({ room: 'r', storage, events: new EventTarget(), quill: q });
	const first = await join(mk(), q);
	await first.leave();
	first.doc.free();

	const log = mk();
	const cur = (await log.current())!;
	const read = (await log.since(cur.epoch))!;
	expect(await log.append(cur.epoch, unknownCard([cur.seed, ...read.updates]))).toBe('refused');
	expect((await log.since(cur.epoch))!.count).toBe(read.count);

	const again = await join(mk(), q);
	expect(again.epoch).toBe(cur.epoch);
	await again.leave();
	again.doc.free();
});

it('a join whose first pull diverges rejects with Diverged, frees what it made, and never ends', async () => {
	const storage = memoryStorage();
	const q = quill();
	const mk = () => localLog({ room: 'r', storage, events: new EventTarget() });
	await (await join(mk(), q)).leave();
	const log = mk();
	const cur = (await log.current())!;
	const read = (await log.since(cur.epoch))!;
	expect(await log.append(cur.epoch, unknownCard([cur.seed, ...read.updates]))).toBe('appended');

	const free = vi.spyOn(core.Document.prototype, 'free');
	const destroy = vi.spyOn(Y.Doc.prototype, 'destroy');
	const onEnded = vi.fn();
	await expect(join(mk(), q, onEnded)).rejects.toBeInstanceOf(Diverged);
	expect(onEnded).not.toHaveBeenCalled();
	expect(destroy).toHaveBeenCalled();
	expect(free.mock.calls.length).toBe(2);
});
