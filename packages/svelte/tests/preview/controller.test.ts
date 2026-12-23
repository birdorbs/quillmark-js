// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { createPreview } from '$lib/preview/controller';
import { DEFAULT_PREVIEW_STRINGS } from '$lib/preview/strings';
import type { LiveSession, FieldRegion } from '@quillmark/wasm';
import { FakeIO, change, mockSession, stubPaintGlobals } from '../helpers/session.js';

beforeAll(stubPaintGlobals);

let container: HTMLDivElement;
beforeEach(() => {
	container = document.createElement('div');
	document.body.appendChild(container);
});

// A caret's locate waits for the next animation frame; these run the frames by hand.
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
function stubFrames(): void {
	frames.clear();
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
		frames.set(++nextFrame, cb);
		return nextFrame;
	});
	vi.stubGlobal('cancelAnimationFrame', (id: number) => void frames.delete(id));
}
function runFrame(): void {
	const due = [...frames.values()];
	frames.clear();
	for (const cb of due) cb(performance.now());
}

describe('the planes the preview lends', () => {
	it('hands a plane a page whenever the pages are rebuilt, and not at a repaint', () => {
		const lent: number[] = [];
		const preview = createPreview(mockSession(2), {
			container,
			onLayers: (layers) => lent.push(layers.length)
		});
		expect(lent).toEqual([2]);
		preview.refresh(change(2));
		expect(lent).toEqual([2]);
		preview.refresh(change(3));
		preview.setSession(mockSession(3));
		expect(lent).toEqual([2, 3, 3]);
		expect(preview.layers().every((layer) => layer.childElementCount === 0)).toBe(true);
		preview.destroy();
	});

	it('names a page a group while its plane holds anything, since an image has no children', async () => {
		const preview = createPreview(mockSession(1), { container });
		const role = async (): Promise<string | null | undefined> => {
			await Promise.resolve();
			return container.querySelector('.qm-page-slot')?.getAttribute('role');
		};
		expect(await role()).toBe('img');
		const mark = document.createElement('div');
		preview.layers()[0].append(mark);
		expect(await role()).toBe('group');
		preview.refresh(change(1));
		expect(await role()).toBe('group');
		mark.remove();
		expect(await role()).toBe('img');
		preview.destroy();
	});
});

describe('preview controller empty-state across page-count transitions', () => {
	const pages = () => container.querySelectorAll('.qm-page-slot').length;
	const isEmpty = () => !!container.querySelector('.qm-preview-empty');

	it('a session that drops to zero pages returns to the empty state', () => {
		const preview = createPreview(mockSession(3), { container });
		expect(isEmpty()).toBe(false);
		expect(pages()).toBe(3);

		preview.refresh(change(0));
		expect(isEmpty()).toBe(true);
		expect(pages()).toBe(0);

		preview.refresh(change(1));
		expect(isEmpty()).toBe(false);
		expect(pages()).toBe(1);

		preview.destroy();
	});
});

