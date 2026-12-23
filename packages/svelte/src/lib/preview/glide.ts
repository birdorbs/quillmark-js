// How a trip crosses the pane: a short glide, so the reader sees which way the page went and how far.
// Written per frame rather than asked of the browser, whose smooth scroll sets its own length, has no
// end to read, and restarts at every call.
import { rungMs, rungStyle } from '../core/rungs.js';

export interface Glide {
	/** Move the pane `by` px down from where it is due to stand, `once` for no glide. */
	by(by: number, at?: 'once'): void;
	/** How far the pane is from where it is due to stand. */
	left(): number;
	/** Leave the pane where it is. */
	stop(): void;
}

const ease = (t: number): number => 1 - (1 - t) ** 3;

/** A longer trip starts a pane's height from its end, since pages passing at speed read as a blur. */
export function createGlide(container: HTMLElement): Glide {
	let run: { frame: number; left: number } | undefined;

	function stop(): void {
		if (run) cancelAnimationFrame(run.frame);
		run = undefined;
	}

	return {
		by(by, at) {
			const away = (run?.left ?? 0) + by;
			if (run && Math.abs(by) < 1) return;
			stop();
			const from = container.scrollTop;
			let end = Math.min(
				Math.max(from + away, 0),
				Math.max(container.scrollHeight - container.clientHeight, 0)
			);
			const ms = at ? undefined : rungMs(rungStyle(container), '--_qm-glide');
			if (ms === undefined || ms <= 1) {
				container.scrollTop = from + away;
				return;
			}
			const whole = Math.sign(end - from) * Math.min(Math.abs(end - from), container.clientHeight);
			if (Math.abs(whole) < 1) return;
			container.scrollTop = end - whole;
			let stood = container.scrollTop;
			let began: number | undefined;
			const going = (run = { frame: 0, left: whole });
			const step = (now: number): void => {
				began ??= now;
				const t = Math.min((now - began) / ms, 1);
				going.left = whole * (1 - ease(t));
				// A re-fit that shifted the pane since the last frame shifts where this ends.
				end += container.scrollTop - stood;
				container.scrollTop = end - going.left;
				stood = container.scrollTop;
				if (t < 1) going.frame = requestAnimationFrame(step);
				else run = undefined;
			};
			going.frame = requestAnimationFrame(step);
		},
		left: () => run?.left ?? 0,
		stop
	};
}
