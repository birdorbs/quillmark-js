import { expect, it } from 'vitest';
import * as Y from 'yjs';
import { admits } from '../src/admit.js';
import { seedDocument } from '../src/document.js';
import { joinSession } from '../src/session.js';
import { localLog } from '../src/local.js';
import { CARDS, KIND } from '../src/shape.js';
import { quill } from './helpers.js';

/** An update over `base` that pushes a card of a kind no quill declares. */
function unknownCard(base: Uint8Array[]): Uint8Array {
	const y = new Y.Doc();
	Y.applyUpdate(y, Y.mergeUpdates(base));
	const before = Y.encodeStateVector(y);
	y.transact(() => {
		y.getMap('bogus').set(KIND, 'Not A Kind!');
		y.getArray<string>(CARDS).push(['bogus']);
	});
	const update = Y.encodeStateAsUpdate(y, before);
	y.destroy();
	return update;
}

function memoryStorage(): Storage {
	const data = new Map<string, string>();
	return {
		get length() {
			return data.size;
		},
		key: (i: number) => [...data.keys()][i] ?? null,
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, String(v)),
		removeItem: (k: string) => void data.delete(k),
		clear: () => data.clear()
	} as Storage;
}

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
	const join = () =>
		joinSession({
			log: mk(),
			quill: q,
			initial: () => q.exampleDocument()!,
			saveDelay: 60_000,
			onError: () => {}
		});
	const first = await join();
	await first.leave();
	first.doc.free();

	const log = mk();
	const cur = (await log.current())!;
	const read = (await log.since(cur.epoch))!;
	expect(await log.append(cur.epoch, unknownCard([cur.seed, ...read.updates]))).toBe('refused');
	expect((await log.since(cur.epoch))!.count).toBe(read.count);

	const again = await join();
	expect(again.epoch).toBe(cur.epoch);
	await again.leave();
	again.doc.free();
});
