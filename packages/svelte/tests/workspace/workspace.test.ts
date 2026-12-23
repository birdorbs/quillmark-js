// The workspace over a real engine, with each surface a plain object carrying the verbs the
// workspace calls. The quill's plate prints as many pages as its field says and refuses a count
// over its limit, so one field write says which document a session compiled, or refuses it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Engine, type Diagnostic, type Document, type LiveSession } from '@quillmark/wasm';
import {
	createWorkspace,
	type WorkspaceOptions,
	type WorkspaceState,
	type Workspace
} from '$lib/workspace';
import { TRAPPED } from '$lib/workspace/trap.js';
import type { DocPath, EditorError, Landing } from '$lib/core';
import type { ReviewDrawn, ReviewProjection } from '$lib/visual';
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
#let n = qm.data.at("pages", default: 1)
#if n > ${LIMIT} { panic("past the limit") }
#for i in range(n) {
  if i > 0 { pagebreak() }
  [#(i + 1)]
}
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

/** What the engine throws when its render build traps. */
const trapError = (): Error =>
	Object.assign(new Error('trapped'), {
		diagnostics: [{ severity: 'error', code: TRAPPED, message: 'trapped' }]
	});

/** A trap past the preview's paint, as its `onError` reports one. */
const paintTrap = (): EditorError => ({
	code: 'paint-failed',
	severity: 'error',
	message: 'trapped',
	cause: trapError()
});

/** The sessions' page counts are the documents' `pages`, so a PDF's page tree says which
 *  document it is. */
const pagesOf = (pdf: Uint8Array): number =>
	Number(/\/Count (\d+)/.exec(new TextDecoder('latin1').decode(pdf))?.[1]);

const drawn = (...open: string[]): ReviewDrawn => ({ open, outdated: [], undrawn: [] });

/** A review that writes `pages` into the copy, as one open proposal. */
function proposing(pages: number, map: Partial<ReviewProjection> = {}) {
	return (target: Document): ReviewProjection => {
		setPages(target, pages);
		return { ids: ['proposal'], toProjection: (at) => at, toLive: (at) => at, ...map };
	};
}

function surfaces(project?: (target: Document) => ReviewProjection) {
	return {
		editor: {
			setCaret: vi.fn(),
			revealReview: vi.fn(),
			...(project && { projectReview: vi.fn(project) })
		},
		preview: {
			refresh: vi.fn(),
			focusPosition: vi.fn(),
			followField: vi.fn(),
			endFollow: vi.fn(),
			markField: vi.fn()
		}
	};
}

