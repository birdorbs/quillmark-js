// @vitest-environment jsdom
// Links over the page, against a stubbed session: which click asks, which follows, and what the
// browser is left to do. jsdom lays nothing out, so where a jump lands is measured on stubbed boxes.
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { LiveSession, PageLink } from '@quillmark/wasm';
import { createPreview, type PreviewOptions } from '$lib/preview/controller';
import { followable } from '$lib/preview/links';
import { change, inWorker, mockSession, stubPaintGlobals } from '../helpers/session.js';

beforeAll(stubPaintGlobals);

const at = (page: number, target: PageLink['target']): PageLink => ({
	page,
	rect: [100, 600, 200, 612],
	target
});
const web = (url = 'https://example.com/'): PageLink => at(0, { kind: 'url', url });
const jump = (page = 1): PageLink => at(0, { kind: 'place', page, x: 72, y: 700 });
const typed = { positionAt: () => ({ field: 'main.$body', pos: 4 }) } as Partial<LiveSession>;
const unowned = { fieldAt: () => undefined } as Partial<LiveSession>;

let container: HTMLDivElement;
let preview: ReturnType<typeof createPreview> | undefined;
beforeEach(() => {
	container = document.createElement('div');
	document.body.appendChild(container);
});
afterEach(() => {
	preview?.destroy();
	preview = undefined;
	container.remove();
});

function mount(
	links: PageLink[],
	over: Partial<LiveSession> = {},
	opts: Partial<PreviewOptions> = {}
) {
	const session = { ...mockSession(2), links: () => links, ...over } as LiveSession;
	preview = createPreview(session, { container, ...opts });
	return preview;
}
const anchors = () => [...container.querySelectorAll<HTMLAnchorElement>('.qm-page-link')];

/** Click a link, the first unless `nth` says, with a pointer; answers whether the browser was left to open it. */
function click(init: MouseEventInit = {}, nth = 0): boolean {
	const ev = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init });
	let left = false;
	// jsdom navigates nowhere, so what stands uncancelled is read, then cancelled.
	container.addEventListener('click', () => (left = !ev.defaultPrevented), { once: true });
	anchors()[nth]!.dispatchEvent(ev);
	return left;
}

/** Give the pane a box and its pages none, and hear whether a click scrolled it. */
function scrolled(act: () => void): boolean {
	container.getBoundingClientRect = () =>
		({ left: 0, top: 100, right: 400, bottom: 500, width: 400, height: 400 }) as DOMRect;
	container.scrollTop = 0;
	const set = vi.spyOn(container, 'scrollTop', 'set');
	act();
	const did = set.mock.calls.length > 0;
	set.mockRestore();
	return did;
}

const bubble = () => container.querySelector<HTMLElement>('.qm-link-bubble');
const press = (el: Element | null | undefined) =>
	el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

describe('a click on a link out beside an editor', () => {
	it('offers to open it, and to edit the text a field owns', () => {
		const onPick = vi.fn();
		mount([web()], typed, { onPick });
		expect(click()).toBe(false);
		expect(onPick).not.toHaveBeenCalled();
		expect(bubble()!.querySelector('a')!.href).toBe(anchors()[0]!.href);
		press(bubble()!.querySelector('button'));
		expect(onPick).toHaveBeenCalledExactlyOnceWith({ field: 'main.$body', pos: 4 });
		expect(bubble()).toBeNull();
	});

	it('offers no edit where no field owns the text', () => {
		mount([web()], unowned, { onPick: vi.fn() });
		expect(click()).toBe(false);
		expect(bubble()!.querySelector('a')).not.toBeNull();
		expect(bubble()!.querySelector('button')).toBeNull();
	});

	it('leaves it to the browser with a modifier, a keyboard or a screen reader', () => {
		mount([web()], typed, { onPick: vi.fn() });
		for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { detail: 0 }])
			expect(click(init)).toBe(true);
		expect(bubble()).toBeNull();
	});

	it('goes with a press elsewhere, Escape or a recompile, and not with one on it', () => {
		const shown = mount([web()], typed, { onPick: vi.fn() });
		const pressed = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		click();
		pressed(bubble()!.firstElementChild!);
		expect(bubble()).not.toBeNull();
		for (const leave of [
			() => pressed(document.body),
			() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
			() => shown.refresh(change(2))
		]) {
			click();
			leave();
			expect(bubble()).toBeNull();
		}
	});

	it('marks every line of a link broken over two, and no other link', () => {
		const { target } = web();
		const lines = [web(), { page: 0, rect: [72, 584, 180, 596], target }] as PageLink[];
		const footer = { page: 0, rect: [72, 40, 180, 52], target } as PageLink;
		mount([...lines, footer], typed, { onPick: vi.fn() });
		click({}, 1);
		const marked = () => anchors().map((a) => a.classList.contains('qm-link-asked'));
		expect(marked()).toEqual([true, true, false]);
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(marked()).toEqual([false, false, false]);
	});

	it('asks nothing once a recompile, a press elsewhere or Escape comes before a Worker answers', async () => {
		const links = [web()];
		const worker = inWorker({ ...mockSession(1), links: () => links, ...typed } as LiveSession);
		const shown = (preview = createPreview(worker.session, { container, onPick: vi.fn() }));
		for (const leave of [
			() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
			() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
			() => {
				links[0] = jump(0);
				shown.refresh(change(1));
			}
		]) {
			click();
			leave();
			for (let turn = 0; turn < 3; turn++) await worker.turn();
			expect(bubble()).toBeNull();
		}
	});

	it('asks once a Worker says whose text it is', async () => {
		const worker = inWorker({ ...mockSession(1), links: () => [web()], ...typed } as LiveSession);
		preview = createPreview(worker.session, { container, onPick: vi.fn() });
		expect(click()).toBe(false);
		await worker.turn();
		await worker.turn();
		expect(bubble()!.querySelector('button')).not.toBeNull();
	});
});

