// The pixel<->PDF-pt transform (src/lib/preview/geometry.ts) as pure math, and against a real
// compiled session: every fieldBoxes rect -> % -> a simulated click inside it -> positionAt, so the
// forward transform and its inverse never drift apart.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
	Engine,
	type Document,
	type FieldRegion,
	type LiveSession,
	type PageSize
} from '@quillmark/wasm';
import { boxesForField, rectToPercent, clickToPdfPt } from '$lib/preview/geometry.js';
import { quill, example } from '../helpers/fixtures.js';

const engine = new Engine();

let showcaseDoc: Document;
let showcase: LiveSession;
beforeAll(async () => {
	showcaseDoc = example();
	showcase = await engine.open(quill(), showcaseDoc);
});
afterAll(() => {
	showcase.free();
	showcaseDoc.free();
});

describe('geometry: synthetic round-trip', () => {
	const pageSize: PageSize = { widthPt: 612, heightPt: 792 }; // US Letter

	it('clickToPdfPt is the exact inverse of rectToPercent, across the page and at any CSS size', () => {
		// Model a point as a zero-size rect so both directions compose through the
		// same forward transform the scroll uses; not a hand-derived inverse.
		const points: Array<[number, number]> = [
			[0, 0], // bottom-left corner
			[pageSize.widthPt, pageSize.heightPt], // top-right corner
			[pageSize.widthPt / 2, pageSize.heightPt / 2], // center
			[123.4, 567.8] // an arbitrary interior point
		];
		for (const cssW of [300, 612, 3000]) {
			const cssH = (cssW / pageSize.widthPt) * pageSize.heightPt;
			for (const [x, y] of points) {
				const pct = rectToPercent([x, y, x, y], pageSize);
				const px = (pct.left / 100) * cssW;
				const py = (pct.top / 100) * cssH;
				const pt = clickToPdfPt(px, py, cssW, cssH, pageSize);
				expect(pt.x).toBeCloseTo(x, 6);
				expect(pt.y).toBeCloseTo(y, 6);
			}
		}
	});
});

describe('geometry: against a real compiled session (showcase)', () => {
	it('every fieldBoxes rect round-trips through positionAt back to its own field, somewhere in the box', () => {
		// Not the box's geometric center: fieldBoxes unions same-page segments into
		// one rect, so a field whose content is two non-adjacent lines
		// (e.g. document.body: two disjoint line segments with a real vertical gap between
		// them) has a bounding box whose center falls in that gap, off any ink.
		const fieldNames = new Set(showcase.regions().map((r) => r.field));
		expect(fieldNames.size).toBeGreaterThan(0);
		const fractions = [0.1, 0.3, 0.5, 0.7, 0.9];
		let checked = 0;
		for (const field of fieldNames) {
			for (const box of showcase.fieldBoxes(field)) {
				const pageSize = showcase.pageSize(box.page);
				const pct = rectToPercent(box.rect, pageSize);
				const cssW = 612;
				const cssH = (cssW / pageSize.widthPt) * pageSize.heightPt;
				let hitOwnField = false;
				for (const fy of fractions) {
					for (const fx of fractions) {
						const px = ((pct.left + fx * pct.width) / 100) * cssW;
						const py = ((pct.top + fy * pct.height) / 100) * cssH;
						const pt = clickToPdfPt(px, py, cssW, cssH, pageSize);
						const hit = showcase.positionAt(box.page, pt.x, pt.y);
						if (hit?.field === field) hitOwnField = true;
					}
				}
				expect(hitOwnField, `field ${field} page ${box.page}: no grid sample hit its own ink`).toBe(
					true
				);
				checked++;
			}
		}
		expect(checked).toBeGreaterThan(0);
	});
});

describe('boxesForField', () => {
	const region = (field: string, x: number): FieldRegion =>
		({ field, page: 0, rect: [x, 10, x + 100, 30] }) as FieldRegion;

	it("takes an address's own rects together with the ones under it", () => {
		// A container is placed at both: the array's own region is the ink the plate
		// composed around its elements, and an element's is what it carries itself.
		const regions = [region('document.authors', 0), region('document.authors[0]', 200)];
		expect(boxesForField('document.authors', [], () => regions)).toEqual(regions);
		expect(boxesForField('document.authors[0]', [], () => regions)).toEqual([regions[1]]);
	});

	it('reads both boundary characters, and neither as a bare prefix', () => {
		// An element is bracketed (`keywords`, a declared array) and a nested key dotted
		// (`contact`, a declared object), so the descendant rung needs both openers.
		// A name that merely starts with one is not under it.
		const regions = [
			region('document.keywords[0]', 0),
			region('document.keywords_note', 100),
			region('document.contact.city', 200),
			region('document.contact_note', 300)
		];
		expect(boxesForField('document.keywords', [], () => regions)).toEqual([regions[0]]);
		expect(boxesForField('document.contact', [], () => regions)).toEqual([regions[2]]);
	});
});