/** A workspace over a fresh seed, its surfaces mounted, and a way to wait for a state. */
function open(
	over: Partial<WorkspaceOptions> = {},
	seed?: (doc: Document) => void,
	project?: (target: Document) => ReviewProjection
) {
	const doc = quill.seedDocument();
	seed?.(doc);
	const s = surfaces(project);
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

	it('waits for the next edit after an open refused under an open review', async () => {
		let opens = 0;
		const counted = {
			supportedFormats: (q: typeof quill) => engine.supportedFormats(q),
			// Past a handful, the open never lands, so a loop of opens stalls rather than hangs.
			open: (q: typeof quill, d: Document) =>
				++opens > 5 ? new Promise<never>(() => {}) : engine.open(q, d)
		} as unknown as Engine;
		const { ws, doc, settled, until } = open(
			{ engine: counted },
			(doc) => setPages(doc, LIMIT + 1),
			proposing(3)
		);
		ws.editor.onReviewDrawn(drawn('proposal'));
		await settled();
		const refusedAfter = opens;
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(opens).toBe(refusedAfter);
		expect(opens).toBeLessThan(3);
		expect(ws.state.status).toBe('refused');

		setPages(doc, 1);
		ws.editor.onChange(structure);
		await until((state) => state.session !== undefined);
		expect(ws.state.review).toBe('shown');
		expect(ws.state.session?.pageCount).toBe(3);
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

describe('the handles', () => {
	it('are the ones it was handed, for the editor to mount over', () => {
		const { ws, doc } = open();
		expect(ws.doc).toBe(doc);
		expect(ws.quill).toBe(quill);
	});
});

describe('the recompile', () => {
	it('compiles a structure edit at once and debounces prose and field edits', async () => {
		const { ws, settled, preview } = open();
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
		ws.wrote(true);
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
		ws.wrote(true);
		expect(ws.state.diagnostics.filter((d) => d.message === note.message)).toHaveLength(0);
	});

	it("carries the schema's verdict", async () => {
		const { ws, doc, settled } = open();
		await settled();
		doc.unchecked.storeField('pages', 'many');
		ws.wrote(true);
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

	it('leaves the page still while a click on it lands in the editor', async () => {
		const { ws, settled, editor, preview } = open();
		await settled();
		let landed!: () => void;
		editor.setCaret.mockReturnValue(new Promise<void>((resolve) => (landed = resolve)));
		const report = (): void => {
			ws.editor.onActiveLeafChange({ field: 'main.pages', cardId: 'main' });
			ws.editor.onCaretMove({ field: 'main.pages', pos: 0 });
		};
		ws.preview.onPick({ field: 'main.pages' });
		report();
		expect(preview.followField).not.toHaveBeenCalled();
		expect(preview.focusPosition).not.toHaveBeenCalled();
		landed();
		await new Promise((resolve) => setTimeout(resolve));
		report();
		expect(preview.followField).toHaveBeenCalledOnce();
		expect(preview.focusPosition).toHaveBeenCalledOnce();
	});

	it('follows an entered field at once and a changed one at its recompile', async () => {
		const { ws, settled, preview } = open();
		await settled();
		const cardId = 'main';
		ws.editor.onActiveLeafChange({ field: 'main.people[1]', cardId });
		expect(preview.followField).toHaveBeenLastCalledWith('main.people[1]', 'now');
		ws.editor.onChange({ source: 'field', cardId, path: 'main.people' });
		expect(preview.followField).toHaveBeenLastCalledWith('main.people[1]', 'recompile');
		ws.editor.onChange({ source: 'field', cardId, path: 'main.pages' });
		expect(preview.followField).toHaveBeenLastCalledWith('main.pages', 'recompile');
	});

	it('follows a moved card, and marks the active field under the index its card took', async () => {
		const { ws, settled, preview } = open();
		await settled();
		ws.editor.onActiveLeafChange({ field: 'cards.note[1].label', cardId: 'b' });
		ws.editor.onChange({
			source: 'structure',
			cardId: 'a',
			path: 'cards.note[2]',
			op: { op: 'move', from: 0, to: 2 }
		});
		expect(preview.followField).toHaveBeenLastCalledWith('cards.note[2]', 'recompile');
		expect(preview.markField).toHaveBeenLastCalledWith('cards.note[0].label');
		preview.followField.mockClear();
		ws.editor.onChange({ source: 'structure', cardId: 'b', op: { op: 'remove', at: 0 } });
		expect(preview.followField).not.toHaveBeenCalled();
		expect(preview.markField).toHaveBeenLastCalledWith(undefined);
	});

	it('marks the active field on the page until the focus leaves the editor', async () => {
		const { ws, settled, preview } = open();
		await settled();
		ws.editor.onActiveLeafChange({ field: 'main.pages', cardId: 'main' });
		expect(preview.markField).toHaveBeenLastCalledWith('main.pages');
		ws.editor.onFocusLeave();
		expect(preview.markField).toHaveBeenLastCalledWith(undefined);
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

	it('tolerates a free the build refuses', async () => {
		const watched = watchedEngine();
		const { ws, settled } = open({ engine: watched.engine });
		await settled();
		watched.opened[0]!.free = vi.fn(() => {
			throw trapError();
		});
		await expect(ws.dispose()).resolves.toBeUndefined();
		expect(watched.opened[0]!.free).toHaveBeenCalledOnce();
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
		ws.wrote(true);
		await ws.flush();
		await ws.dispose();
		expect(states).toHaveLength(seen);
		expect(editor.setCaret).not.toHaveBeenCalled();
		expect(preview.refresh).not.toHaveBeenCalled();
		expect(preview.focusPosition).not.toHaveBeenCalled();
	});
});

describe("the host's writes", () => {
	it('compile at once when structural, and debounce as a keystroke otherwise', async () => {
		const { ws, settled, preview } = open();
		await settled();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

		ws.wrote(true);
		expect(preview.refresh).toHaveBeenCalledOnce();
		ws.wrote();
		vi.advanceTimersByTime(119);
		expect(preview.refresh).toHaveBeenCalledOnce();
		vi.advanceTimersByTime(1);
		expect(preview.refresh).toHaveBeenCalledTimes(2);
	});

	it('run now on a flush, which with nothing pending compiles nothing', async () => {
		const { ws, doc, settled, preview } = open();
		await settled();
		await ws.flush();
		expect(preview.refresh).not.toHaveBeenCalled();

		setPages(doc, 2);
		ws.wrote();
		await ws.flush();
		expect(preview.refresh).toHaveBeenCalledOnce();
		expect(ws.state.session?.pageCount).toBe(2);
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		vi.advanceTimersByTime(1000);
		expect(preview.refresh).toHaveBeenCalledOnce();
	});

	it('flush once the open in flight has landed', async () => {
		const { ws } = open();
		await ws.flush();
		expect(ws.state.status).toBe('ready');
	});
});

describe('the review projection', () => {
	const PROPOSED = 3;

	it('is what the preview compiles while items are open, the document untouched', async () => {
		const { ws, doc, settled, editor, preview } = open({}, undefined, proposing(PROPOSED));
		await settled();
		const before = doc.clone();

		ws.editor.onReviewDrawn(drawn('proposal'));
		expect(ws.state.review).toBe('shown');
		expect(ws.state.status).toBe('ready');
		expect(ws.state.session?.pageCount).toBe(PROPOSED);
		expect(preview.refresh).toHaveBeenCalledOnce();
		expect(doc.equals(before)).toBe(true);

		const copy = editor.projectReview!.mock.calls[0]![0];
		expect(copy).not.toBe(doc);
		expect(() => copy.toMarkdown()).toThrow();
		before.free();
	});

	it('compiles nothing for a report that opens or answers nothing', async () => {
		const { ws, settled, preview } = open({}, undefined, proposing(PROPOSED));
		await settled();
		ws.editor.onReviewDrawn(drawn('proposal'));
		ws.editor.onReviewDrawn(drawn('proposal'));
		expect(preview.refresh).toHaveBeenCalledOnce();
	});

	it('falls back to the document where the projection does not compile', async () => {
		const { ws, settled, editor } = open({}, (doc) => setPages(doc, 2), proposing(LIMIT + 1));
		await settled();
		ws.editor.onReviewDrawn(drawn('proposal'));
		expect(ws.state.review).toBe('failed');
		expect(ws.state.status).toBe('ready');
		expect(ws.state.session?.pageCount).toBe(2);
		expect(() => editor.projectReview!.mock.calls[0]![0].toMarkdown()).toThrow();
	});

	it('gives way to the document on the last answer', async () => {
		const { ws, settled, preview } = open({}, undefined, proposing(PROPOSED));
		await settled();
		ws.editor.onReviewDrawn(drawn('proposal'));
		ws.editor.onReviewDrawn(drawn());
		expect(ws.state.review).toBe('none');
		expect(ws.state.session?.pageCount).toBe(1);
		expect(preview.refresh).toHaveBeenCalledTimes(2);
	});

	it('is the first compile of a session that opens under an open review', async () => {
		const { ws, until } = open({}, undefined, proposing(PROPOSED));
		ws.editor.onReviewDrawn(drawn('proposal'));
		await until((state) => state.session !== undefined);
		expect(ws.state.review).toBe('shown');
		expect(ws.state.session?.pageCount).toBe(PROPOSED);
	});

	it('is the document alone for an editor that projects nothing', async () => {
		const { ws, settled, preview } = open();
		await settled();
		ws.editor.onReviewDrawn(drawn('proposal'));
		expect(ws.state.review).toBe('none');
		expect(preview.refresh).not.toHaveBeenCalled();
	});

	it('carries both bridge hops through its map', async () => {
		const added = { field: 'cards.added' };
		const { ws, settled, editor, preview } = open(
			{},
			undefined,
			proposing(PROPOSED, {
				toProjection: <T extends DocPath | Landing>(at: T): T =>
					typeof at === 'string' ? at : ({ ...(at as Landing), pos: (at.pos ?? 0) + 1 } as T),
				toLive: (at) =>
					typeof at !== 'string' && at.field === added.field ? { review: 'proposal' } : at
			})
		);
		await settled();
		ws.editor.onReviewDrawn(drawn('proposal'));

		ws.editor.onCaretMove({ field: 'main.pages', pos: 0 });
		expect(preview.focusPosition).toHaveBeenCalledWith({ field: 'main.pages', pos: 1 });

		ws.preview.onPick(added);
		expect(editor.revealReview).toHaveBeenCalledWith('proposal');
		expect(editor.setCaret).not.toHaveBeenCalled();

		ws.preview.onPick({ field: 'main.pages', pos: 2 });
		expect(editor.setCaret).toHaveBeenCalledWith({ field: 'main.pages', pos: 2 });
	});
});

describe('the file under a review', () => {
	const PROPOSED = 3;

	it('is the document while a projection is shown, the projection painted after', async () => {
		const { ws, settled, preview } = open({}, undefined, proposing(PROPOSED));
		await settled();
		ws.editor.onReviewDrawn(drawn('proposal'));

		const document = await ws.render('pdf');
		expect(pagesOf(document!.bytes)).toBe(1);
		expect(ws.state.session?.pageCount).toBe(PROPOSED);
		expect(ws.state.review).toBe('shown');
		expect(preview.refresh).toHaveBeenCalledTimes(2);
	});

	it('is refused for a document that does not compile, the projection still painted', async () => {
		const { ws, doc, settled } = open({}, undefined, proposing(PROPOSED));
		await settled();
		setPages(doc, LIMIT + 1);
		ws.editor.onReviewDrawn(drawn('proposal'));
		expect(ws.state.review).toBe('shown');

		expect(await ws.render('pdf')).toBeUndefined();
		expect(ws.state.status).toBe('refused');
		expect(ws.state.session?.pageCount).toBe(PROPOSED);
	});
});

describe('a backend trap', () => {
	async function trappable() {
		const watched = watchedEngine();
		const opened = open({ engine: watched.engine });
		await opened.settled();
		return { ...opened, session: watched.opened[0]! };
	}

	it('from a compile ends the session, frees it after the surfaces go, and compiles no more', async () => {
		const { ws, session, states, preview } = await trappable();
		session.update = vi.fn(() => {
			throw trapError();
		});
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

		ws.editor.onChange(structure);
		expect(ws.state.status).toBe('trapped');
		expect(states.at(-1)?.session).toBeUndefined();
		expect(session.free).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(session.free).toHaveBeenCalledOnce());

		ws.editor.onChange(structure);
		ws.wrote(true);
		expect(session.update).toHaveBeenCalledOnce();
		expect(preview.refresh).not.toHaveBeenCalled();
		expect(await ws.render('pdf')).toBeUndefined();
		logged.mockRestore();
	});

	it('from a paint cancels the pending compile and tolerates a free that throws', async () => {
		const { ws, session, preview } = await trappable();
		session.free = vi.fn(() => {
			throw trapError();
		});
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

		ws.editor.onChange(prose);
		ws.preview.onError(paintTrap());
		expect(ws.state.status).toBe('trapped');
		expect(() => vi.runAllTimers()).not.toThrow();
		expect(session.free).toHaveBeenCalledOnce();
		expect(preview.refresh).not.toHaveBeenCalled();
		logged.mockRestore();
	});

	it('from a read of the session, as one trapped elsewhere throws, ends the workspace', async () => {
		const watched = watchedEngine();
		const { ws, settled } = open({ engine: watched.engine });
		await settled();
		ws.preview.onError({ code: 'paint-failed', severity: 'error', message: 'no page' });
		Object.defineProperty(watched.opened[0]!, 'warnings', {
			get: () => {
				throw trapError();
			}
		});
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		ws.wrote();
		logged.mockRestore();

		expect(ws.state.status).toBe('trapped');
		expect(ws.state.session).toBeUndefined();
	});

	it('from the open, as the engine rejects once its build has trapped, ends the workspace', async () => {
		const watched = watchedEngine();
		watched.engine.open = vi.fn(async () => {
			throw trapError();
		});
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { ws, settled } = open({ engine: watched.engine });
		await settled();
		logged.mockRestore();

		expect(ws.state.status).toBe('trapped');
		ws.editor.onChange(structure);
		expect(await ws.render('pdf')).toBeUndefined();
		expect(watched.engine.open).toHaveBeenCalledOnce();
	});
});
