// The paint + scroll-virtualization loop: one <canvas> per visible-plus-margin page, mounted and
// unmounted as the container scrolls (`session.paint` re-rasterizes in full every call, so a canvas
// is never pooled across pages). Builds the page slots bridge.ts listens on, caches `pageSize`, and
// reconciles the slot count across an `apply`. Every slot is drawn at the one scale `setScale`
// hands it, and a scale change or DPR change repaints mounted pages.
import type { PageSize } from '@quillmark/wasm';
import { take, type PreviewSession } from '../core/session.js';

/** One page's DOM slot: the box bridge.ts measures against, plus its cached geometry. */
export interface PageSlot {
	readonly page: number;
	readonly size: PageSize;
	readonly el: HTMLElement;
	/** A plane over the page, lent to the host: the preview puts nothing in it. */
	readonly layer: HTMLElement;
}

/** Whether `ev` came from what a host put in `slot`'s lent plane, which owns its pointer. */
export function lentTo(slot: PageSlot | undefined, ev: Event): boolean {
	return (
		ev.target instanceof Node && ev.target !== slot?.layer && !!slot?.layer.contains(ev.target)
	);
}

export interface PaintLoop {
	/** Live view of the current per-page slots; same array identity for the loop's life. */
	readonly slots: readonly PageSlot[];
	/** Reconcile slot count to `pageCount`, re-cache geometry, repaint mounted `dirtyPages`. */
	refresh(dirtyPages: readonly number[], pageCount: number): void;
	/** Read every page from `next` from here on; the caller's next `refresh` repaints them. */
	setSession(next: PreviewSession): void;
	/**
	 * Draw every page at `scale` CSS px per PDF pt and repaint the mounted ones on the next frame,
	 * or once `settle` ms pass without another call (a gesture's request, the stretched raster
	 * standing in).
	 */
	setScale(scale: number, settle?: number): void;
	/** The colour `page`'s raster holds at (`x`, `y`) in PDF points, bottom-left origin. */
	paperAt(page: number, x: number, y: number): string | undefined;
	destroy(): void;
}

const PAGE_GAP = 'var(--_qm-space-4)';

// The least raster density, in device pixels per CSS pixel: glyphs rasterize unhinted, so a 1× or
// fractional raster smears small text where a 2× one downsamples cleanly.
const MIN_DENSITY = 2;

// A page is painted whole on the page's thread, at a cost that grows with its pixels, and a zoomed
// page on a phone's 3× screen asks for tens of millions. So past `DENSE_RASTER_PX` a raster drops
// from the screen's density toward `MIN_DENSITY`, and none holds more than `MAX_RASTER_PX`, the
// most iOS Safari drew a canvas at before 18.
const DENSE_RASTER_PX = 2 ** 22;
const MAX_RASTER_PX = 2 ** 24;

