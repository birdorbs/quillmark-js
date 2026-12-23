// @vitest-environment jsdom
// The glide over a stubbed frame clock and pane: where it starts and ends, and what cuts it short.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGlide } from '$lib/preview/glide';

const PANE = 500;
const PAGES = 5000;

let pane: HTMLElement;
let frames: FrameRequestCallback[];
let now: number;

/** Run frames until none is asked for, or `ms` have gone. */
function play(ms = Infinity): number[] {
	const seen: number[] = [];
	for (const end = now + ms; frames.length && now < end; now += 16) {
		for (const run of frames.splice(0)) run(now);
		seen.push(pane.scrollTop);
	}
	return seen;
}

beforeEach(() => {
	frames = [];
	now = 0;
	vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
	vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
	pane = document.body.appendChild(document.createElement('div'));
	pane.style.setProperty('--_qm-glide', '300ms');
	Object.defineProperty(pane, 'clientHeight', { value: PANE });
	Object.defineProperty(pane, 'scrollHeight', { value: PAGES });
});
afterEach(() => {
	vi.unstubAllGlobals();
	pane.remove();
});

describe('the glide', () => {
	it('ends where it was sent, and never turns back', () => {
		createGlide(pane).by(400);
		const seen = play();
		expect(seen.at(-1)).toBe(400);
		expect(seen).toEqual([...seen].sort((a, b) => a - b));
	});

	it('starts a long trip a pane from its end', () => {
		createGlide(pane).by(3000);
		expect(pane.scrollTop).toBe(3000 - PANE);
		expect(play().at(-1)).toBe(3000);
	});

	it('counts a second trip from where the first is due to stand', () => {
		const glide = createGlide(pane);
		glide.by(400);
		play(100);
		glide.by(100);
		expect(play().at(-1)).toBeCloseTo(500);
	});

	it('is not begun again by a trip to where it is going', () => {
		const glide = createGlide(pane);
		glide.by(400);
		play(200);
		const left = glide.left();
		glide.by(0);
		expect(glide.left()).toBe(left);
		expect(play().length).toBeLessThan(10);
	});

	it('keeps a shift the pane took meanwhile', () => {
		createGlide(pane).by(400);
		play(100);
		pane.scrollTop += 50;
		expect(play().at(-1)).toBe(450);
	});

	it('leaves the pane where it is when stopped', () => {
		const glide = createGlide(pane);
		glide.by(400);
		play(100);
		const at = pane.scrollTop;
		glide.stop();
		expect(play()).toEqual([]);
		expect(pane.scrollTop).toBe(at);
		expect(glide.left()).toBe(0);
	});

	it('goes at once under reduced motion, and where asked to', () => {
		const glide = createGlide(pane);
		glide.by(400, 'once');
		expect(pane.scrollTop).toBe(400);
		pane.style.setProperty('--_qm-glide', '1ms');
		glide.by(3000);
		expect(pane.scrollTop).toBe(3400);
		expect(frames).toEqual([]);
	});
});
