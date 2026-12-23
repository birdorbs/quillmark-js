// `createPreview` composes paint.ts, bridge.ts and viewport.ts over one session. A pure view:
// it never calls `session.apply`; the consumer hands the resulting `ChangeSet` to `refresh`.
import type { ChangeSet } from '@quillmark/wasm';
import type { DocPath, Landing, Place } from '../core/address.js';
import { reportError, errorMessage, type EditorErrorHandler } from '../core/errors.js';
import type { PreviewSession } from '../core/session.js';
import { createPaintLoop, type PageSlot, type PaintLoop } from './paint.js';
import { createBridge, type BridgeController, type HeldTrip } from './bridge.js';
import { createViewport, type Strip } from './viewport.js';
import { cutWashes, washField, washing } from './wash.js';
import { createHover, type HoverController } from './hover.js';
import { cutMarks, markField } from './mark.js';
import { mergePreviewStrings, type PreviewStringsInput } from './strings.js';

export interface PreviewOptions {
	/** The element the preview mounts into; becomes the scroll viewport. */
	container: HTMLElement;
	/** Pages kept painted beyond the visible band. Default 1. */
	margin?: number;
	/**
	 * A click resolved to an address ({@link Landing}): a caret where the compile tracks the
	 * content under the point, the field alone where it tracks only the placement. Does not fire
	 * where it tracks neither. Given, a mouse resting on the page tints the field a click there
	 * would land in.
	 */
	onPick?(at: Landing): void;
	/**
	 * A page paint the backend refused ({@link EditorErrorHandler}); the error message state shows
	 * either way.
	 */
	onError?: EditorErrorHandler;
	/** The surface's strings; unset keys take the package's English. */
	strings?: PreviewStringsInput;
	/**
	 * Called with {@link PreviewController.layers} whenever the pages they lie over are rebuilt: a
	 * page count that changed, or another session.
	 */
	onLayers?(layers: readonly HTMLElement[]): void;
}

export interface PreviewController {
	/** Repaint `dirtyPages ∩ visible` and re-locate the followed caret; the only
	 *  apply-driven hop. */
	refresh(change: ChangeSet): void;
	/**
	 * Scroll `field`'s first box into view, and end any follow it outranks. `false` when this
	 * compile places nothing at that address; the preview has no schema to tell that from a
	 * misnamed field.
	 */
	scrollToField(field: DocPath): boolean;
	/**
	 * Bring the caret at `at` into view; the pane moves only when the caret has left the fold.
	 * Takes the editor's `onCaretMove` payload, so `onCaretMove={preview.focusPosition}` wires it.
	 * Located at the next animation frame, once for every call before it, against the latest `at`.
	 */
	focusPosition(at: Place): void;
	/**
	 * Follow `field` where there is no caret to follow: bring it into view now and at each
	 * recompile, moving only while none of its boxes is in view, and then to the nearest. `'recompile'`
	 * waits for the next one, for a field whose edit the page does not show yet. A caret already
	 * followed in the same field is the finer of the two and stands.
	 */
	followField(field: DocPath, from?: 'now' | 'recompile'): void;
	/**
	 * Play the arrival wash over every box this compile places at `field`, and move nothing: no
	 * scroll, and the follow stands. `false` when this compile places nothing at that address.
	 */
	washField(field: DocPath): boolean;
	/**
	 * Mark `field`'s place on the page, in place of any mark standing, until the next call;
	 * `undefined` clears it. The mark is re-placed at every recompile and moves nothing. `false`
	 * when this compile places nothing at that address, which a later compile may: the field stays
	 * the one marked.
	 */
	markField(field: DocPath | undefined): boolean;
	/**
	 * End the follow: the pane stays where the user left it until the next `focusPosition`. Wire
	 * `onActiveLeafChange={preview.endFollow}`; a form control reports no caret, so unwired the
	 * follow keeps pulling the pane back to the leaf the focus left. A reader scrolling the pane
	 * ends it too.
	 */
	endFollow(): void;
	/**
	 * Draw every page at `zoom`, a fraction of actual size (`1` is 100%), held between the pane's
	 * floor and 300%; `undefined` is the default, the widest page fitting the pane's width up to
	 * 125%.
	 */
	setZoom(zoom: number | undefined): void;
	/** The zoom the pages hold to, as `setZoom` takes it: `undefined` at the default fit. */
	zoom(): number | undefined;
	/**
	 * One plane per page, over its raster and under the preview's own tints, for a host to fill.
	 * It scales with its page and takes no pointer except through what the host puts in it, and a
	 * click or a resting pointer on that is the host's: no `onPick`, no tint. A page is an `img` to
	 * a screen reader, and a `group` while its plane holds anything, since an image's children are
	 * dropped.
	 */
	layers(): readonly HTMLElement[];
	/**
	 * The colour drawn on `page` at (`x`, `y`), in PDF points from its bottom left, for a host whose
	 * plane covers the page there. `undefined` where the page is not painted.
	 */
	paperAt(page: number, x: number, y: number): string | undefined;
	/**
	 * Stand the zoom pill over a strip the host draws across the pane's foot, given by its top and
	 * bottom in client coordinates; `undefined` puts the pill back. A strip that moves is given again.
	 */
	keepClear(strip: Strip | undefined): void;
	/**
	 * Show `next` in place of the session the preview was showing, every page repainted from it.
	 * The zoom, the scroll and the followed caret stand, so a host reopening the document in
	 * another quill keeps the reader where they were. The replaced session stays the host's to free.
	 */
	setSession(next: PreviewSession): void;
	destroy(): void;
}