// What a screen reader hears of the pane's message: a region mounted empty, which takes the
// message once the pane's state has changed and held still.
describe('the pane’s live region', () => {
	const S = DEFAULT_PREVIEW_STRINGS;
	beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
	afterEach(() => void vi.useRealTimers());

	const live = () => container.querySelector('[role="status"]')!;
	const rest = () => vi.runOnlyPendingTimers();
	/** A session whose paint is refused while `failing` holds. */
	function refusing(pageCount: number) {
		const state = { failing: true };
		const session = {
			...mockSession(pageCount),
			paint: () => {
				if (state.failing) throw new Error('backend refused to paint');
			}
		} as unknown as LiveSession;
		return { session, state };
	}

	it('stands empty from the mount, and a fresh seed’s empty pane says nothing', () => {
		const preview = createPreview(mockSession(0), { container });
		expect(live().textContent).toBe('');
		rest();
		expect(live().textContent).toBe('');
		preview.refresh(change(1));
		rest();
		expect(live().textContent).toBe('');
		preview.destroy();
		expect(container.querySelector('[role="status"]')).toBeNull();
	});

	it('says a failed paint once it has held, and the pages standing again', () => {
		const { session, state } = refusing(1);
		const preview = createPreview(session, { container });
		FakeIO.last!.report(true);
		expect(live().textContent).toBe('');
		rest();
		expect(live().textContent).toBe(S.renderFailed);

		state.failing = false;
		preview.refresh(change(1));
		rest();
		expect(live().textContent).toBe(S.restored);
		preview.destroy();
	});

	it('says nothing more for a recompile the failure outlasts', () => {
		const { session } = refusing(1);
		const preview = createPreview(session, { container });
		FakeIO.last!.report(true);
		rest();
		const heard = new MutationObserver(() => {});
		heard.observe(live(), { childList: true, characterData: true, subtree: true });
		preview.refresh(change(1));
		rest();
		expect(heard.takeRecords()).toEqual([]);
		heard.disconnect();
		preview.destroy();
	});

	it('says the pages running out, and their return', () => {
		const preview = createPreview(mockSession(2), { container });
		preview.refresh(change(0));
		rest();
		expect(live().textContent).toBe(S.noPages);
		preview.refresh(change(1));
		rest();
		expect(live().textContent).toBe(S.restored);
		preview.destroy();
	});
});

// `refresh` re-asks `locate` for the followed caret; jsdom has
// no geometry, so the query is asserted, not a scrollTop.
describe('a recompile re-locates the followed caret', () => {
	let located: Array<[string, number]>;
	beforeEach(() => {
		located = [];
		stubFrames();
	});
	afterEach(() => void vi.unstubAllGlobals());

	function trackingSession(boxes: FieldRegion[] = []): LiveSession {
		return {
			...mockSession(1),
			fieldBoxes: (field: string) => boxes.filter((b) => b.field === field),
			locate: (field: string, pos: number) => {
				located.push([field, pos]);
				return undefined;
			}
		} as unknown as LiveSession;
	}

	it('re-asks for the last followed place, and asks for nothing before one exists', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.refresh(change(1));
		expect(located).toEqual([]);

		preview.focusPosition({ field: 'main.body', pos: 12 });
		expect(located).toEqual([]);
		runFrame();
		expect(located).toEqual([['main.body', 12]]);

		preview.refresh(change(1));
		expect(located).toEqual([
			['main.body', 12],
			['main.body', 12]
		]);
		preview.destroy();
	});

	it('locates the moves of one frame once, at the latest place', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.focusPosition({ field: 'main.body', pos: 12 });
		preview.focusPosition({ field: 'main.body', pos: 13 });
		preview.focusPosition({ field: 'main.body', pos: 14 });
		runFrame();
		expect(located).toEqual([['main.body', 14]]);

		preview.focusPosition({ field: 'main.body', pos: 15 });
		runFrame();
		expect(located).toEqual([
			['main.body', 14],
			['main.body', 15]
		]);
		preview.destroy();
	});

	it('a recompile before the frame locates once, in place of the frame', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.focusPosition({ field: 'main.body', pos: 12 });
		preview.refresh(change(1));
		runFrame();
		expect(located).toEqual([['main.body', 12]]);
		preview.destroy();
	});

	it('a focus change ends it, and the next place restarts it', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.focusPosition({ field: 'main.body', pos: 12 });
		preview.endFollow();
		runFrame();
		preview.refresh(change(1));
		expect(located).toEqual([]);

		preview.focusPosition({ field: 'main.title', pos: 2 });
		runFrame();
		preview.refresh(change(1));
		expect(located).toEqual([
			['main.title', 2],
			['main.title', 2]
		]);
		preview.destroy();
	});

	it('the reader scrolling the pane ends it, and zooming does not', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.focusPosition({ field: 'main.body', pos: 3 });
		runFrame();
		container.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true }));
		preview.refresh(change(1));
		expect(located).toHaveLength(2);
		container.dispatchEvent(new WheelEvent('wheel'));
		preview.refresh(change(1));
		expect(located).toHaveLength(2);
		preview.destroy();
	});

	it('an edit is located at its recompile and not before', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.followEdit({ field: 'main.body', pos: 5 });
		runFrame();
		expect(located).toEqual([]);
		preview.refresh(change(1));
		expect(located).toEqual([['main.body', 5]]);
		preview.destroy();
	});

	it('a destroyed preview locates nothing it was asked for', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.focusPosition({ field: 'main.body', pos: 12 });
		preview.destroy();
		runFrame();
		expect(located).toEqual([]);
	});

	it('a placed discrete hop ends it', () => {
		const box = { field: 'main.date', page: 0, rect: [10, 10, 110, 30] } as FieldRegion;
		const preview = createPreview(trackingSession([box]), { container });
		preview.focusPosition({ field: 'main.body', pos: 12 });

		expect(preview.scrollToField('main.date')).toBe(true);
		runFrame();
		preview.refresh(change(1));
		expect(located).toEqual([]);
		preview.destroy();
	});

	it('a hop this compile places nothing for leaves it standing', () => {
		const preview = createPreview(trackingSession(), { container });
		preview.focusPosition({ field: 'main.body', pos: 12 });
		runFrame();
		located.length = 0;

		expect(preview.scrollToField('main.date')).toBe(false);
		preview.refresh(change(1));
		expect(located).toEqual([['main.body', 12]]);
		preview.destroy();
	});
});