export function createPaintLoop(
	initial: PreviewSession,
	container: HTMLElement,
	margin: number,
	// Notified when a slot's `session.paint` fails; the failure is swallowed so one bad page never
	// aborts the band sweep.
	onPaintError?: (page: number, err: unknown) => void
): PaintLoop {
	// The IntersectionObserver root must be a scrollable ancestor of the slots; a consumer's own
	// choice stands.
	const computed = getComputedStyle(container);
	if (computed.overflowY === 'visible') container.style.overflowY = 'auto';
	if (computed.position === 'static') container.style.position = 'relative';

	let session = initial;
	const slots: PageSlot[] = [];
	const pageByEl = new Map<Element, number>();
	const canvases = new Map<number, HTMLCanvasElement>();
	// The raster scale each mounted canvas was last painted at, so a repaint skips one
	// already sharp at the scale it would take.
	const rastered = new Map<number, number>();
	const visible = new Set<number>();
	// Unset until the pane has had a box to fit: a slot fills the pane's width meanwhile.
	let scale: number | undefined;

	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const idx = pageByEl.get(entry.target);
				if (idx === undefined) continue;
				if (entry.isIntersecting) visible.add(idx);
				else visible.delete(idx);
			}
			updateBand();
		},
		{ root: container, threshold: 0 }
	);

	function makeSlot(page: number): PageSlot {
		const size = session.pageSize(page);
		// The paper edge is where `--_qm-surface` meets the container's `--_qm-surface-sunken`; no
		// stroke is drawn (INVARIANTS §Styling).
		const el = document.createElement('div');
		// Not `.qm-page`: that is the preset's page baseline, whose `color-scheme` a slot must not
		// take inside a mounted root (`core/theme.css`).
		el.className = 'qm-page-slot';
		el.dataset.page = String(page);
		// `flex: none` keeps the flex column from shrinking a page; auto inline margins centre a
		// narrower page and overflow a wider one to the scrollable side.
		Object.assign(el.style, {
			position: 'relative',
			boxSizing: 'border-box',
			flex: 'none',
			marginInline: 'auto',
			aspectRatio: `${size.widthPt} / ${size.heightPt}`,
			background: 'var(--_qm-surface)'
		});
		sizeSlot(el, size);
		if (page > 0) el.style.marginTop = PAGE_GAP;
		// After the last slot: the zoom pill's dock is a child too.
		const last = slots.at(-1)?.el;
		if (last) last.after(el);
		else container.prepend(el);
		// A query container, so what a host places in the plane sizes in `cqw` against the page's
		// drawn width and follows every zoom with no script. It takes no pointer itself: a click
		// between a host's elements reaches the page.
		const layer = document.createElement('div');
		layer.className = 'qm-page-layer';
		Object.assign(layer.style, {
			position: 'absolute',
			inset: '0',
			containerType: 'inline-size',
			pointerEvents: 'none'
		});
		el.appendChild(layer);
		pageByEl.set(el, page);
		observer.observe(el);
		return { page, size, el, layer };
	}

	function sizeSlot(el: HTMLElement, size: PageSize): void {
		el.style.width = scale === undefined ? '100%' : `${size.widthPt * scale}px`;
	}

	// Device px per PDF pt: the layout scale, else the slot's own width, times density.
	function rasterScale(slot: PageSlot): number {
		const layoutScale = scale ?? (slot.el.clientWidth || slot.size.widthPt) / slot.size.widthPt;
		const area = slot.size.widthPt * slot.size.heightPt;
		const css = area * layoutScale ** 2;
		const screen = Math.max(window.devicePixelRatio || 1, MIN_DENSITY);
		const density = Math.min(screen, Math.max(MIN_DENSITY, Math.sqrt(DENSE_RASTER_PX / css)));
		return Math.min(layoutScale * density, Math.sqrt(MAX_RASTER_PX / area));
	}

	function paintSlot(slot: PageSlot): void {
		let canvas = canvases.get(slot.page);
		if (!canvas) {
			canvas = document.createElement('canvas');
			canvas.className = 'qm-page-canvas';
			Object.assign(canvas.style, {
				position: 'absolute',
				inset: '0',
				display: 'block',
				width: '100%',
				height: '100%'
			});
		}
		// Bail before registering so `updateBand` retries rather than keeping a blank page.
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		if (!canvases.has(slot.page)) {
			slot.el.insertBefore(canvas, slot.el.firstChild);
			canvases.set(slot.page, canvas);
		}
		const at = rasterScale(slot);
		// Recorded as asked for, so a repaint asks for no raster a Worker is already drawing.
		rastered.set(slot.page, at);
		const { page } = slot;
		const from = session;
		const held = (): boolean => canvases.get(page) === canvas;
		take(
			() => from.paint(ctx, page, at),
			() => {
				// A replaced session's raster, landing after its successor's.
				if (from !== session && held()) paintSlot(slots[page]);
			},
			(err) => {
				// A page unmounted while a Worker drew it: a compile dropped it, or it left the band.
				if (from !== session || !held()) return;
				// Unmount the half-mounted canvas so the page stays a retryable unmounted slot, and let
				// the sweep move on.
				unmountPage(page);
				onPaintError?.(page, err);
			}
		);
	}

	function unmountPage(page: number): void {
		const canvas = canvases.get(page);
		if (!canvas) return;
		canvas.remove();
		canvases.delete(page);
		rastered.delete(page);
	}

	// Mount pages newly inside [min(visible)-margin, max(visible)+margin] and unmount those outside
	// it; a mounted page in the band keeps its pixels.
	function updateBand(): Set<number> {
		const painted = new Set<number>();
		if (visible.size === 0 || slots.length === 0) return painted;
		const min = Math.min(...visible);
		const max = Math.max(...visible);
		const lo = Math.max(0, min - margin);
		const hi = Math.min(slots.length - 1, max + margin);
		for (const slot of slots) {
			const inBand = slot.page >= lo && slot.page <= hi;
			if (inBand && !canvases.has(slot.page)) {
				paintSlot(slot);
				painted.add(slot.page);
			} else if (!inBand && canvases.has(slot.page)) unmountPage(slot.page);
		}
		return painted;
	}

	// Grow or shrink the slots to `pageCount`, then re-cache every page's geometry.
	function reconcile(pageCount: number): void {
		while (slots.length > pageCount) {
			const slot = slots.pop();
			if (!slot) break;
			observer.unobserve(slot.el);
			pageByEl.delete(slot.el);
			unmountPage(slot.page);
			visible.delete(slot.page);
			slot.el.remove();
		}
		while (slots.length < pageCount) {
			slots.push(makeSlot(slots.length));
		}
		for (let i = 0; i < slots.length; i++) {
			const size = session.pageSize(i);
			slots[i] = { ...slots[i], size };
			// A recompile can change a page's dimensions without changing the count.
			slots[i].el.style.aspectRatio = `${size.widthPt} / ${size.heightPt}`;
			sizeSlot(slots[i].el, size);
		}
	}

	// Slots are built on the first `refresh`: `session.pageSize` throws for a page the count
	// excludes.

	// Repaint mounted pages whose raster scale moved; a canvas stretches with its slot and goes
	// soft otherwise. The pages on screen paint first, and a page off it waits a frame for each
	// one before it, so the thread a scroll waits on is never held by more than one page it
	// cannot see.
	function repaint(): void {
		const stale = [...canvases.keys()].filter((page) => {
			const slot = slots[page];
			return slot && rastered.get(page) !== rasterScale(slot);
		});
		const shown = stale.filter((page) => visible.has(page));
		const now = shown.length ? shown : stale.slice(0, 1);
		for (const page of now) paintSlot(slots[page]);
		if (stale.length > now.length) scheduleRepaint();
	}

	// One repaint for a burst: on the next frame, or once `settle` passes with no later
	// call, a settle superseding a frame not yet run.
	let rafId = 0;
	let settleId: ReturnType<typeof setTimeout> | undefined;
	function scheduleRepaint(settle = 0): void {
		clearTimeout(settleId);
		settleId = undefined;
		if (settle > 0) {
			cancelAnimationFrame(rafId);
			rafId = 0;
			settleId = setTimeout(() => {
				settleId = undefined;
				repaint();
			}, settle);
			return;
		}
		if (rafId) return;
		rafId = requestAnimationFrame(() => {
			rafId = 0;
			repaint();
		});
	}

	// A `devicePixelRatio` change never reaches `setScale`. A `(resolution: …dppx)` query pins the
	// current ratio, so it is re-armed on each change. Guarded for jsdom, which has no
	// `matchMedia`.
	let dprQuery: MediaQueryList | undefined;
	function onDprChange(): void {
		scheduleRepaint();
		armDprListener();
	}
	function armDprListener(): void {
		if (typeof matchMedia === 'undefined') return;
		dprQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
		dprQuery.addEventListener('change', onDprChange, { once: true });
	}
	armDprListener();

	return {
		get slots() {
			return slots;
		},
		refresh(dirtyPages, pageCount) {
			reconcile(pageCount);
			// A page the band just painted is already post-apply.
			const painted = updateBand();
			for (const page of dirtyPages) {
				if (painted.has(page)) continue;
				const slot = slots[page];
				if (slot && canvases.has(page)) paintSlot(slot);
			}
		},
		setSession(next) {
			session = next;
		},
		setScale(next, settle) {
			if (next === scale) return;
			scale = next;
			for (const slot of slots) sizeSlot(slot.el, slot.size);
			scheduleRepaint(settle);
		},
		paperAt(page, x, y) {
			const canvas = canvases.get(page);
			const slot = slots[page];
			if (!canvas || !slot) return undefined;
			try {
				const k = canvas.width / slot.size.widthPt;
				const at = [Math.round(x * k), Math.round((slot.size.heightPt - y) * k)] as const;
				const [r, g, b, a] = canvas.getContext('2d')!.getImageData(...at, 1, 1).data;
				return a ? `rgb(${r} ${g} ${b})` : undefined;
			} catch {
				return undefined;
			}
		},
		destroy() {
			if (rafId) cancelAnimationFrame(rafId);
			clearTimeout(settleId);
			dprQuery?.removeEventListener('change', onDprChange);
			observer.disconnect();
			for (const page of [...canvases.keys()]) unmountPage(page);
			for (const slot of slots) slot.el.remove();
			slots.length = 0;
			pageByEl.clear();
		}
	};
}