const CONTAINER_CLASS = 'qm-preview';
const MESSAGE_CLASS = 'qm-preview-message';
const EMPTY_CLASS = 'qm-preview-empty';
const ERROR_CLASS = 'qm-preview-error';
const LIVE_CLASS = 'qm-preview-live';
/** How long the pane's state holds before it is spoken: a recompile over a page that still fails
 *  clears the message and raises it again, and that is no change to hear. */
const SPOKEN_MS = 500;
/** How long an entered field waits for its caret, which a prose leaf reports a few frames after its
 *  focus and which is the one trip to make. */
const CARET_MS = 100;
/** The keys that scroll a focused pane. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

export function createPreview(initial: PreviewSession, opts: PreviewOptions): PreviewController {
	let session = initial;
	let destroyed = false;
	const container = opts.container;
	const margin = opts.margin ?? 1;
	const t = mergePreviewStrings(opts.strings);
	container.classList.add(CONTAINER_CLASS);
	// The pane is a tab stop (`viewport.ts`), so it is a named region a focus lands in; a
	// role or a name the consumer gave the container stands.
	const ownsRole = !container.hasAttribute('role');
	const ownsName =
		!container.hasAttribute('aria-label') && !container.hasAttribute('aria-labelledby');
	if (ownsRole) container.setAttribute('role', 'region');
	if (ownsName) container.setAttribute('aria-label', t.previewLabel);

	// What a screen reader hears of the message below. The region stands empty from the mount,
	// since one inserted with its text already in it may not be heard, and takes the message once
	// it has held still. Pages standing again are said only after a message was, and the state a
	// mount starts from is not a change, so a fresh seed's empty pane says nothing. Hidden by its
	// own style rather than a sheet's, as a slot is drawn (`paint.ts`), so it leaves no ink where
	// no sheet reaches it (INVARIANTS §"The preview").
	const live = document.createElement('div');
	live.className = LIVE_CLASS;
	live.setAttribute('role', 'status');
	Object.assign(live.style, {
		position: 'absolute',
		width: '1px',
		height: '1px',
		overflow: 'hidden',
		clipPath: 'inset(50%)',
		whiteSpace: 'nowrap'
	});
	container.appendChild(live);
	let heard = session.pageCount === 0 ? t.noPages : '';
	let settling: ReturnType<typeof setTimeout> | undefined;
	function settle(): void {
		clearTimeout(settling);
		settling = setTimeout(() => {
			const shown = message?.textContent ?? '';
			if (shown === heard) return;
			heard = shown;
			live.textContent = shown || (live.textContent ? t.restored : '');
		}, SPOKEN_MS);
	}

	// One element, restamped: the message states are mutually exclusive.
	let message: HTMLElement | undefined;
	function showMessage(text: string, state: string): void {
		if (!message) {
			message = document.createElement('div');
			container.appendChild(message);
		}
		message.className = `${MESSAGE_CLASS} ${state}`;
		message.textContent = text;
		settle();
	}
	function hideMessage(): void {
		message?.remove();
		message = undefined;
		settle();
	}

	// A paint that throws is caught per slot and surfaced through the message rather than aborting
	// the observer callback mid-sweep.
	const paintLoop: PaintLoop = createPaintLoop(initial, container, margin, (page, err) => {
		reportError(opts.onError, {
			code: 'paint-failed',
			severity: 'error',
			message: `painting page ${page} failed: ${errorMessage(err)}`,
			cause: err,
			page
		});
		showMessage(t.renderFailed, ERROR_CLASS);
	});
	// A read of the session outside a paint that threw, which is the session's trap once the
	// build has trapped: reported as the paint failing, since no page paints after it.
	function fault(err: unknown): void {
		reportError(opts.onError, {
			code: 'paint-failed',
			severity: 'error',
			message: `reading the session failed: ${errorMessage(err)}`,
			cause: err
		});
		showMessage(t.renderFailed, ERROR_CLASS);
	}
	function guarded<T>(read: () => T, otherwise: T): T {
		try {
			return read();
		} catch (err) {
			fault(err);
			return otherwise;
		}
	}
	// Rebuilt whenever the page count changes: the listeners are per slot and slots are swapped on
	// reconcile.
	let bridge: BridgeController | undefined;
	let hover: HoverController | undefined;
	// Outlives the bridge rebuild, so a trip held for a pane with no box crosses it.
	const held: HeldTrip = {};

	function attach(): void {
		const from = session;
		// What a Worker answers late is of the session it was asked of: a pick outlives the bridge a
		// page count rebuilds, and nothing outlives the session shown or the preview.
		const current = (): boolean => !destroyed && from === session;
		const failed = (err: unknown): void => {
			if (current()) fault(err);
		};
		const pick =
			opts.onPick &&
			((at: Landing): void => {
				if (current()) opts.onPick?.(at);
			});
		bridge = createBridge(from, container, paintLoop.slots, pick, held, failed);
		if (pick) hover = createHover(from, container, paintLoop.slots, failed);
	}
	function detach(): void {
		bridge?.destroy();
		bridge = undefined;
		hover?.destroy();
		hover = undefined;
	}

	let marked: DocPath | undefined;
	function mark(): boolean {
		const field = marked;
		if (field === undefined) {
			cutMarks(paintLoop.slots);
			return false;
		}
		return guarded(() => markField(session, paintLoop.slots, field), false);
	}

	function render(pageCount: number, dirtyPages: readonly number[]): void {
		if (pageCount === 0) {
			paintLoop.refresh([], 0);
			detach();
			showMessage(t.noPages, EMPTY_CLASS);
			lend();
			return;
		}
		// Clear the message before painting so an error from this paint is not clobbered.
		const countChanged = pageCount !== paintLoop.slots.length;
		hideMessage();
		paintLoop.refresh(dirtyPages, pageCount);
		for (const slot of paintLoop.slots) {
			nameRole(slot);
			laid.observe(slot.layer, { childList: true });
			slot.el.setAttribute('aria-label', t.pageLabel(slot.page + 1, pageCount));
		}
		if (countChanged || !bridge) {
			detach();
			attach();
		}
		lend();
	}

	const nameRole = ({ el, layer }: PageSlot): void =>
		el.setAttribute('role', layer.childElementCount ? 'group' : 'img');
	const laid = new MutationObserver(() => paintLoop.slots.forEach(nameRole));

	// The planes last handed out: a slot is rebuilt only with the page count or the session.
	let lent: { session: PreviewSession; count: number } | undefined;
	function lend(): void {
		const count = paintLoop.slots.length;
		if (lent?.session === session && lent.count === count) return;
		lent = { session, count };
		opts.onLayers?.(paintLoop.slots.map((slot) => slot.layer));
	}

	// Built before the first bridge so its ResizeObserver fires first: a re-shown pane re-fits
	// before the bridge runs a held trip.
	const viewport = createViewport(container, paintLoop.slots, paintLoop.setScale, t.resetZoom);
	render(session.pageCount, []);
	viewport.update();

	// The last caret the editor reported, re-located after every recompile: `session.locate`
	// answers against the last compiled layout, so a caret typed past it no-ops until the recompile
	// lands.
	let followed: Place | { field: DocPath; pos?: undefined } | undefined;
	// A caret move is reported per keystroke, and a `locate` costs in proportion to the page count,
	// so the moves of one frame share one locate. `refresh` locates at once and supersedes it.
	let pending: number | undefined;
	let entering: ReturnType<typeof setTimeout> | undefined;
	function follow(arriving = false): void {
		cancelFollow();
		if (!followed) return;
		const { field, pos } = followed;
		guarded(
			() =>
				pos === undefined
					? bridge?.followField(field, arriving)
					: bridge?.focusPosition(field, pos, arriving),
			undefined
		);
	}
	function cancelFollow(): void {
		if (pending !== undefined) cancelAnimationFrame(pending);
		pending = undefined;
		clearTimeout(entering);
		entering = undefined;
		bridge?.cancel();
	}
	function endFollow(): void {
		followed = undefined;
		cancelFollow();
	}

	// The reader's own scroll. Read off what a hand does rather than off `scroll`, which a trip
	// fires too.
	const byHand = (ev: Event): void => {
		// A press on the pane itself, not on a page, is on its scrollbar; a key in something a host
		// put on a page is that thing's.
		if ((ev.type === 'pointerdown' || ev.type === 'keydown') && ev.target !== container) return;
		if (ev instanceof KeyboardEvent && !SCROLL_KEYS.has(ev.key)) return;
		endFollow();
	};
	const HAND = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
	for (const type of HAND) container.addEventListener(type, byHand, { passive: true });

	return {
		refresh(change) {
			// A plane is laid at the layout it washed; a recompile may have moved the ink under it.
			const arriving = !!followed && washing(paintLoop.slots, followed.field);
			cutWashes(paintLoop.slots);
			hover?.clear();
			render(change.pageCount, change.dirtyPages);
			viewport.update();
			mark();
			follow(arriving);
		},
		scrollToField(field) {
			const placed = guarded(() => bridge?.scrollToField(field) ?? false, false);
			// The hop outranks the follow, which would otherwise pull the pane back at the next
			// recompile.
			if (placed) {
				followed = undefined;
				cancelFollow();
			}
			return placed;
		},
		focusPosition(at) {
			followed = at;
			clearTimeout(entering);
			entering = undefined;
			pending ??= requestAnimationFrame(() => follow());
		},
		followField(field, from = 'now') {
			if (followed?.field === field && followed.pos !== undefined) return;
			cancelFollow();
			followed = { field };
			if (from === 'now') entering = setTimeout(follow, CARET_MS);
		},
		washField(field) {
			return guarded(() => washField(session, paintLoop.slots, field), false);
		},
		markField(field) {
			marked = field;
			return mark();
		},
		endFollow,
		setZoom(zoom) {
			viewport.setZoom(zoom);
		},
		zoom: () => viewport.zoom(),
		layers: () => paintLoop.slots.map((slot) => slot.layer),
		paperAt: (page, x, y) => paintLoop.paperAt(page, x, y),
		keepClear: (strip) => viewport.keepClear(strip),
		setSession(next) {
			if (next === session) return;
			cutWashes(paintLoop.slots);
			session = next;
			paintLoop.setSession(next);
			// The bridge reads the session it was built over.
			detach();
			const count = guarded(() => next.pageCount, 0);
			const every = Array.from({ length: count }, (_, i) => i);
			render(count, every);
			viewport.update();
			mark();
			follow();
		},
		destroy() {
			destroyed = true;
			for (const type of HAND) container.removeEventListener(type, byHand);
			cancelFollow();
			detach();
			laid.disconnect();
			cutMarks(paintLoop.slots);
			viewport.destroy();
			paintLoop.destroy();
			hideMessage();
			clearTimeout(settling);
			live.remove();
			container.classList.remove(CONTAINER_CLASS);
			if (ownsRole) container.removeAttribute('role');
			if (ownsName) container.removeAttribute('aria-label');
		}
	};
}
