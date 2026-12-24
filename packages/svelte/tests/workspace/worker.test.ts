// The workspace over a session that answers later than it is asked, as a `WorkerEngine`'s does.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Engine, type Document, type WorkerSession } from '@quillmark/wasm';
import {
	createWorkspace,
	type Workspace,
	type WorkspaceEngine,
	type WorkspaceState
} from '$lib/workspace';
import type { ReviewProjection } from '$lib/visual';
import { TRAPPED } from '$lib/workspace/trap.js';
import { pagesOf, pagesQuill, setPages } from './_quill.js';
import { inWorker } from '../helpers/session.js';

const LIMIT = 9;
const quill = pagesQuill(LIMIT);
const engine = new Engine();
let held: { ws: Workspace<WorkerSession>; doc: Document } | undefined;
afterEach(async () => {
	await held?.ws.dispose();
	held?.doc.free();
	held = undefined;
});

async function open(project?: (target: Document) => ReviewProjection) {
	const live = await engine.open(quill, quill.seedDocument());
	const free = vi.spyOn(live, 'free');
	const worker = inWorker(live);
	const over: WorkspaceEngine<WorkerSession> = {
		supportedFormats: (q) => engine.supportedFormats(q),
		open: async () => worker.session
	};
	const doc = quill.seedDocument();
	const preview = { refresh: vi.fn(), followEdit: vi.fn() };
	const states: WorkspaceState<WorkerSession>[] = [];
	const ws = createWorkspace({
		engine: over,
		quill,
		doc,
		editor: () => ({ setCaret: vi.fn(), ...(project && { projectReview: project }) }),
		preview: () => preview,
		onState: (state) => states.push(state)
	});
	held = { ws, doc };
	await ws.flush();
	const edit = (pages: number) => {
		setPages(quill, doc, pages);
		ws.wrote(true);
	};
	return { ws, doc, live, free, preview, states, edit, ...worker };
}

describe('a compile in a Worker', () => {
	it('takes the edits made while it runs in one more compile, of the last of them', async () => {
		const { ws, edit, turn, waiting, preview } = await open();
		edit(2);
		edit(3);
		edit(4);
		expect(waiting()).toEqual(['update']);
		expect(preview.refresh).not.toHaveBeenCalled();
		const current = ws.flush();
		await turn();
		expect(waiting()).toEqual(['update']);
		await turn();
		await current;
		expect(waiting()).toEqual([]);
		expect(preview.refresh.mock.calls.map(([change]) => change.pageCount)).toEqual([2, 4]);
		expect(ws.state.session?.pageCount).toBe(4);
	});

	it('is refused as a live one is, the page standing, and the next edit recovers', async () => {
		const { ws, edit, turn, preview } = await open();
		edit(LIMIT + 1);
		await turn();
		expect(ws.state.status).toBe('refused');
		expect(preview.refresh).not.toHaveBeenCalled();
		edit(2);
		await turn();
		expect(ws.state.status).toBe('ready');
		expect(preview.refresh).toHaveBeenCalledOnce();
	});

	it('that lands after a dispose moves nothing', async () => {
		const { ws, edit, turn, preview, states, free } = await open();
		edit(2);
		await ws.dispose();
		const after = states.length;
		await turn();
		expect(preview.refresh).not.toHaveBeenCalled();
		expect(states).toHaveLength(after);
		expect(free).toHaveBeenCalledOnce();
	});

	it('that traps ends the session, and the edits waiting on it compile nothing', async () => {
		const { ws, live, edit, turn, waiting } = await open();
		live.update = () => {
			throw Object.assign(new Error('trapped'), {
				diagnostics: [{ severity: 'error', code: TRAPPED, message: 'trapped' }]
			});
		};
		vi.spyOn(console, 'error').mockImplementation(() => {});
		edit(2);
		edit(3);
		await turn();
		expect(ws.state.status).toBe('trapped');
		expect(ws.state.session).toBeUndefined();
		expect(waiting()).toEqual([]);
	});
});

describe('a review over a Worker', () => {
	const proposing = (pages: number) => (target: Document) => {
		setPages(quill, target, pages);
		return { ids: ['proposal'], toProjection: (at: never) => at, toLive: (at: never) => at };
	};
	const drawn = { open: ['proposal'], outdated: [], undrawn: [] };

	it('is what the preview shows, and a file is still the document', async () => {
		const { ws, edit, turn, waiting, preview } = await open(proposing(5));
		ws.editor.onReviewDrawn(drawn);
		await turn();
		expect(ws.state.review).toBe('shown');
		expect(preview.refresh.mock.lastCall?.[0].pageCount).toBe(5);

		const file = ws.render('pdf');
		await vi.waitFor(() => expect(waiting()).toEqual(['update']));
		await turn();
		expect(waiting()).toEqual(['render']);
		// An edit made while the file renders waits for it, or the file would be another document.
		edit(2);
		expect(waiting()).toEqual(['render']);
		await turn();
		expect(pagesOf((await file)!.bytes)).toBe(1);
		await turn();
		expect(ws.state.review).toBe('shown');
		expect(ws.state.session?.pageCount).toBe(5);
	});

	it('falls back to the document where the projection does not compile', async () => {
		const { ws, turn } = await open(proposing(LIMIT + 1));
		ws.editor.onReviewDrawn(drawn);
		await turn();
		await turn();
		expect(ws.state.review).toBe('failed');
		expect(ws.state.status).toBe('ready');
	});
});
