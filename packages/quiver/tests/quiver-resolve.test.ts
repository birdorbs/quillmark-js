import { describe, it, expect, afterEach } from 'vitest';
import { fromDir } from '../src/node.js';
import { createQuiver, type Quiver } from '../src/quiver.js';
import { mockQuillLoad } from './helpers/mock-engine.js';
import { SAMPLE_FIXTURE } from './helpers/fixtures.js';
import { coded } from './helpers/coded.js';

// ─── resolve ──────────────────────────────────────────────────────────────────

describe('Quiver.resolve', () => {
	it.each([
		['memo', 'memo@1.1.0'],
		['memo@1.0', 'memo@1.0.0'],
		['memo@1.0.0', 'memo@1.0.0'],
		['sample.memo@1.0', 'memo@1.0.0'],
		// A collection prefix is read past, whatever it names.
		['other.memo', 'memo@1.1.0']
	])('resolves %s to %s', async (ref, want) => {
		const quiver = await fromDir(SAMPLE_FIXTURE);
		expect(quiver.resolve(ref)).toBe(want);
	});

	it('"memo@1" → invalid_ref, though the quiver holds 1.y.z', async () => {
		const quiver = await fromDir(SAMPLE_FIXTURE);
		expect(() => quiver.resolve('memo@1')).toThrow(coded('invalid_ref'));
		await expect(quiver.getQuill('memo@1')).rejects.toThrow(coded('invalid_ref'));
	});

	it('lists no version of a quill it does not hold', async () => {
		expect((await fromDir(SAMPLE_FIXTURE)).versionsOf('nonexistent')).toEqual([]);
	});

	it('"memo@2.0.0" (not present) → quill_not_found', async () => {
		const quiver = await fromDir(SAMPLE_FIXTURE);
		expect(() => quiver.resolve('memo@2.0.0')).toThrow(coded('quill_not_found'));
	});
});

// ─── getQuill ─────────────────────────────────────────────────────────────────

describe('Quiver.getQuill', () => {
	// `getQuill` builds quills via the engine-free `Quill.fromTree`; stub it so
	// these tests don't depend on the real WASM validator.
	let stub: ReturnType<typeof mockQuillLoad> | undefined;
	afterEach(() => {
		stub?.restore();
		stub = undefined;
	});

	it('loads the version asked for', async () => {
		const quiver = await fromDir(SAMPLE_FIXTURE);
		stub = mockQuillLoad();
		for (const version of ['1.0.0', '1.1.0']) {
			await quiver.getQuill(`memo@${version}`);
			const plate = stub.calls.at(-1)!.get('template.typ')!;
			expect(new TextDecoder().decode(plate)).toContain(version);
		}
	});

	it('selector ref resolves and returns a quill', async () => {
		const quiver = await fromDir(SAMPLE_FIXTURE);
		stub = mockQuillLoad();

		const a = await quiver.getQuill('memo');
		const b = await quiver.getQuill('memo@1.1.0');

		// Both resolve to memo@1.1.0 → identical cached instance.
		expect(a).toBe(b);
	});

	it('concurrent calls for same ref coalesce into one Quill.fromTree call', async () => {
		const quiver = await fromDir(SAMPLE_FIXTURE);
		stub = mockQuillLoad();

		const [a, b] = await Promise.all([
			quiver.getQuill('memo@1.0.0'),
			quiver.getQuill('memo@1.0.0')
		]);

		expect(a).toBe(b);
		expect(stub.calls).toHaveLength(1);
	});
});

// ─── the counting loader ──────────────────────────────────────────────────────

/** Builds a Quiver wired to a counting loader. Lets us assert tree-fetch counts. */
function makeCountingQuiver(opts: { catalog: Map<string, string[]> }): {
	quiver: Quiver;
	loaderCalls: () => number;
} {
	let calls = 0;
	const loader = {
		async load(_name: string, _version: string) {
			calls++;
			return new Map<string, Uint8Array>([
				['Quill.yaml', new TextEncoder().encode('name: stub\n')]
			]);
		}
	};
	const quiver = createQuiver(opts.catalog, loader);
	return { quiver, loaderCalls: () => calls };
}

// ─── quill cache lifecycle ───────────────────────────────────────────────────

describe('Quiver quill cache lifecycle', () => {
	// The quill cache is keyed by ref (not engine): `Quill.fromTree` is engine-free,
	// so one quill per ref is shared. It is the one cache — a tree is held only for
	// the length of the materialization that consumes it.
	let stub: ReturnType<typeof mockQuillLoad> | undefined;
	afterEach(() => {
		stub?.restore();
		stub = undefined;
	});

	it('repeated getQuill returns the same instance, fetched and built once', async () => {
		const { quiver, loaderCalls } = makeCountingQuiver({
			catalog: new Map([['memo', ['1.0.0']]])
		});
		stub = mockQuillLoad();

		const a = await quiver.getQuill('memo@1.0.0');
		const b = await quiver.getQuill('memo@1.0.0');

		expect(b).toBe(a);
		expect(loaderCalls()).toBe(1);
		expect(stub.calls).toHaveLength(1);
	});

	it('a retry after Quill.fromTree throws refetches the tree', async () => {
		const { quiver, loaderCalls } = makeCountingQuiver({
			catalog: new Map([['memo', ['1.0.0']]])
		});
		stub = mockQuillLoad();
		let fromTreeCalls = 0;
		stub.spy.mockImplementation(() => {
			fromTreeCalls++;
			if (fromTreeCalls === 1) throw new Error('boom');
			return { seedDocument: () => ({}) } as unknown as never;
		});

		await expect(quiver.getQuill('memo@1.0.0')).rejects.toThrow('boom');

		const quill = await quiver.getQuill('memo@1.0.0');
		expect(quill).toBeDefined();
		// The tree goes with the failed materialization: a broken quill is not a
		// path worth a second cache to spare a round-trip on.
		expect(loaderCalls()).toBe(2);
		expect(fromTreeCalls).toBe(2);
	});
});
