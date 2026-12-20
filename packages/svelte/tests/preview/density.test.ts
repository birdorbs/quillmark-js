// @vitest-environment jsdom
// The raster is denser than the display where the display alone would leave small text soft, and
// a large page on a dense display is painted no denser than small text needs.
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { createPreview } from '$lib/preview/controller';
import type { LiveSession } from '@quillmark/wasm';
import { FakeIO, mockSession, stubPaintGlobals } from '../helpers/session.js';

beforeAll(stubPaintGlobals);

const dpr = window.devicePixelRatio;
afterEach(() => {
	Object.defineProperty(window, 'devicePixelRatio', { value: dpr, configurable: true });
});

type Size = { widthPt: number; heightPt: number };
const LETTER: Size = { widthPt: 612, heightPt: 792 };
const SMALL: Size = { widthPt: 300, heightPt: 400 };
const LARGE: Size = { widthPt: 1200, heightPt: 1500 };
const POSTER: Size = { widthPt: 2400, heightPt: 3000 };

function densityAt(ratio: number, size: Size = LETTER): number {
	Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true });
	let density = 0;
	const session = {
		...mockSession(),
		pageSize: () => size,
		// jsdom lays no box out, so the layout scale is 1 and the scale is the density alone.
		paint: (_ctx: unknown, _page: number, scale: number) => {
			density = scale;
		}
	} as unknown as LiveSession;
	const container = document.createElement('div');
	document.body.appendChild(container);
	const preview = createPreview(session, { container });
	FakeIO.last!.report(true);
	preview.destroy();
	container.remove();
	return density;
}

describe('preview raster density', () => {
	it('supersamples a 1× or fractional display', () => {
		expect(densityAt(1)).toBeGreaterThan(1);
		expect(densityAt(1.25)).toBeGreaterThan(1.25);
		expect(densityAt(1)).toBe(densityAt(1.5));
	});

	it('paints a dense display at its own ratio', () => {
		expect(densityAt(3, SMALL)).toBe(3);
	});

	it('paints a large page on a dense display as densely as a 2× one', () => {
		expect(densityAt(3, LARGE)).toBeLessThan(3);
		expect(densityAt(3, LARGE)).toBe(densityAt(2, LARGE));
	});

	it('paints a page too large for one canvas below the supersampled density', () => {
		expect(densityAt(2, POSTER)).toBeLessThan(densityAt(2, SMALL));
	});
});
