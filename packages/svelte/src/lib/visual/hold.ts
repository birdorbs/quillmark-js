// The gesture's anchor, which scroll anchoring is not: the platform picks its anchor off
// the layout, and what fills the viewport as a section collapses is that section's own
// content, whose top never moves.

import { flushSync } from 'svelte';
import { scrollerOf } from '../core/frame.js';
import { rungMs, rungStyle } from '../core/rungs.js';

/**
 * Run `change` and keep `anchor` on the line it was pressed on for the length of the move.
 *
 * A section closing above the pressed header carries that header up the screen, out from under
 * the pointer or the finger, and a second press lands on whatever took its place. So the
 * scroller takes back what the anchor moved. Where it has no room to, near the top of the page,
 * the header rises with the page.
 *
 * Per frame, because the opening panel moves over the motion rung: a trip taken once is taken
 * against a track that has not moved yet, the same flush a reveal's landing measures in
 * (`Card.revealLeaf`). `instant`, because a host's `scroll-behavior: smooth` would
 * otherwise animate each frame's correction toward the one before it. A scroll of the
 * reader's own ends the hold, which would take it back.
 */
export function holdStill(anchor: HTMLElement | undefined, change: () => void): void {
	if (!anchor) return void change();
	const from = anchor.getBoundingClientRect().top;
	const scroller = scrollerOf(anchor) ?? window;
	change();
	flushSync();
	const settle = (): void => {
		const moved = anchor.getBoundingClientRect().top - from;
		if (Math.abs(moved) >= 1) scroller.scrollBy({ top: moved, behavior: 'instant' });
	};
	settle();
	const rung = rungMs(rungStyle(anchor), '--_qm-duration-slow');
	if (rung === undefined) return;
	const until = performance.now() + rung;
	const heard = new AbortController();
	for (const scroll of ['wheel', 'touchmove', 'keydown', 'pointerdown'])
		window.addEventListener(scroll, () => heard.abort(), {
			capture: true,
			passive: true,
			signal: heard.signal
		});
	const step = (now: number): void => {
		if (heard.signal.aborted) return;
		settle();
		if (now < until) requestAnimationFrame(step);
		else heard.abort();
	};
	requestAnimationFrame(step);
}