// A host reopening its document in another quill hands the preview the new session; the pane
// is the same pane, so what the reader set on it stands.
describe('the active field’s mark', () => {
	const box: FieldRegion = { field: 'main.title', page: 0, rect: [100, 600, 300, 620] };
	const placing = (boxes: FieldRegion[]): LiveSession =>
		({
			...mockSession(1),
			fieldBoxes: (field: string) => boxes.filter((b) => b.field === field)
		}) as unknown as LiveSession;
	const marks = (): number => container.querySelectorAll('.qm-preview-mark').length;

	it('stands across a recompile until it is cleared', () => {
		const preview = createPreview(placing([box]), { container });
		expect(preview.markField('main.title')).toBe(true);
		expect(marks()).toBe(1);
		preview.refresh(change(1));
		expect(marks()).toBe(1);
		preview.markField(undefined);
		expect(marks()).toBe(0);
		preview.destroy();
	});

	it('leaves a body unmarked, and takes the last field’s mark off', () => {
		const body: FieldRegion = { ...box, field: 'main.body' };
		const preview = createPreview(placing([box, body]), { container });
		preview.markField('main.title');
		expect(preview.markField('main.body')).toBe(false);
		expect(marks()).toBe(0);
		preview.destroy();
	});

	it('moves to the field named last', () => {
		const other: FieldRegion = { ...box, field: 'main.date' };
		const preview = createPreview(placing([box, other, other]), { container });
		preview.markField('main.title');
		preview.markField('main.date');
		expect(marks()).toBe(2);
		preview.destroy();
	});

	it('waits for a compile that places the field', () => {
		const boxes: FieldRegion[] = [];
		const preview = createPreview(placing(boxes), { container });
		expect(preview.markField('main.title')).toBe(false);
		expect(marks()).toBe(0);
		boxes.push(box);
		preview.refresh(change(1));
		expect(marks()).toBe(1);
		preview.destroy();
	});
});

describe('a new session', () => {
	it('repaints every mounted page from it, in the slots already standing', () => {
		const old = { ...mockSession(2), paint: vi.fn() } as unknown as LiveSession;
		const preview = createPreview(old, { container });
		FakeIO.last!.report(true);
		const slots = [...container.querySelectorAll('.qm-page-slot')];
		const before = vi.mocked(old.paint).mock.calls.length;

		const next = { ...mockSession(3), paint: vi.fn() } as unknown as LiveSession;
		preview.setSession(next);
		FakeIO.last!.report(true);

		expect(vi.mocked(old.paint).mock.calls.length).toBe(before);
		expect(
			vi
				.mocked(next.paint)
				.mock.calls.map(([, page]) => page)
				.sort()
		).toEqual([0, 1, 2]);
		const now = [...container.querySelectorAll('.qm-page-slot')];
		expect(now).toHaveLength(3);
		expect(now.slice(0, 2)).toEqual(slots);
		preview.destroy();
	});

	it('answers a click from it', () => {
		const onPick = vi.fn();
		const old = { ...mockSession(1), positionAt: vi.fn() } as unknown as LiveSession;
		const preview = createPreview(old, { container, onPick });
		const next = { ...mockSession(1), positionAt: vi.fn() } as unknown as LiveSession;
		preview.setSession(next);

		container
			.querySelector('.qm-page-slot')!
			.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(old.positionAt).not.toHaveBeenCalled();
		expect(next.positionAt).toHaveBeenCalled();
		preview.destroy();
	});
});

