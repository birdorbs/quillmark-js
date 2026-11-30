// The workspace over a real engine, with each surface a plain object carrying the verbs the
// workspace calls. The quill's plate refuses a page count over its limit, so one document is
// either compiled or refused by a single field write.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Engine, type Diagnostic, type Document, type LiveSession } from '@quillmark/wasm';
import {
	createWorkspace,
	type WorkspaceOptions,
	type WorkspaceState,
	type Workspace
} from '$lib/workspace';
import type { EditorError } from '$lib/core';
import { core } from '../helpers/fixtures.js';

const LIMIT = 50;
const bytes = (s: string): Uint8Array => new Uint8Array(new TextEncoder().encode(s));
const quill = core.Quill.fromTree(
	new Map([
		[
			'Quill.yaml',
			bytes(`quill:
  name: limited
  version: 1.0.0
  backend: typst
  description: A page count the plate refuses past its limit.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      pages:
        type: integer
        default: 1
`)
		],
		[
			'plate.typ',
			bytes(`#import "@local/quillmark-helper:0.2.0" as qm
#set page(width: 200pt, height: 200pt)
#if qm.data.at("pages", default: 1) > ${LIMIT} { panic("past the limit") }
#qm.data.at("pages", default: 1)
`)
		]
	])
);

const engine = new Engine();
const prose = { source: 'prose' } as const;
const field = { source: 'field' } as const;
const structure = { source: 'structure' } as const;

let held: { ws: Workspace; doc: Document }[] = [];
afterEach(async () => {
	vi.useRealTimers();
	for (const { ws, doc } of held) {
		await ws.dispose();
		doc.free();
	}
	held = [];
});

function setPages(doc: Document, pages: number): void {
	quill.writer(doc).set('pages', pages);
}

/** The sessions the engine handed out, each with its `free` watched. `read` runs once the engine
 *  has compiled the document and before the open resolves. */
function watchedEngine(read?: (doc: Document) => void): { engine: Engine; opened: LiveSession[] } {
	const opened: LiveSession[] = [];
	const watched = {
		supportedFormats: (q: typeof quill) => engine.supportedFormats(q),
		open: async (q: typeof quill, d: Document) => {
			const session = await engine.open(q, d);
			read?.(d);
			session.free = vi.fn(session.free.bind(session));
			opened.push(session);
			return session;
		}
	} as unknown as Engine;
	return { engine: watched, opened };
}

function surfaces() {
	return {
		editor: { setCaret: vi.fn() },
		preview: { refresh: vi.fn(), focusPosition: vi.fn(), endFollow: vi.fn() }
	};
}

/** A workspace over a fresh seed, its surfaces mounted, and a way to wait for a state. */
function open(over: Partial<WorkspaceOptions> = {}, seed?: (doc: Document) => void) {
	const doc = quill.seedDocument();
	seed?.(doc);
	const s = surfaces();
	const waiting: { until: (state: WorkspaceState) => boolean; resolve: () => void }[] = [];
	const states: WorkspaceState[] = [];
	const ws = createWorkspace({
		engine,
		quill,
		doc,
		editor: () => s.editor,
		preview: () => s.preview,
		...over,
		onState: (state) => {
			states.push(state);
			for (const w of [...waiting])
				if (w.until(state)) {
					waiting.splice(waiting.indexOf(w), 1);
					w.resolve();
				}
		}
	});
	held.push({ ws, doc });
	const until = (pred: (state: WorkspaceState) => boolean): Promise<void> =>
		pred(ws.state)
			? Promise.resolve()
			: new Promise((resolve) => waiting.push({ until: pred, resolve }));
	const settled = () => until((state) => state.status !== 'opening');
	return { ws, doc, states, until, settled, ...s };
}

