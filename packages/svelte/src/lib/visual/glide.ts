import { rungMs, rungStyle } from '../core/rungs.js';

const PARTS = '.qm-group-head, .qm-group-panel';
const running = new WeakMap<HTMLElement, Animation[]>();

/** The motion rung in ms, or `undefined` where nothing should move. */
export function motionMs(root: HTMLElement): number | undefined {
	if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
	return rungMs(rungStyle(root), '--_qm-duration-slow');
}

/** End every glide under `root` where it lands. */
export function still(root: HTMLElement): void {
	for (const a of running.get(root) ?? []) a.cancel();
	running.delete(root);
}

type Spot = { x: number; y: number; h: number };

function spots(root: HTMLElement): { at: Map<HTMLElement, Spot>; foot: number } {
	const box = root.getBoundingClientRect();
	const at = new Map<HTMLElement, Spot>();
	for (const el of root.querySelectorAll<HTMLElement>(PARTS)) {
		const r = el.getBoundingClientRect();
		at.set(el, { x: r.left - box.left, y: r.top - box.top, h: r.height });
	}
	return { at, foot: box.height + Number.parseFloat(getComputedStyle(root).marginBottom) };
}

/**
 * Run `change`, then carry every header from where it was drawn to where the new layout puts
 * it, the fields that were showing with their header's rise, and the foot of `root` with them.
 * `laid` runs after the change and before the new layout is read.
 */
export function glide(root: HTMLElement | undefined, change: () => void, laid: () => void): void {
	const ms = root && motionMs(root);
	if (!root || !ms) return void change();
	const before = spots(root);
	change();
	still(root);
	laid();
	const after = spots(root);
	const timing = {
		duration: ms,
		easing: rungStyle(root).getPropertyValue('--_qm-ease-reverse').trim() || 'ease'
	};
	const moves: Animation[] = [];
	const heads = [...after.at].filter(([el]) => !el.classList.contains('qm-group-panel'));
	for (const [el, to] of after.at) {
		const from = before.at.get(el);
		if (!from) continue;
		const panel = el.classList.contains('qm-group-panel');
		if (panel && !el.closest('.qm-open, .qm-closing')) continue;
		const dx = panel ? 0 : from.x - to.x;
		const dy = from.y - to.y;
		// A header that stood under these fields and lands over them crosses their foot on its
		// way: the foot is cut back by as much, so the header rides its edge.
		let cover = 0;
		if (panel && el.closest('.qm-closing'))
			for (const [head, lands] of heads) {
				const stood = before.at.get(head);
				if (stood && stood.y >= from.y + from.h - 1 && lands.y < to.y)
					cover = Math.max(cover, to.y - lands.y);
			}
		if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && cover === 0) continue;
		const frames: Keyframe[] = [
			{ transform: `translate(${dx}px, ${dy}px)` },
			{ transform: 'translate(0px, 0px)' }
		];
		if (cover > 0) {
			frames[0].clipPath = 'inset(-100vmax -100vmax 0px)';
			frames[1].clipPath = `inset(-100vmax -100vmax ${cover}px)`;
		}
		moves.push(el.animate(frames, timing));
		const group = el.parentElement;
		if (panel && group?.classList.contains('qm-open') && Math.abs(dy) >= 0.5)
			moves.push(
				group.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0px)' }], {
					...timing,
					pseudoElement: '::before'
				})
			);
	}
	const rise = before.foot - after.foot;
	if (Math.abs(rise) >= 0.5)
		moves.push(
			root.animate([{ marginBottom: `${rise}px` }, { marginBottom: '0px' }], {
				...timing,
				composite: 'add'
			})
		);
	running.set(root, moves);
}
