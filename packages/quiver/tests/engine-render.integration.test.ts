/**
 * The one file that materializes a real core `Quill` from a quiver and renders it through a real
 * `Engine`; everywhere else `Quill.fromTree` is stubbed.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { init, Engine } from '@quillmark/wasm';
import { build, fromBuiltDir, fromDir } from '../src/node.js';
import { scratch } from './helpers/scratch.js';

const core = await init();

const RENDER_FIXTURE = fileURLToPath(new URL('./fixtures/render-quiver', import.meta.url));

// The workspace's reference quiver: `showcase@1.0.0`, a published-shape quill with a
// Typst package tree, an image asset, and five fonts its bundle carries; beside it
// `usaf_memo@0.0.0`, which a build leaves out as a draft.
const REFERENCE_QUIVER = fileURLToPath(new URL('../../../fixtures', import.meta.url));

describe('Engine.render against a quiver quill', () => {
	it('renders a fixture quill, and clones it on render — the same handle renders twice', async () => {
		const quiver = await fromDir(RENDER_FIXTURE);
		const engine = new Engine();

		const quill = await quiver.getQuill('memo@1.0.0');
		// The fixture declares `backend: typst`; the Engine routes on this.
		expect(quill.backendId).toBe('typst');

		const first = quill.seedDocument();
		try {
			const result = await engine.render(quill, first);
			expect(result.artifacts.length).toBeGreaterThan(0);
			expect(result.artifacts[0].bytes).toBeInstanceOf(Uint8Array);
		} finally {
			first.free();
		}

		// The Engine clones into backend memory and frees the clone — the source
		// `Quill` is untouched, so a second render with the same handle succeeds.
		expect(quill.backendId).toBe('typst');
		const second = quill.seedDocument();
		try {
			const result = await engine.render(quill, second);
			expect(result.artifacts.length).toBeGreaterThan(0);
			expect(result.artifacts[0].bytes.length).toBeGreaterThan(0);
		} finally {
			second.free();
		}
	});

	it('resolves the quill from a stored document and renders', async () => {
		const quiver = await fromDir(RENDER_FIXTURE);
		const engine = new Engine();

		// Authoring side: seed against a selector-resolved quill, store the markdown.
		const authored = await quiver.getQuill('memo');
		const seeded = authored.seedDocument();
		const stored = seeded.toMarkdown();
		seeded.free();

		// Loading side: the stored bytes are the only input. The document names its
		// quill, the quiver answers it — the consumer dispatches to no loader of its
		// own.
		const doc = core.Document.parse(stored);
		try {
			// A created document pins the series, `name@MAJOR.MINOR`, which resolves as a selector.
			const [major, minor] = authored.metadata.version.split('.');
			expect(doc.quillRef).toBe(`${authored.metadata.name}@${major}.${minor}`);
			const quill = await quiver.getQuill(doc.quillRef);
			// The per-canonical-ref cache answers with the authoring-side instance:
			// one materialization per document, however many consumers resolve.
			expect(quill).toBe(authored);

			const result = await engine.render(quill, doc);
			expect(result.artifacts.length).toBeGreaterThan(0);
			expect(result.artifacts[0].bytes.length).toBeGreaterThan(0);
		} finally {
			doc.free();
		}
	});
});

describe('the reference quill, source → build → fetch → render', () => {
	const temp = scratch('quiver-reference-');
	let packed: string;

	beforeAll(async () => {
		packed = join(await temp.dir(), 'packed');
		await build(REFERENCE_QUIVER, packed);
	});

	afterAll(() => temp.cleanup());

	it('packs the reference quiver and renders it back out of the artifact', async () => {
		const built = await fromBuiltDir(packed);
		// `usaf_memo` sits at `0.0.0`, under the draft floor, so a build leaves it out.
		expect((await fromDir(REFERENCE_QUIVER)).quillNames()).toEqual(['showcase', 'usaf_memo']);
		expect(built.quillNames()).toEqual(['showcase']);
		expect(built.resolve('showcase')).toBe('showcase@1.0.0');

		const quill = await built.getQuill('showcase');
		expect(quill.backendId).toBe('typst');

		// The fonts travel inside the quill's bundle. Typst substitutes for a missing
		// face rather than failing, so they are asserted here rather than left to the
		// render.
		const tree = quill.toTree();
		const fonts = [...tree.keys()].filter((p) => /\.(ttf|otf)$/i.test(p));
		expect(fonts.length).toBeGreaterThan(0);
		for (const path of fonts) expect(tree.get(path)!.length).toBeGreaterThan(0);

		const doc = quill.seedDocument();
		try {
			const result = await new Engine().render(quill, doc, { format: 'pdf' });
			expect(result.artifacts.length).toBeGreaterThan(0);
			expect(result.artifacts[0]!.bytes.length).toBeGreaterThan(0);
		} finally {
			doc.free();
		}
	});

	it('round-trips the tree byte for byte', async () => {
		const source = await (await fromDir(REFERENCE_QUIVER)).getQuill('showcase@1.0.0');
		const built = await (await fromBuiltDir(packed)).getQuill('showcase@1.0.0');

		const before = source.toTree();
		const after = built.toTree();
		expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
		for (const [path, bytes] of before)
			expect(Buffer.from(after.get(path)!).equals(bytes), path).toBe(true);
	});
});
