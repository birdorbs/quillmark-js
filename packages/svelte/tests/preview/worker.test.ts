// @vitest-environment jsdom
// The preview over a session that answers later than it is asked, as a worker session does: what an
// answer finds when it lands is not what stood when it was asked for.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldRegion, LiveSession } from '@quillmark/wasm';
import { createPreview, type PreviewOptions } from '$lib/preview/controller';
import { FakeIO, change, inWorker, mockSession, stubPaintGlobals } from '../helpers/session.js';

beforeAll(stubPaintGlobals);

let container: HTMLDivElement;
let preview: ReturnType<typeof createPreview> | undefined;
/** The animation frame asked for, which a caret waits on. */
let frame: FrameRequestCallback | undefined;
beforeEach(() => {
	container = document.createElement('div');
	document.body.appendChild(container);
	frame = undefined;
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => ((frame = cb), 1));
	vi.stubGlobal('cancelAnimationFrame', () => (frame = undefined));
});
afterEach(() => {
	preview?.destroy();
	preview = undefined;
	container.remove();
	vi.unstubAllGlobals();
});

function mount(over: Partial<LiveSession>, opts: Partial<PreviewOptions> = {}, pages = 2) {
	const worker = inWorker({ ...mockSession(pages), ...over } as LiveSession);
	const shown = createPreview(worker.session, { container, ...opts });
	preview = shown;
	return { ...worker, preview: shown };
}
const canvases = () => container.querySelectorAll('canvas').length;
const click = (page = 0) =>
	container
		.querySelectorAll('.qm-page-slot')
		[page]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

describe('a page a Worker paints', () => {
	it('that fails is reported and left to retry, unless a compile dropped it meanwhile', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const onError = vi.fn();
		const { turn, preview } = mount(
			{
				paint: () => {
					throw new Error('refused');
				}
			},
			{ onError }
		);
		FakeIO.last!.report(true);
		expect(canvases()).toBe(2);
		preview.refresh(change(1));
		await turn();
		expect(onError.mock.calls.map(([err]) => err.page)).toEqual([0]);
		expect(canvases()).toBe(0);
	});

	it('for a session since replaced is painted again from the one shown', async () => {
		const { turn, preview } = mount({}, {}, 1);
		FakeIO.last!.report(true);
		const next = { ...mockSession(1), paint: vi.fn() } as unknown as LiveSession;
		preview.setSession(next);
		expect(next.paint).toHaveBeenCalledOnce();
		await turn();
		expect(next.paint).toHaveBeenCalledTimes(2);
	});
});

describe('a pick a Worker resolves', () => {
	const hit = { positionAt: () => ({ field: 'document.$body', pos: 4 }) } as Partial<LiveSession>;

	it('lands though a compile rebuilt the pages under it', async () => {
		const onPick = vi.fn();
		const { turn, preview } = mount(hit, { onPick });
		click();
		preview.refresh(change(3));
		await turn();
		expect(onPick).toHaveBeenCalledExactlyOnceWith({ field: 'document.$body', pos: 4 });
	});

	it('takes the field alone where no content stands, and is dropped with its session', async () => {
		const onPick = vi.fn();
		const { turn, preview } = mount({ fieldAt: () => 'document.title' }, { onPick });
		click();
		await turn();
		await turn();
		expect(onPick).toHaveBeenCalledExactlyOnceWith({ field: 'document.title' });
		click();
		preview.setSession(mockSession(2));
		await turn();
		await turn();
		expect(onPick).toHaveBeenCalledOnce();
	});
});

describe('the caret a preview follows over a Worker', () => {
	const region: FieldRegion = { field: 'document.$body', page: 0, rect: [0, 0, 10, 10] };

	it('asks for one place at a time, the latest behind it', async () => {
		const locate = vi.fn((_field: string, _pos: number) => region);
		const { turn, waiting, preview } = mount({ locate });
		for (const pos of [1, 2, 3]) {
			preview.focusPosition({ field: 'document.$body', pos });
			frame?.(0);
		}
		expect(waiting()).toEqual(['locate']);
		await turn();
		await turn();
		expect(waiting()).toEqual([]);
		expect(locate.mock.calls.map(([, pos]) => pos)).toEqual([1, 3]);
	});

	it('moves nothing once the follow has ended', async () => {
		const { turn, waiting, preview } = mount({ locate: () => region });
		const measured = vi.spyOn(container, 'getBoundingClientRect');
		preview.focusPosition({ field: 'document.$body', pos: 1 });
		frame?.(0);
		expect(waiting()).toEqual(['locate']);
		preview.endFollow();
		await turn();
		expect(measured).not.toHaveBeenCalled();
	});
});