describe('the open', () => {
	it('starts behind the editor and lands a session', async () => {
		const { ws, settled } = open();
		expect(ws.state.status).toBe('opening');
		expect(ws.state.session).toBeUndefined();
		await settled();
		expect(ws.state.status).toBe('ready');
		expect(ws.state.session).toBeDefined();
		expect(ws.state.formats).toContain('pdf');
	});

	it('compiles an edit that landed while the open was in flight', async () => {
		const watched = watchedEngine((doc) => {
			setPages(doc, LIMIT + 1);
			ws.editor.onChange(structure);
		});
		const { ws, settled, preview } = open({ engine: watched.engine });
		await settled();
		expect(ws.state.status).toBe('refused');
		expect(ws.state.session).toBeDefined();
		expect(preview.refresh).not.toHaveBeenCalled();
	});

	it('leaves no session after a refused open, and the next edit opens again', async () => {
		const { ws, doc, settled, until } = open({}, (doc) => setPages(doc, LIMIT + 1));
		await settled();
		expect(ws.state.status).toBe('refused');
		expect(ws.state.session).toBeUndefined();
		expect(ws.state.refused.length).toBeGreaterThan(0);
		expect(ws.state.diagnostics).toEqual(expect.arrayContaining(ws.state.refused));

		setPages(doc, 1);
		ws.editor.onChange(field);
		await until((state) => state.session !== undefined);
		expect(ws.state.status).toBe('ready');
		expect(ws.state.refused).toEqual([]);
	});

	it('frees what an open lands after a dispose', async () => {
		const watched = watchedEngine();
		const { ws } = open({ engine: watched.engine });
		await ws.dispose();
		await vi.waitFor(() => expect(watched.opened).toHaveLength(1));
		expect(watched.opened[0]!.free).toHaveBeenCalledOnce();
		expect(ws.state.session).toBeUndefined();
	});
});

describe('the recompile', () => {
	it('compiles a structure edit at once and debounces prose and field edits', async () => {
		const { ws, settled, preview } = open({ debounce: 120 });
		await settled();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

		ws.editor.onChange(structure);
		expect(preview.refresh).toHaveBeenCalledOnce();

		ws.editor.onChange(prose);
		ws.editor.onChange(field);
		vi.advanceTimersByTime(119);
		expect(preview.refresh).toHaveBeenCalledOnce();
		vi.advanceTimersByTime(1);
		expect(preview.refresh).toHaveBeenCalledTimes(2);
	});

	it('takes the debounce as an option', async () => {
		const { ws, settled, preview } = open({ debounce: 10 });
		await settled();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		ws.editor.onChange(prose);
		vi.advanceTimersByTime(10);
		expect(preview.refresh).toHaveBeenCalledOnce();
	});

	it('keeps the last good compile when one is refused, and recovers on the next', async () => {
		const { ws, doc, settled, preview } = open();
		await settled();
		const session = ws.state.session;

		setPages(doc, LIMIT + 1);
		ws.editor.onChange(structure);
		expect(ws.state.status).toBe('refused');
		expect(ws.state.session).toBe(session);
		expect(preview.refresh).not.toHaveBeenCalled();

		setPages(doc, 2);
		await ws.recompile();
		expect(ws.state.status).toBe('ready');
		expect(ws.state.refused).toEqual([]);
		expect(preview.refresh).toHaveBeenCalledOnce();
	});
});

describe('the diagnostics', () => {
	const note: Diagnostic = { severity: 'warning', message: 'the host says so', path: 'main.pages' };

	it("merges the host's own once each, re-read at every compile", async () => {
		let extra: Diagnostic[] = [note, { ...note }];
		const { ws, settled } = open({ diagnostics: () => extra });
		await settled();
		expect(ws.state.diagnostics.filter((d) => d.message === note.message)).toHaveLength(1);

		extra = [];
		await ws.recompile();
		expect(ws.state.diagnostics.filter((d) => d.message === note.message)).toHaveLength(0);
	});

	it("carries the schema's verdict", async () => {
		const { ws, doc, settled } = open();
		await settled();
		doc.unchecked.storeField('pages', 'many');
		await ws.recompile();
		expect(ws.state.diagnostics).toEqual(expect.arrayContaining(quill.validate(doc)));
		expect(quill.validate(doc).length).toBeGreaterThan(0);
	});
});

