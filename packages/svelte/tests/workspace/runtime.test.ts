// The runtime over a real engine: each open's loader a function the test resolves when it
// chooses, each surface a plain object, and the host's unmount a promise the test settles.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Document } from '@quillmark/wasm';
import { createRuntime, type Loaded, type Runtime, type Workspace } from '$lib/workspace';
import { latch, unlatch } from '$lib/workspace/trap.js';
import { quillFromYaml } from '../helpers/fixtures.js';

const quill = quillFromYaml(`quill:
  name: plain
  version: 1.0.0
  backend: typst
  description: One field.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      title:
        type: text
`);

const quills = { getQuill: vi.fn(async () => quill) };

const surfaces = {
	editor: () => undefined,
	preview: () => undefined
};

const freed = (doc: Document): boolean => {
	try {
		doc.toMarkdown();
		return false;
	} catch {
		return true;
	}
};

function titled(title: string): Document {
	const doc = quill.seedDocument();
	quill.writer(doc).set('title', title);
	return doc;
}

/** A load the test resolves, and a wait for the runtime to have run it. */
function deferred() {
	let resolve!: (loaded: Loaded) => void;
	let reject!: (err: unknown) => void;
	const loaded = new Promise<Loaded>((yes, no) => ((resolve = yes), (reject = no)));
	const load = vi.fn(() => loaded);
	const ran = () => vi.waitFor(() => expect(load).toHaveBeenCalled());
	return { load, ran, resolve, reject };
}

let held: Runtime[] = [];
afterEach(async () => {
	for (const rt of held) await rt.dispose();
	held = [];
	unlatch();
});

function runtime(over: Partial<Parameters<typeof createRuntime>[0]> = {}) {
	const seen: (Workspace | undefined)[] = [];
	const rt = createRuntime({ quills, onWorkspace: (ws) => seen.push(ws), ...over });
	held.push(rt);
	return { rt, seen };
}

const settled = (ws: Workspace) => vi.waitFor(() => expect(ws.state.status).not.toBe('opening'));

describe('the boot', () => {
	it('stands the core, borrows quills, and builds one engine on first read', async () => {
		const { rt } = runtime();
		await expect(rt.core).resolves.toBeDefined();
		expect(await rt.quill('plain@1.0.0')).toBe(quill);
		expect(quills.getQuill).toHaveBeenCalledWith('plain@1.0.0');
		expect(rt.engine).toBe(rt.engine);
		await expect(rt.engine).resolves.toBeDefined();
	});

	it('refuses the open and reads no faces where the fonts do not load', async () => {
		const { rt } = runtime({ fonts: Promise.reject(new Error('no fonts')) });
		await expect(rt.engine).rejects.toThrow('no fonts');
		expect(await rt.fontFaces(quill)).toEqual([]);
		expect(await rt.open(() => ({ quill, doc: titled('a') }), surfaces)).toBe('opened');
		await settled(rt.workspace!);
		expect(rt.workspace!.state.status).toBe('refused');
	});
});

