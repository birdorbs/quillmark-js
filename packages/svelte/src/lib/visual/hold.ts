// The gesture's anchor, which scroll anchoring is not: the platform picks its anchor off
// the layout, and what fills the viewport as a section collapses is that section's own
// content, whose top never moves.

import { flushSync } from 'svelte';
import { scrollerOf } from '../core/frame.js';
import { rungMs, rungStyle } from '../core/rungs.js';

/** The hold under way. */
let holding: AbortController | undefined;

/**
 * Run `change` and keep `anchor` on the line it was pressed on for the length of the move.
 *
 * A section closing above the pressed header carries that header up the screen, out from under
 * the pointer or the finger, and a second press lands on whatever took its place. So the
 * scroller takes back what the anchor moved. Where it has no room to, near the top of the page,
 * the header rises with the page.
 *
 * A card moved from its menu is held the same way, the page sliding past it, so each further press
 * moves it on. Its trip starts a frame after the change, a late one where the change was long, so
 * `moving` says it still runs and the hold outlasts it.
 *
 * Per frame, because the opening panel moves over the motion rung: a trip taken once is taken
 * against a track that has not moved yet, the same flush a reveal's landing measures in
 * (`Card.revealLeaf`). `instant`, because a host's `scroll-behavior: smooth` would
 * otherwise animate each frame's correction toward the one before it. A scroll of the
 * reader's own ends the hold, which would take it back, as the next hold does; a press on the
 * anchor does not, since it lands only where the anchor still stands.
 */
export function holdStill(
	anchor: HTMLElement | undefined,
	change: () => void,
	moving: () => boolean = () => false
): void {
	if (!anchor) return void change();
	holding?.abort();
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
	const heard = (holding = new AbortController());
	const end = (e: Event): void => {
		if (e.type !== 'pointerdown' || !anchor.contains(e.target as Node)) heard.abort();
	};
	for (const scroll of ['wheel', 'touchmove', 'keydown', 'pointerdown'])
		window.addEventListener(scroll, end, {
			capture: true,
			passive: true,
			signal: heard.signal
		});
	const step = (now: number): void => {
		if (heard.signal.aborted) return;
		settle();
		if (now < until || moving()) requestAnimationFrame(step);
		else heard.abort();
	};
	requestAnimationFrame(step);
}
