// The workspace hands the session the bytes a document's images name (svelte/INVARIANTS §Hosting):
// the open carries each key the document names, and an edit naming a key the session was never
// handed attaches it before it compiles, unless the store is slow to answer. A key the session lacks
// warns `image::missing`, so the compile's warnings say which keys it drew.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Engine, type ChangeSet, type Document } from '@quillmark/wasm';
import {
	createWorkspace,
	type Workspace,
	type WorkspaceEngine,
	type WorkspaceState
} from '$lib/workspace';
import type { PreviewSession } from '$lib/core';
import type { AttachmentStore } from '$lib/core/codec/index.js';
import { core } from '../helpers/fixtures.js';
import { inWorker } from '../helpers/session.js';

const bytes = (s: string): Uint8Array => new Uint8Array(new TextEncoder().encode(s));
const quill = core.Quill.fromTree(
	new Map([
		[
			'Quill.yaml',
			bytes(`quill:
  name: pictured
  version: 1.0.0
  backend: typst
  description: One image field, drawn.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      photo:
        type: image
`)
		],
		[
			'plate.typ',
			bytes(`#import "@local/quillmark-helper:0.2.0" as qm
#set page(width: 200pt, height: 200pt)
#qm.image(qm.data, "photo", decorative: true)
`)
		]
	])
);

const PNG = Uint8Array.from(
	atob(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
	),
	(c) => c.charCodeAt(0)
);
const store = (keys: string[]): AttachmentStore & { asked: string[] } => {
	const asked: string[] = [];
	return {
		asked,
		async store() {
			throw new Error('nothing stores here');
		},
		async get(key) {
			asked.push(key);
			return keys.includes(key) ? PNG : undefined;
		}
	};
};

const engine = new Engine();
let turns: ReturnType<typeof setInterval>[] = [];
/** The engine, its session answering a turn after it is asked. */
const worker: WorkspaceEngine<PreviewSession> = {
	supportedFormats: (q) => engine.supportedFormats(q),
	async open(...args) {
		const { session, turn } = inWorker(await engine.open(...args));
		turns.push(setInterval(() => void turn(), 1));
		return session;
	}
};

let over: WorkspaceEngine<PreviewSession> = engine;
let held: { ws: Workspace<PreviewSession>; doc: Document }[] = [];
afterEach(async () => {
	turns.forEach(clearInterval);
	turns = [];
	for (const { ws, doc } of held) {
		await ws.dispose();
		doc.free();
	}
	held = [];
});

function open(
	attachments: AttachmentStore,
	src?: string,
	refresh: (change: ChangeSet) => void = () => {}
) {
	const doc = quill.seedDocument();
	if (src) quill.writer(doc).set('photo', { src });
	const waiting: { until: (s: WorkspaceState<PreviewSession>) => boolean; resolve: () => void }[] =
		[];
	const ws = createWorkspace<PreviewSession>({
		engine: over,
		quill,
		doc,
		attachments,
		editor: () => undefined,
		preview: () => ({ refresh, focusPosition: () => {}, endFollow: () => {} }),
		onState: (state) => {
			for (const w of [...waiting])
				if (w.until(state)) {
					waiting.splice(waiting.indexOf(w), 1);
					w.resolve();
				}
		}
	});
	held.push({ ws, doc });
	const until = (pred: (s: WorkspaceState<PreviewSession>) => boolean): Promise<void> =>
		pred(ws.state)
			? Promise.resolve()
			: new Promise((resolve) => waiting.push({ until: pred, resolve }));
	return { ws, doc, until };
}

const missing = (state: WorkspaceState<PreviewSession>): boolean =>
	(state.session?.warnings ?? []).some((d) => d.code === 'image::missing');

describe.each([
	['a live session', engine],
	['a worker session', worker]
])('a workspace with an attachment store, over %s', (_, from) => {
	beforeEach(() => void (over = from));

	it('opens the session holding the bytes under each key the document names', async () => {
		const held = store(['a.png']);
		const { ws, until } = open(held, 'a.png');
		await until((s) => s.status === 'ready');
		expect(held.asked).toEqual(['a.png']);
		expect(missing(ws.state)).toBe(false);
	});

	it('attaches a key an edit names before it compiles the edit, and asks for it once', async () => {
		const held = store(['b.png']);
		const { ws, doc, until } = open(held);
		await until((s) => s.status === 'ready');
		quill.writer(doc).set('photo', { src: 'b.png' });
		ws.wrote(true);
		await ws.flush();
		await until((s) => s.session?.warnings !== undefined && !missing(s));
		expect(held.asked).toEqual(['b.png']);
		ws.wrote(true);
		await ws.flush();
		expect(held.asked).toEqual(['b.png']);
	});

	it('warns of a key the store holds none for', async () => {
		const { ws, until } = open(store([]), 'gone.png');
		await until((s) => s.status === 'ready');
		expect(missing(ws.state)).toBe(true);
	});

	it('asks again after the next edit for a key the store held none for', async () => {
		const keys: string[] = [];
		const late = store(keys);
		const { ws, until } = open(late, 'late.png');
		await until((s) => s.status === 'ready');
		expect(missing(ws.state)).toBe(true);
		await ws.flush();
		expect(late.asked).toEqual(['late.png']);
		keys.push('late.png');
		ws.wrote(true);
		await ws.flush();
		expect(late.asked).toEqual(['late.png', 'late.png']);
		expect(missing(ws.state)).toBe(false);
	});

	it('draws the page without a picture the store is slow over, and again once it comes', async () => {
		let answer!: (bytes: Uint8Array) => void;
		const slow: AttachmentStore = {
			async store() {
				throw new Error('nothing stores here');
			},
			get: () => new Promise((resolve) => (answer = resolve))
		};
		const painted: ChangeSet[] = [];
		const { ws, doc, until } = open(slow, undefined, (change) => painted.push(change));
		await until((s) => s.status === 'ready');
		quill.writer(doc).set('photo', { src: 'slow.png' });
		ws.wrote(true);
		await until(missing);
		painted.length = 0;

		answer(PNG);
		await ws.flush();
		expect(missing(ws.state)).toBe(false);
		expect(painted.some((change) => change.dirtyPages.length > 0)).toBe(true);
	});

	it('opens without a picture the store is slow over', async () => {
		let answer!: (bytes: Uint8Array) => void;
		const slow: AttachmentStore = {
			async store() {
				throw new Error('nothing stores here');
			},
			get: () => new Promise((resolve) => (answer = resolve))
		};
		const { ws, until } = open(slow, 'slow.png');
		await until((s) => s.status === 'ready');
		expect(missing(ws.state)).toBe(true);
		answer(PNG);
		await ws.flush();
		expect(missing(ws.state)).toBe(false);
	});
});
