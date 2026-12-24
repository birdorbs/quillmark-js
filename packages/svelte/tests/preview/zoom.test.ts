// The zoom's rules as relations over a pane and page sizes, so retuned constants leave them green.
import { describe, it, expect } from 'vitest';
import {
	ACTUAL,
	STEPS,
	fitZoom,
	floorZoom,
	glide,
	stepZoom,
	type Glide
} from '$lib/preview/zoom.js';

const portrait = { widthPt: 612, heightPt: 792 };
const landscape = { widthPt: 792, heightPt: 612 };
const panes = [
	{ width: 320, height: 640 },
	{ width: 560, height: 760 },
	{ width: 900, height: 760 },
	{ width: 2400, height: 1400 }
];

describe('the default zoom', () => {
	it('fits the widest page, so a mixed document draws every page at one scale', () => {
		const pane = panes[1];
		const zoom = fitZoom([portrait, landscape, portrait], pane);
		expect(zoom * ACTUAL * landscape.widthPt).toBeCloseTo(pane.width, 6);
		expect(zoom * ACTUAL * portrait.widthPt).toBeLessThan(pane.width);
	});
});

describe('the zoom-out floor', () => {
	for (const pane of panes)
		for (const pages of [[portrait], [landscape], [portrait, landscape]])
			it(`shows every page whole and never passes the default (${pane.width}×${pane.height}, ${pages.length} sizes)`, () => {
				const floor = floorZoom(pages, pane);
				expect(floor).toBeLessThanOrEqual(fitZoom(pages, pane));
				for (const p of pages) {
					expect(floor * ACTUAL * p.widthPt).toBeLessThanOrEqual(pane.width);
					expect(floor * ACTUAL * p.heightPt).toBeLessThanOrEqual(pane.height);
				}
			});
});

// A fit on 100% leaves the ladder and the holds as `STEPS` and 100% alone.
const onLevel = 1;

describe('stepping', () => {
	it('lands on the next level from between two', () => {
		const between = (STEPS[3] + STEPS[4]) / 2;
		expect(stepZoom(between, 1, 0, onLevel)).toBe(STEPS[4]);
		expect(stepZoom(between, -1, 0, onLevel)).toBe(STEPS[3]);
	});

	it('skips levels under the floor and stops at it', () => {
		const floor = (STEPS[1] + STEPS[2]) / 2;
		expect(stepZoom(STEPS[3], -1, floor, onLevel)).toBe(STEPS[2]);
		expect(stepZoom(STEPS[2], -1, floor, onLevel)).toBe(floor);
		expect(stepZoom(floor, -1, floor, onLevel)).toBe(floor);
	});
});

describe('a continuous gesture', () => {
	const at = (z: number): Glide => ({ raw: z, shown: z, slack: 0 });

	it('stops at 100% when one event crosses it, from either side', () => {
		expect(glide(at(0.8), 1.3, 0, onLevel).shown).toBe(1);
		expect(glide(at(1.3), 0.8, 0, onLevel).shown).toBe(1);
	});

	it('leaves 100% once a run of small events carries it far enough', () => {
		let run = at(1);
		const shown = new Set<number>();
		for (let i = 0; i < 20; i++) {
			run = glide(run, run.raw * 1.01, 0, onLevel);
			shown.add(run.shown);
		}
		expect(shown.has(1)).toBe(true);
		expect(run.shown).toBeGreaterThan(1);
	});

	it('turns back out of a hold as soon as the gesture reverses', () => {
		let run = at(1);
		for (let i = 0; i < 3; i++) run = glide(run, run.raw * 1.01, 0, onLevel);
		expect(run.shown).toBe(1);
		run = glide(run, run.raw / 1.01, 0, onLevel);
		expect(run.shown).toBe(1);
	});
});
