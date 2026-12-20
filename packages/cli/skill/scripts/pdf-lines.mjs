/**
 * A PDF as the lines and images a plate has to place: each with its position in points from
 * the page's top-left corner, the way a Typst plate measures. A pure XFA form, whose one drawn
 * page is a placeholder, is read from its template's layout instead, as `form-to-quill.mjs`
 * draws it.
 */

import { readFile } from 'node:fs/promises';
import { fontBook } from './form-fonts.mjs';
import { openPdf, pdfjs } from './pdf-modules.mjs';
import { xfaLinesOf, xfaPages } from './xfa-layout.mjs';

const round = (value) => Math.round(value * 100) / 100;

/** pdf.js's annotation type for a form field's widget. */
const WIDGET = 20;

/** A subset font is named `ABCDEF+Family-Style`; the tag says nothing about the face. */
const fontName = (name) => (name ?? '').replace(/^[A-Z]{6}\+/, '');

/** Runs on one baseline, split where a gap is wider than a word space allows: two columns
 *  sharing a baseline are two lines, each with a left edge of its own. */
function segments(runs) {
	const lines = [];
	for (const run of runs.sort((a, b) => a.x - b.x)) {
		const last = lines.at(-1);
		const gap = last ? run.x - last.right : Infinity;
		if (!last || gap > 1.5 * run.size) {
			lines.push({ ...run });
			continue;
		}
		const spaced = last.text.endsWith(' ') || run.text.startsWith(' ');
		last.text += (gap > 0.15 * run.size && !spaced ? ' ' : '') + run.text;
		last.right = run.x + run.width;
	}
	return lines;
}

function linesOf(items, fonts, height) {
	const baselines = [];
	for (const item of items) {
		if (item.str.trim() === '') continue;
		const [a, b, , , e, f] = item.transform;
		if (Math.abs(b) > 0.01) continue;
		const size = Math.abs(a);
		const run = {
			text: item.str,
			x: e,
			y: height - f,
			width: item.width,
			right: e + item.width,
			size,
			font: fonts.get(item.fontName) ?? ''
		};
		const row = baselines.find((other) => Math.abs(other.y - run.y) < 0.2 * size);
		if (row) row.runs.push(run);
		else baselines.push({ y: run.y, runs: [run] });
	}
	return baselines
		.sort((a, b) => a.y - b.y)
		.flatMap((row) => segments(row.runs))
		.map(({ text, x, y, right, size, font }) => ({
			text: text.replace(/\s+/g, ' ').trim(),
			x: round(x),
			y: round(y),
			right: round(right),
			size: round(size),
			font
		}));
}

const multiply = (m, n) => [
	m[0] * n[0] + m[2] * n[1],
	m[1] * n[0] + m[3] * n[1],
	m[0] * n[2] + m[2] * n[3],
	m[1] * n[2] + m[3] * n[3],
	m[0] * n[4] + m[2] * n[5] + m[4],
	m[1] * n[4] + m[3] * n[5] + m[5]
];

/** Where each raster image lands: an image paints the unit square under the transform in
 *  force, so its box is that square's corners. A form field's own appearance is left out, as a
 *  quill's background leaves its fields out. */
function imagesOf(operators, OPS, height, widgets) {
	const images = [];
	const stack = [];
	let matrix = [1, 0, 0, 1, 0, 0];
	let inWidget = false;
	operators.fnArray.forEach((fn, index) => {
		if (fn === OPS.beginAnnotation) inWidget = widgets.has(operators.argsArray[index][0]);
		else if (fn === OPS.endAnnotation) inWidget = false;
		else if (inWidget) return;
		else if (fn === OPS.save) stack.push(matrix);
		else if (fn === OPS.restore) matrix = stack.pop() ?? matrix;
		else if (fn === OPS.transform) matrix = multiply(matrix, operators.argsArray[index]);
		else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
			const xs = [matrix[4], matrix[4] + matrix[0], matrix[4] + matrix[2]];
			const ys = [matrix[5], matrix[5] + matrix[1], matrix[5] + matrix[3]];
			xs.push(xs[1] + matrix[2]);
			ys.push(ys[1] + matrix[3]);
			const left = Math.min(...xs);
			const top = height - Math.max(...ys);
			images.push({
				x: round(left),
				y: round(top),
				width: round(Math.max(...xs) - left),
				height: round(Math.max(...ys) - Math.min(...ys))
			});
		}
	});
	return images;
}

/**
 * @param {string} path
 * @param {{ layout?: boolean }} [options] `layout: false` reads a pure XFA form's kind alone.
 * @returns {Promise<{ form: 'xfa' | null, fields: number, pages: Array<{ number: number, width: number, height: number,
 *   lines: Array<{ text: string, x: number, y: number, right: number, size: number, font: string }>,
 *   images: Array<{ x: number, y: number, width: number, height: number }> }> }>}
 *   Every length in points; `x` and `y` from the page's top-left, `y` at the text baseline.
 *   `form` says the file is a pure XFA form; `fields` counts the fillable fields it carries,
 *   signatures aside.
 */
export async function readPdf(path, { layout = true } = {}) {
	const { OPS } = await pdfjs();
	const { task, document } = await openPdf(new Uint8Array(await readFile(path)), {
		fontExtraProperties: true
	});
	try {
		return await contentOf(document, OPS, layout);
	} finally {
		await task.destroy();
	}
}

async function contentOf(document, OPS, layout) {
	if (document.isPureXfa) {
		if (!layout) return { form: 'xfa', fields: 0, pages: [] };
		const { pages } = await xfaPages(document, await fontBook());
		return {
			form: 'xfa',
			fields: pages.reduce((count, page) => count + page.fields.length, 0),
			pages: pages.map((page) => ({
				number: page.number,
				width: round(page.width),
				height: round(page.height),
				lines: xfaLinesOf(page),
				images: []
			}))
		};
	}
	const fields = new Set();
	const pages = [];
	for (let number = 1; number <= document.numPages; number++) {
		const page = await document.getPage(number);
		const [left, bottom, right, top] = page.view;
		const height = top - bottom;
		const annotations = await page.getAnnotations();
		for (const { fieldType, fieldName } of annotations)
			if (fieldType && fieldType !== 'Sig') fields.add(fieldName);
		const widgets = new Set(
			annotations.filter((each) => each.annotationType === WIDGET).map((each) => each.id)
		);
		const operators = await page.getOperatorList();
		const content = await page.getTextContent();
		const fonts = new Map();
		for (const item of content.items) {
			if (fonts.has(item.fontName) || !page.commonObjs.has(item.fontName)) continue;
			fonts.set(item.fontName, fontName(page.commonObjs.get(item.fontName)?.name));
		}
		const shifted = content.items.map((item) => ({
			...item,
			transform: [
				...item.transform.slice(0, 4),
				item.transform[4] - left,
				item.transform[5] - bottom
			]
		}));
		pages.push({
			number,
			width: round(right - left),
			height: round(height),
			lines: linesOf(shifted, fonts, height),
			images: imagesOf(operators, OPS, height, widgets)
		});
	}
	return { form: null, fields: fields.size, pages };
}
