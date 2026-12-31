// The way a card's sections get from one layout to the next, drawn over the layout they end in.
//
// The stylesheet and the markup state only where the sections end: which is open, and a shut one a
// pill in its row. Nothing here writes a class, a style or a timer; every move is an animation the
// browser drops when it ends or is cancelled, so a glide cut short at any frame leaves the sections
// where they belong.

import { flushSync } from 'svelte';
import { rungMs, rungStyle } from '../core/rungs.js';

type Spot = { x: number; y: number; h: number };
type Layout = {
	width: number;
	/** The foot of the row as drawn, its animated margin with it. */
	foot: number;
	heads: Map<HTMLElement, Spot>;
	panels: Map<HTMLElement, Spot>;
	groups: Map<HTMLElement, Spot>;
};
type Run = { moves: Animation[]; watch: ResizeObserver | undefined };

const running = new WeakMap<HTMLElement, Run>();

/** The motion rung in ms; `undefined` where nothing should move. */
function motionMs(root: HTMLElement): number | undefined {
	if (typeof root.animate !== 'function') return undefined;
	if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
	return rungMs(rungStyle(root), '--_qm-duration-slow');
}

/** End the glide under `root`, which leaves every section where the layout has it. */
export function still(root: HTMLElement): void {
	const run = running.get(root);
	if (!run) return;
	running.delete(root);
	run.watch?.disconnect();
	for (const move of run.moves) move.cancel();
}

/** Where each part is drawn, from the row's own corner, so a scroll between two reads is not a move. */
function read(root: HTMLElement): Layout {
	const box = root.getBoundingClientRect();
	const spot = (el: Element): Spot => {
		const r = el.getBoundingClientRect();
		return { x: r.left - box.left, y: r.top - box.top, h: r.height };
	};
	const layout: Layout = {
		width: box.width,
		foot: box.height + (Number.parseFloat(getComputedStyle(root).marginBottom) || 0),
		heads: new Map(),
		panels: new Map(),
		groups: new Map()
	};
	for (const group of root.children) {
		if (!(group instanceof HTMLElement)) continue;
		const head = group.querySelector<HTMLElement>(':scope > .qm-group-head');
		const panel = group.querySelector<HTMLElement>(':scope > .qm-group-panel');
		// The bibliography's button stands in the row with no section to open, and rides as a header.
		layout.heads.set(head ?? group, spot(head ?? group));
		if (!head || !panel) continue;
		layout.groups.set(group, spot(group));
		layout.panels.set(panel, spot(panel));
	}
	return layout;
}

const px = (n: number): string => `${n}px`;
const shift = (x: number, y: number): string => `translate(${x}px, ${y}px)`;

/**
 * Run `change`, which lays the sections out as they end, and draw each part there from where it
 * was drawn before: a header across to its new place, the fields of a section opening or shutting
 * through their height, and what stands under the row along with them.
 *
 * Read before the change, the parts are where a glide still under way had them, so a second press
 * carries on from the frame it landed on.
 *
 * A section that shuts is a pill's width at once, and its fields would fold to that width on the
 * way out. For the length of the glide they are held at the row's width from the row's edge,
 * measured here; the row changing width ends the glide, since the measure is then stale.
 */
