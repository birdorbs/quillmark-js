// @vitest-environment jsdom
// The trip that keeps a pressed control on the line it was pressed on across a
// disclosure's collapse (`visual/hold.ts`), and the wiring: which control each disclosure
// offers as the anchor. jsdom lays nothing out and reports custom properties as empty, so
// where the anchor stands and the rung are stubbed, and what is asserted is what the
// scroller is asked to take back.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { holdStill } from '$lib/visual/hold.js';
import { quill } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

/** A control on the page standing at each of `tops` in turn, the last from then on. */
function anchor(...tops: number[]): HTMLElement {
	const el = document.createElement('button');
	el.getBoundingClientRect = () =>
		({ top: tops.length > 1 ? tops.shift() : tops[0] }) as unknown as DOMRect;
	document.body.append(el);
	return el;
}

/** What the window was asked to scroll by, trip by trip. */
function trips(): number[] {
	const seen: number[] = [];
	vi.spyOn(window, 'scrollBy').mockImplementation(((by: ScrollToOptions) => {
		seen.push(by.top ?? 0);
	}) as typeof window.scrollBy);
	return seen;
}

/** A computed style carrying one rung, which jsdom's own reports as empty. */
function withRung(ms: string): void {
	const real = window.getComputedStyle.bind(window);
	vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
		const style = real(el);
		return { ...style, getPropertyValue: (p: string) => (p === '--_qm-duration-slow' ? ms : '') };
	});
}

describe('holdStill', () => {
	it('takes back what the change moved the anchor by', () => {
		const seen = trips();
		holdStill(anchor(200, 80), () => {});
		expect(seen).toEqual([-120]);
	});

	it('scrolls nothing where the anchor stayed', () => {
		const seen = trips();
		holdStill(anchor(200), () => {});
		expect(seen).toEqual([]);
	});

	it('runs the change with no anchor to hold', () => {
		let ran = false;
		holdStill(undefined, () => (ran = true));
		expect(ran).toBe(true);
	});

	it('follows the move for the length of the motion rung', () => {
		const seen = trips();
		withRung('200ms');
		const frames: FrameRequestCallback[] = [];
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
		const start = performance.now();

		holdStill(anchor(200, 200, 180, 170), () => {});
		expect(seen).toEqual([]);

		frames.pop()!(start + 100);
		expect(seen).toEqual([-20]);
		expect(frames).toHaveLength(1); // still inside the rung, so it re-arms

		frames.pop()!(start + 300);
		expect(seen).toEqual([-20, -30]);
		expect(frames).toHaveLength(0); // past the rung, so it stops
	});

	it('leaves off once the reader scrolls', () => {
		const seen = trips();
		withRung('200ms');
		const frames: FrameRequestCallback[] = [];
		vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));

		holdStill(anchor(200, 200, 180), () => {});
		window.dispatchEvent(new Event('wheel'));
		frames.pop()!(performance.now());
		expect(seen).toEqual([]);
		expect(frames).toHaveLength(0);
	});

	it('takes the one trip where no rung reads, which is jsdom and an unstyled root', () => {
		trips();
		const rafs = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
		holdStill(anchor(200, 80), () => {});
		expect(rafs).not.toHaveBeenCalled();
	});
});

describe('the control a disclosure holds still', () => {
	it('is the section header pressed, whichever way the press leaves its section', () => {
		const q = quill('usaf_memo');
		const { target } = mountEditor(q, q.seedDocument());
		const headers = [
			...target.querySelector('.qm-card')!.querySelectorAll<HTMLElement>('.qm-group-header')
		];
		const seen = trips();
		// Each header stands 40px higher once a section over it has shut.
		for (const [i, h] of headers.entries())
			h.getBoundingClientRect = () => {
				const shut = headers.slice(0, i).every((o) => o.getAttribute('aria-expanded') !== 'true');
				return { top: shut ? i * 10 : i * 10 + 40 } as DOMRect;
			};
		headers[0].click();
		flushSync();
		if (headers[0].getAttribute('aria-expanded') !== 'true') headers[0].click();
		flushSync();
		seen.length = 0;

		headers[2].click();
		flushSync();
		expect(headers[2].getAttribute('aria-expanded')).toBe('true');
		expect(headers[0].getAttribute('aria-expanded')).toBe('false');
		expect(seen).toEqual([-40]);

		headers[2].click();
		flushSync();
		expect(headers[2].getAttribute('aria-expanded')).toBe('false');
		expect(seen).toEqual([-40]);
	});
});

describe('a second tap on the spot a section shut from', () => {
	it('opens no other section, where a tap elsewhere does', () => {
		const q = quill('usaf_memo');
		const { target } = mountEditor(q, q.seedDocument());
		const [first, second] = target
			.querySelector('.qm-card')!
			.querySelectorAll<HTMLElement>('.qm-group-header');
		const tap = (el: HTMLElement, clientX: number) => {
			el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX }));
			flushSync();
			return el.getAttribute('aria-expanded') === 'true';
		};
		if (first.getAttribute('aria-expanded') !== 'true') first.click();
		flushSync();

		expect(tap(first, 20)).toBe(false);
		expect(tap(second, 20)).toBe(false);
		expect(tap(second, 120)).toBe(true);
	});
});