describe('the page slot names its index', () => {
	it('every slot carries its page number, in DOM order, across a count change', () => {
		const preview = createPreview(mockSession(3), { container });
		const numbers = () =>
			[...container.querySelectorAll<HTMLElement>('.qm-page-slot')].map((el) => el.dataset.page);
		expect(numbers()).toEqual(['0', '1', '2']);

		preview.refresh(change(5));
		expect(numbers()).toEqual(['0', '1', '2', '3', '4']);

		preview.refresh(change(2));
		expect(numbers()).toEqual(['0', '1']);
		preview.destroy();
	});
});

describe('what a screen reader hears of the pane', () => {
	const S = DEFAULT_PREVIEW_STRINGS;
	const labels = () =>
		[...container.querySelectorAll<HTMLElement>('.qm-page-slot')].map((el) => [
			el.getAttribute('role'),
			el.getAttribute('aria-label')
		]);

	it('names the pane a region and each page by its place, across a count change', () => {
		const preview = createPreview(mockSession(2), { container });
		expect(container.getAttribute('role')).toBe('region');
		expect(container.getAttribute('aria-label')).toBe(S.previewLabel);
		expect(labels()).toEqual([
			['img', S.pageLabel(1, 2)],
			['img', S.pageLabel(2, 2)]
		]);

		preview.refresh(change(3));
		expect(labels().map(([, label]) => label)).toEqual([1, 2, 3].map((n) => S.pageLabel(n, 3)));

		preview.destroy();
		expect(container.hasAttribute('role')).toBe(false);
		expect(container.hasAttribute('aria-label')).toBe(false);
	});

	it("keeps the host's own role and name", () => {
		container.setAttribute('role', 'figure');
		container.setAttribute('aria-labelledby', 'heading');
		const preview = createPreview(mockSession(1), { container });
		expect(container.getAttribute('role')).toBe('figure');
		expect(container.hasAttribute('aria-label')).toBe(false);
		preview.destroy();
		expect(container.getAttribute('role')).toBe('figure');
	});
});

// A build that trapped makes every read of the session throw. A read outside a paint has no
// caller of the host's to throw to, so it is reported as the paint failing.
describe('a read of the session that throws', () => {
	const trapped = () =>
		({
			...mockSession(1),
			positionAt: () => {
				throw new Error('trapped');
			},
			fieldBoxes: () => {
				throw new Error('trapped');
			},
			locate: () => {
				throw new Error('trapped');
			}
		}) as unknown as LiveSession;

	beforeEach(stubFrames);
	afterEach(() => void vi.unstubAllGlobals());

	it('reports from a caret, a hop, a wash and a click, and throws from none', () => {
		const onError = vi.fn();
		const preview = createPreview(trapped(), { container, onError, onPick: vi.fn() });
		preview.focusPosition({ field: 'main.body', pos: 0 });
		expect(runFrame).not.toThrow();
		expect(preview.scrollToField('main.body')).toBe(false);
		expect(preview.washField('main.body')).toBe(false);
		const slot = container.querySelector<HTMLElement>('.qm-page-slot')!;
		expect(() => slot.dispatchEvent(new MouseEvent('click', { bubbles: true }))).not.toThrow();
		expect(onError).toHaveBeenCalledTimes(4);
		for (const [err] of onError.mock.calls) {
			expect(err.code).toBe('paint-failed');
			expect((err.cause as Error).message).toBe('trapped');
		}
		preview.destroy();
	});
});