it('a click on a jump goes, though a contents entry is its heading’s text', () => {
	const onPick = vi.fn();
	mount([jump()], typed, { onPick });
	expect(scrolled(() => click())).toBe(true);
	expect(onPick).not.toHaveBeenCalled();
	expect(bubble()).toBeNull();
});

it('with no editor, every click follows and each link is a stop', () => {
	mount([web(), jump()], typed);
	expect(click()).toBe(true);
	expect(anchors().map((a) => a.tabIndex)).toEqual([0, 0]);
	const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
	expect(scrolled(() => anchors()[1]!.dispatchEvent(enter))).toBe(true);
});

it('a jump from the keyboard takes the focus to the page it led to, one on the page keeps it', () => {
	mount([jump(1), jump(0)]);
	const press = (i: number) => {
		const a = anchors()[i]!;
		a.focus();
		scrolled(() => a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
	};
	press(0);
	expect(document.activeElement).toBe(container.querySelectorAll('.qm-page-slot')[1]);
	press(1);
	expect(document.activeElement).toBe(anchors()[1]);
});

it('washes the page a jump led to', () => {
	HTMLElement.prototype.getAnimations = () => [];
	HTMLElement.prototype.animate = () => ({}) as Animation;
	onTestFinished(() => {
		delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
		delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
	});
	mount([jump(1)]);
	scrolled(() => click());
	const washed = [...container.querySelectorAll('.qm-page-slot')].map(
		(page) => page.querySelectorAll('.qm-preview-wash').length
	);
	expect(washed).toEqual([0, 1]);
});

it('a jump ends the follow, so a recompile leaves the reader where it led', () => {
	const locate = vi.fn(() => undefined);
	const shown = mount([jump()], { ...unowned, locate }, { onPick: vi.fn() });
	shown.focusPosition({ field: 'main.$body', pos: 1 });
	click();
	shown.refresh(change(2));
	expect(locate).not.toHaveBeenCalled();
});

it('lays each compile’s links on the anchors standing, a page no compile dirtied included', () => {
	let links = [web(), jump(1)];
	const shown = mount([], { links: () => links });
	const stood = anchors();
	links = [jump(0)];
	shown.refresh(change(2));
	expect(anchors()).toEqual([stood[0]]);
	expect(stood[0]!.hasAttribute('href')).toBe(false);
	links = [];
	shown.refresh(change(2));
	expect(anchors()).toEqual([]);
	expect(container.querySelector('.qm-page-slot')?.getAttribute('role')).toBe('img');
});

it('a link broken over lines is one link to a screen reader, and one repeated lower down is two', () => {
	const { target } = web();
	const box = (rect: PageLink['rect']): PageLink => ({ page: 0, rect, target });
	mount([box([300, 600, 400, 612]), box([72, 584, 180, 596]), box([72, 40, 180, 52])]);
	expect(anchors().map((a) => a.getAttribute('aria-hidden'))).toEqual([null, 'true', null]);
});

it('a jump from the keyboard glides the whole way, its own key not stopping it', () => {
	const frame = vi.spyOn(globalThis, 'cancelAnimationFrame');
	container.style.setProperty('--_qm-glide', '300ms');
	Object.defineProperty(container, 'scrollHeight', { value: 9000 });
	Object.defineProperty(container, 'clientHeight', { value: 400 });
	mount([jump()]);
	container.getBoundingClientRect = () =>
		({ left: 0, top: 100, right: 400, bottom: 500, width: 400, height: 400 }) as DOMRect;
	container.scrollTop = 1000;
	const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
	anchors()[0]!.dispatchEvent(key);
	expect(frame).not.toHaveBeenCalled();
	container.dispatchEvent(new WheelEvent('wheel'));
	expect(frame).toHaveBeenCalledOnce();
	frame.mockRestore();
});

it('opens only an absolute address of a scheme a document may name', () => {
	for (const url of ['https://a.example/', 'HTTP://a.example/', 'mailto:a@b.c', 'tel:+1555'])
		expect(followable(url)).toBeDefined();
	for (const url of ['notes/a.txt', '#sec:a', '//a.example', 'java\tscript:x', 'data:text/html,x'])
		expect(followable(url)).toBeUndefined();
	mount([web('notes/a.txt')]);
	expect(anchors()).toEqual([]);
});
