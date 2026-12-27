// @vitest-environment jsdom
// The resting pointer, against a stubbed session: jsdom lays nothing out, so the page box and the
// tinted planes' boxes are stubbed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHover } from '$lib/preview/hover';
import type { FieldRegion, LiveSession } from '@quillmark/wasm';
import type { PageSlot } from '$lib/preview/paint';

const PAGE = { widthPt: 612, heightPt: 792 };
const BOX: FieldRegion = { field: 'document.title', page: 0, rect: [100, 600, 300, 620] };

function slot(): PageSlot {
	const el = document.createElement('div');
	el.getBoundingClientRect = () =>
		({ left: 0, top: 0, width: PAGE.widthPt, height: PAGE.heightPt }) as DOMRect;
	document.body.appendChild(el);
	const layer = el.appendChild(document.createElement('div'));
	return { page: 0, size: PAGE, el, layer };
}

/** A session that places `document.title` at {@link BOX} and answers a pointer inside it. */
function session(): LiveSession {
	return {
		positionAt: () => undefined,
		fieldAt: (_page: number, x: number, y: number) =>
			x >= BOX.rect[0] && x <= BOX.rect[2] && y >= BOX.rect[1] && y <= BOX.rect[3]
				? BOX.field
				: undefined,
		fieldBoxes: (field: string) => (field === BOX.field ? [BOX] : []),
		regions: () => []
	} as unknown as LiveSession;
}

function move(el: HTMLElement, x: number, y: number, pointerType = 'mouse'): void {
	const ev = new MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true });
	Object.defineProperty(ev, 'pointerType', { value: pointerType });
	el.dispatchEvent(ev);
}

const tints = (el: HTMLElement): number => el.querySelectorAll('.qm-preview-hover').length;
const rested = (): void => void vi.runOnlyPendingTimers();
/** A viewport point inside {@link BOX}: the page is drawn at one px a point, Y flipped. */
const INSIDE = { x: 200, y: PAGE.heightPt - 610 };

describe('a pointer on the page', () => {
	let page: PageSlot;
	let container: HTMLElement;
	beforeEach(() => {
		vi.useFakeTimers();
		container = document.createElement('div');
		page = slot();
	});
	afterEach(() => void vi.useRealTimers());

	it('tints nothing while it moves, and the field under it once it rests', () => {
		const hover = createHover(session(), container, [page], () => {});
		move(page.el, INSIDE.x, INSIDE.y);
		expect(tints(page.el)).toBe(0);
		rested();
		expect(tints(page.el)).toBe(1);
		expect(page.el.classList.contains('qm-preview-pick')).toBe(true);
		hover.destroy();
	});

	it('drops the tint when the pointer moves onto what a host put in the lent plane', () => {
		const hover = createHover(session(), container, [page], () => {});
		move(page.el, INSIDE.x, INSIDE.y);
		rested();
		expect(tints(page.el)).toBe(1);
		move(page.layer.appendChild(document.createElement('button')), INSIDE.x, INSIDE.y);
		rested();
		expect(tints(page.el)).toBe(0);
		hover.destroy();
	});

	it('drops the tint when the pointer leaves the page, and when the pages scroll', () => {
		const hover = createHover(session(), container, [page], () => {});
		for (const leave of [
			() => page.el.dispatchEvent(new Event('pointerleave')),
			() => container.dispatchEvent(new Event('scroll'))
		]) {
			move(page.el, INSIDE.x, INSIDE.y);
			rested();
			expect(tints(page.el)).toBe(1);
			leave();
			expect(tints(page.el)).toBe(0);
		}
		hover.destroy();
	});

	it('answers a mouse alone', () => {
		const hover = createHover(session(), container, [page], () => {});
		move(page.el, INSIDE.x, INSIDE.y, 'touch');
		rested();
		expect(tints(page.el)).toBe(0);
		hover.destroy();
	});
});