describe('the caret bridge', () => {
	it('lands a pick in the editor and follows the caret in the preview', async () => {
		const { ws, settled, editor, preview } = open();
		await settled();
		const at = { field: 'main.pages' };
		ws.preview.onPick(at);
		expect(editor.setCaret).toHaveBeenCalledWith(at);
		const place = { field: 'main.pages', pos: 0 };
		ws.editor.onCaretMove(place);
		expect(preview.focusPosition).toHaveBeenCalledWith(place);
		ws.editor.onActiveLeafChange({ field: 'main.pages', cardId: 'main' });
		expect(preview.endFollow).toHaveBeenCalledOnce();
	});

	it('crosses nothing while a surface is unmounted', async () => {
		const { ws, settled } = open({ editor: () => undefined, preview: () => undefined });
		await settled();
		expect(() => {
			ws.preview.onPick({ field: 'main.pages' });
			ws.editor.onCaretMove({ field: 'main.pages', pos: 0 });
			ws.editor.onActiveLeafChange();
		}).not.toThrow();
	});
});

describe('a paint failure', () => {
	const failed: EditorError = { code: 'paint-failed', severity: 'error', message: 'no page' };

	it('stands until the next edit', async () => {
		const { ws, settled } = open();
		await settled();
		ws.preview.onError(failed);
		expect(ws.state.status).toBe('paint-failed');
		ws.editor.onChange(structure);
		expect(ws.state.status).toBe('ready');
	});

	it('is the only report that moves the state', async () => {
		const { ws, settled } = open();
		await settled();
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		ws.preview.onError({ code: 'rebind-ignored', severity: 'dev', message: 'swapped' });
		expect(ws.state.status).toBe('ready');
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
	});
});

describe('the file', () => {
	it('waits on the open in flight', async () => {
		const { ws } = open();
		const file = await ws.render('pdf');
		expect(file?.mimeType).toBe('application/pdf');
		expect(file?.bytes.length).toBeGreaterThan(0);
	});

	it('compiles a pending edit first, and refuses a document that does not compile', async () => {
		const { ws, doc, settled, preview } = open();
		await settled();
		setPages(doc, LIMIT + 1);
		ws.editor.onChange(prose);
		expect(await ws.render('pdf')).toBeUndefined();
		expect(ws.state.status).toBe('refused');

		setPages(doc, 3);
		ws.editor.onChange(prose);
		expect(await ws.render('pdf')).toBeDefined();
		expect(preview.refresh).toHaveBeenCalledOnce();
	});

	it('is nothing once disposed', async () => {
		const { ws, settled } = open();
		await settled();
		await ws.dispose();
		expect(await ws.render('pdf')).toBeUndefined();
	});
});

describe('the teardown', () => {
	it('drops the session, waits on the surfaces, then frees what it opened alone', async () => {
		const watched = watchedEngine();
		const { ws, doc, settled, states, preview } = open({ engine: watched.engine });
		await settled();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		ws.editor.onChange(prose);

		let unmount!: () => void;
		const unmounted = new Promise<void>((resolve) => (unmount = resolve));
		const disposing = ws.dispose(() => unmounted);
		expect(states.at(-1)?.session).toBeUndefined();
		await Promise.resolve();
		expect(watched.opened[0]!.free).not.toHaveBeenCalled();
		unmount();
		await disposing;
		expect(watched.opened[0]!.free).toHaveBeenCalledOnce();

		vi.advanceTimersByTime(1000);
		expect(preview.refresh).not.toHaveBeenCalled();
		expect(() => doc.toMarkdown()).not.toThrow();
		expect(() => quill.seedDocument().free()).not.toThrow();
	});

	it('ignores every call after it', async () => {
		const { ws, settled, editor, preview, states } = open();
		await settled();
		await ws.dispose();
		const seen = states.length;
		ws.editor.onChange(structure);
		ws.editor.onCaretMove({ field: 'main.pages', pos: 0 });
		ws.preview.onPick({ field: 'main.pages' });
		ws.preview.onError({ code: 'paint-failed', severity: 'error', message: 'no page' });
		await ws.recompile();
		await ws.dispose();
		expect(states).toHaveLength(seen);
		expect(editor.setCaret).not.toHaveBeenCalled();
		expect(preview.refresh).not.toHaveBeenCalled();
		expect(preview.focusPosition).not.toHaveBeenCalled();
	});
});