export function glide(root: HTMLElement | undefined, change: () => void): void {
	const ms = root && motionMs(root);
	if (!root || !ms) return void change();

	const before = read(root);
	change();
	flushSync();
	still(root);
	const rest = read(root);

	const timing: KeyframeAnimationOptions = {
		duration: ms,
		easing: rungStyle(root).getPropertyValue('--_qm-ease-reverse').trim() || 'ease'
	};
	const rtl = getComputedStyle(root).direction === 'rtl';
	const moves: Animation[] = [];
	/** The sections shutting, and how far each stands in from the row's edge. */
	const shutting = new Map<HTMLElement, number>();

	// An engine that refuses a frame leaves the sections as they end, which is where they are.
	try {
		for (const [panel, now] of rest.panels) {
			const was = before.panels.get(panel);
			const group = panel.parentElement;
			if (!was || !group || Math.abs(was.h - now.h) < 1) continue;
			if (group.classList.contains('qm-open')) {
				moves.push(panel.animate({ height: [px(was.h), px(now.h)] }, timing));
				continue;
			}
			const at = rest.groups.get(group);
			if (!at) continue;
			const lead = rtl ? rest.width - at.x - group.getBoundingClientRect().width : at.x;
			shutting.set(group, rtl ? lead : -lead);
			// A header that stood under these fields and lands over them crosses their foot on its way
			// up: the foot is drawn back by as much, so the header rides its edge.
			let cover = 0;
			for (const [head, lands] of rest.heads) {
				const stood = before.heads.get(head);
				if (stood && stood.y >= was.y + was.h - 1 && lands.y < now.y - 0.5)
					cover = Math.max(cover, now.y - lands.y);
			}
			const hang = {
				gridTemplateRows: '1fr',
				width: px(rest.width),
				[rtl ? 'marginRight' : 'marginLeft']: px(-lead),
				[rtl ? 'marginLeft' : 'marginRight']: px(-rest.width)
			};
			const frames: Keyframe[] = [
				{ ...hang, height: px(was.h) },
				{ ...hang, height: '0px' }
			];
			// Drawn back and not made shorter: what stands under the fields follows their height,
			// and would close on the header riding the edge.
			if (cover > 0) {
				frames[0].clipPath = 'inset(-100vmax -100vmax 0px)';
				frames[1].clipPath = `inset(-100vmax -100vmax ${px(cover)})`;
			}
			moves.push(panel.animate(frames, timing));
		}

		// With the heights back where they were drawn, what is left between the two layouts is the
		// reflow: which row a header stands in, and where along it.
		const first = read(root);
		const slide = (el: HTMLElement, x: number, y: number, pseudo?: string, fade = false): void => {
			if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && !fade) return;
			const frames: Keyframe[] = [{ transform: shift(x, y) }, { transform: shift(0, 0) }];
			if (fade) {
				frames[0].opacity = 1;
				frames[1].opacity = 0;
				frames[1].transform = shift(x, 0);
			}
			moves.push(el.animate(frames, pseudo ? { ...timing, pseudoElement: pseudo } : timing));
		};
		for (const [head, to] of first.heads) {
			const from = before.heads.get(head);
			if (from) slide(head, from.x - to.x, from.y - to.y);
		}
		for (const [panel, to] of first.panels) {
			const from = before.panels.get(panel);
			const group = panel.parentElement;
			if (!from || !group) continue;
			const lead = shutting.get(group);
			const open = group.classList.contains('qm-open');
			if (!open && lead === undefined) continue;
			const rise = from.y - to.y;
			slide(panel, 0, rise);
			// The line stands by the fields: with them as they rise, and out with them as they shut.
			if (open) slide(group, 0, rise, '::before');
			else slide(group, lead ?? 0, rise, '::before', true);
		}
		const foot = before.foot - first.foot;
		if (Math.abs(foot) >= 0.5)
			moves.push(
				root.animate({ marginBottom: [px(foot), '0px'] }, { ...timing, composite: 'add' })
			);
	} catch {
		for (const move of moves) move.cancel();
		return;
	}

	if (!moves.length) return;
	let watch: ResizeObserver | undefined;
	if (shutting.size && typeof ResizeObserver === 'function') {
		let width: number | undefined;
		watch = new ResizeObserver(([entry]) => {
			if (!entry) return;
			width ??= entry.contentRect.width;
			if (Math.abs(entry.contentRect.width - width) >= 1) still(root);
		});
		watch.observe(root);
	}
	const run: Run = { moves, watch };
	running.set(root, run);
	void Promise.allSettled(moves.map((move) => move.finished)).then(() => {
		if (running.get(root) === run) still(root);
	});
}