describe('the open', () => {
	it('mounts a workspace over what the loader returns', async () => {
		const { rt, seen } = runtime();
		const doc = titled('a');
		expect(await rt.open(() => ({ quill, doc }), surfaces)).toBe('opened');
		expect(seen).toEqual([rt.workspace]);
		expect(rt.workspace!.doc).toBe(doc);
		await settled(rt.workspace!);
		expect(rt.workspace!.state.status).toBe('ready');
	});

	it('frees the document of a load a later open supersedes', async () => {
		const { rt, seen } = runtime();
		const slow = deferred();
		const first = rt.open(slow.load, surfaces);
		await slow.ran();
		const later = titled('b');
		expect(await rt.open(() => ({ quill, doc: later }), surfaces)).toBe('opened');
		const lost = titled('a');
		slow.resolve({ quill, doc: lost });
		expect(await first).toBe('superseded');
		expect(freed(lost)).toBe(true);
		expect(seen).toHaveLength(1);
		expect(rt.workspace!.doc).toBe(later);
	});

	it('frees the document of a load a close supersedes', async () => {
		const { rt } = runtime();
		const slow = deferred();
		const opening = rt.open(slow.load, surfaces);
		await slow.ran();
		await rt.close();
		const lost = titled('a');
		slow.resolve({ quill, doc: lost });
		expect(await opening).toBe('superseded');
		expect(freed(lost)).toBe(true);
		expect(rt.workspace).toBeUndefined();
	});

	it('keeps the workspace for a document equal to the one it holds', async () => {
		const { rt, seen } = runtime();
		const doc = titled('a');
		await rt.open(() => ({ quill, doc }), surfaces);
		const kept = rt.workspace;

		const echo = doc.clone();
		expect(await rt.open(() => ({ quill, doc: echo }), surfaces)).toBe('kept');
		expect(freed(echo)).toBe(true);
		expect(freed(doc)).toBe(false);
		expect(rt.workspace).toBe(kept);
		expect(seen).toHaveLength(1);

		expect(await rt.open(() => ({ quill, doc: titled('b') }), surfaces)).toBe('opened');
		expect(rt.workspace).not.toBe(kept);
	});

	it('hands over the new workspace before the old one goes, and frees under it after', async () => {
		let unmount!: () => void;
		const gone = new Promise<void>((resolve) => (unmount = resolve));
		const unmounted = vi.fn(() => gone);
		const { rt, seen } = runtime({ unmounted });
		const old = titled('a');
		await rt.open(() => ({ quill, doc: old }), surfaces);
		const was = rt.workspace!;
		await settled(was);
		const session = was.state.session!;
		session.free = vi.fn(session.free.bind(session));

		const opening = rt.open(() => ({ quill, doc: titled('b') }), surfaces);
		await vi.waitFor(() => expect(unmounted).toHaveBeenCalled());
		expect(seen.at(-1)).toBe(rt.workspace);
		expect(rt.workspace).not.toBe(was);
		expect(was.state.session).toBeUndefined();
		expect(session.free).not.toHaveBeenCalled();
		expect(freed(old)).toBe(false);

		unmount();
		expect(await opening).toBe('opened');
		expect(session.free).toHaveBeenCalledOnce();
		expect(freed(old)).toBe(true);
	});

	it("frees through the loader's own free where it hands one, in every path", async () => {
		const { rt } = runtime();
		const freeing = (doc: Document) => vi.fn(() => doc.free());

		const replaced = titled('a');
		const first = freeing(replaced);
		await rt.open(() => ({ quill, doc: replaced, free: first }), surfaces);

		const echo = replaced.clone();
		const kept = freeing(echo);
		expect(await rt.open(() => ({ quill, doc: echo, free: kept }), surfaces)).toBe('kept');
		expect(kept).toHaveBeenCalledOnce();

		const slow = deferred();
		const lost = rt.open(slow.load, surfaces);
		await slow.ran();
		const next = titled('b');
		const closing = freeing(next);
		expect(await rt.open(() => ({ quill, doc: next, free: closing }), surfaces)).toBe('opened');
		expect(first).toHaveBeenCalledOnce();
		const late = titled('c');
		const superseded = freeing(late);
		slow.resolve({ quill, doc: late, free: superseded });
		expect(await lost).toBe('superseded');
		expect(superseded).toHaveBeenCalledOnce();

		await rt.close();
		expect(closing).toHaveBeenCalledOnce();
		for (const doc of [replaced, echo, next, late]) expect(freed(doc)).toBe(true);
	});

	it("rejects with a loader's error and leaves the current workspace standing", async () => {
		const { rt } = runtime();
		await rt.open(() => ({ quill, doc: titled('a') }), surfaces);
		const standing = rt.workspace;
		const boom = new Error('no such document');
		await expect(
			rt.open(() => {
				throw boom;
			}, surfaces)
		).rejects.toBe(boom);
		expect(rt.workspace).toBe(standing);

		const slow = deferred();
		const lost = rt.open(slow.load, surfaces);
		await slow.ran();
		await rt.open(() => ({ quill, doc: titled('b') }), surfaces);
		slow.reject(boom);
		expect(await lost).toBe('superseded');
	});

	it('yields a trapped workspace under a tripped latch', async () => {
		const { rt } = runtime();
		latch();
		expect(await rt.open(() => ({ quill, doc: titled('a') }), surfaces)).toBe('opened');
		expect(rt.workspace!.state.status).toBe('trapped');
	});
});

describe('the close', () => {
	it('drops the workspace and frees its document', async () => {
		const { rt, seen } = runtime();
		const doc = titled('a');
		await rt.open(() => ({ quill, doc }), surfaces);
		await rt.close();
		expect(rt.workspace).toBeUndefined();
		expect(seen.at(-1)).toBeUndefined();
		expect(freed(doc)).toBe(true);
	});

	it('on dispose, refuses every open after without running its load', async () => {
		const { rt } = runtime();
		const doc = titled('a');
		await rt.open(() => ({ quill, doc }), surfaces);
		await rt.dispose();
		expect(freed(doc)).toBe(true);
		const load = vi.fn(() => ({ quill, doc: titled('b') }));
		expect(await rt.open(load, surfaces)).toBe('superseded');
		expect(load).not.toHaveBeenCalled();
	});
});
