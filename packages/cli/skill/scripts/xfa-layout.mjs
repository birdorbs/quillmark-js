/**
 * A pure XFA form's pages as pdf.js lays them out in Node: every field with its control and the
 * box its value goes in, and every caption, rule, border and fill the background draws, each in
 * points from the page's top-left corner. pdf.js answers each page as markup positioned the way
 * its viewer's stylesheet places it; this module places it the same way without a browser, and
 * sets text in the faces `form-fonts.mjs` maps, breaking lines itself.
 */

import { verticalOf, widthOf } from './form-fonts.mjs';
import { requireModule } from './pdf-modules.mjs';

/** pdf.js sets every XFA font at 99% of its declared size. */
const PDFJS_FONT_SCALE = 0.99;

/**
 * The declared size of a font pdf.js styles as `fontSize`: the shortest decimal whose 99% it
 * writes to two places as that value, since dividing the rounded value back sets a caption that
 * just fits its box a hair too wide.
 */
function sizeOf(fontSize) {
	const styled = px(fontSize);
	if (!Number.isFinite(styled)) return NaN;
	for (let places = 0; places <= 4; places++) {
		const size = Math.round((styled / PDFJS_FONT_SCALE) * 10 ** places) / 10 ** places;
		if ((size * PDFJS_FONT_SCALE).toFixed(2) === styled.toFixed(2)) return size;
	}
	return styled / PDFJS_FONT_SCALE;
}

/** The least line height pdf.js gives XFA text, as a multiple of its size. */
const LINE_HEIGHT = 1.2;

const round = (value) => Math.round(value * 100) / 100;

const px = (value) => {
	if (typeof value === 'number') return value;
	const match = /^(-?[\d.]+)(px)?$/.exec(String(value ?? '').trim());
	return match ? Number(match[1]) : NaN;
};

/** `100%`, `calc(100% + 1px)`, `50%` or `12px`, against the length a percentage is of. */
function length(value, whole) {
	if (value === undefined || value === null || value === '') return NaN;
	if (typeof value === 'number') return value;
	const text = String(value).trim();
	const calc = /^calc\(\s*([\d.]+)%\s*([+-])\s*([\d.]+)px\s*\)$/.exec(text);
	if (calc) return (Number(calc[1]) / 100) * whole + (calc[2] === '+' ? 1 : -1) * Number(calc[3]);
	const percent = /^(-?[\d.]+)%$/.exec(text);
	if (percent) return (Number(percent[1]) / 100) * whole;
	return px(text);
}

/** CSS shorthand of one to four lengths: top, right, bottom, left. */
function sides(value) {
	const parts = String(value ?? '')
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.map(px)
		.map((each) => (Number.isFinite(each) ? each : 0));
	if (parts.length === 0) return [0, 0, 0, 0];
	const [top, right = top, bottom = top, left = right] = parts;
	return [top, right, bottom, left];
}

/** `#rrggbb` or `rgb(r, g, b)` as 0 to 1 channels; null for none or transparent. */
export function colour(value) {
	const text = String(value ?? '').trim();
	const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(text);
	if (hex) return hex.slice(1).map((each) => parseInt(each, 16) / 255);
	const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(text);
	if (rgb) return rgb.slice(1, 4).map((each) => Number(each) / 255);
	return null;
}

const classes = (node) => node?.attributes?.class ?? [];
const style = (node) => node?.attributes?.style ?? {};
const has = (node, name) => classes(node).includes(name);
const hidden = (node) => {
	const each = style(node);
	return (
		each.visibility === 'hidden' ||
		each.display === 'none' ||
		has(node, 'xfaHidden') ||
		has(node, 'xfaInvisible')
	);
};

function inset(box, padding) {
	const [top, right, bottom, left] = sides(padding);
	return { x: box.x + left, y: box.y + top, w: box.w - left - right, h: box.h - top - bottom };
}

const LAYOUTS = ['xfaTb', 'xfaLrTb', 'xfaRlTb', 'xfaRow', 'xfaRlRow', 'xfaTable', 'xfaPosition'];

/** A box side set by its shorthand and its longhands, as `margin` and `marginLeft`. */
function sidesOf(own, kind) {
	const [top, right, bottom, left] = sides(own[kind]);
	const one = (side, fallback) => {
		const value = px(own[`${kind}${side}`]);
		return Number.isFinite(value) ? value : fallback;
	};
	return {
		top: one('Top', top),
		right: one('Right', right),
		bottom: one('Bottom', bottom),
		left: one('Left', left)
	};
}

/**
 * The font a node sets for its text, from its own style and its ancestors': colour, underline,
 * letter spacing and a line height in pixels inherit as CSS has them (the viewer sets lines at
 * its own 1.2 where pdf.js writes a bare multiple), and `sup`/`sub` raise or lower the baseline
 * as Blink does, by a third and a fifth of the size and a pixel more.
 */
function fontOf(node, inherited) {
	const own = style(node);
	const size = Number.isFinite(sizeOf(own.fontSize)) ? sizeOf(own.fontSize) : inherited.size;
	const lineHeight = /px$/.test(String(own.lineHeight ?? '').trim()) ? px(own.lineHeight) : NaN;
	const shift =
		node?.name === 'sup'
			? -(size * PDFJS_FONT_SCALE) / 3 - 1
			: node?.name === 'sub'
				? (size * PDFJS_FONT_SCALE) / 5 + 1
				: 0;
	return {
		family: own.fontFamily ?? inherited.family,
		size,
		bold: own.fontWeight ? /bold|[6-9]00/.test(own.fontWeight) : inherited.bold,
		italic: own.fontStyle ? own.fontStyle === 'italic' : inherited.italic,
		align: own.textAlign ?? inherited.align,
		colour: colour(own.color) ?? inherited.colour ?? [0, 0, 0],
		underline: /underline/.test(own.textDecoration ?? '') || (inherited.underline ?? false),
		spacing: Number.isFinite(px(own.letterSpacing)) ? px(own.letterSpacing) : inherited.spacing,
		lineHeight: Number.isFinite(lineHeight) ? lineHeight : inherited.lineHeight,
		shift: (inherited.shift ?? 0) + shift
	};
}

/**
 * The text a node and its descendants hold, as paragraphs of styled runs. A paragraph is a `p`
 * or a rich-text block, and carries the left and right indent its blocks' margins and padding
 * set, its first line's indent, and the space above and below it.
 */
function paragraphsOf(node, inherited) {
	const paragraphs = [];
	let current = null;
	let carried = 0;
	const open = (font, block, own) => {
		const empty = paragraphs.at(-1);
		if (empty && !empty.lines.some((line) => line.length > 0)) {
			carried += empty.above;
			paragraphs.pop();
		}
		current = {
			align: font.align,
			lineHeight: font.lineHeight,
			left: block.left,
			right: block.right,
			indent: px(own.textIndent) || 0,
			above: carried + block.above,
			below: 0,
			lines: [[]]
		};
		carried = 0;
		paragraphs.push(current);
	};
	const visit = (each, font, block) => {
		if (!each) return;
		const own = style(each);
		const next = fontOf(each, font);
		const isBlock = each.name === 'p' || (each.name === 'div' && has(each, 'xfaRich'));
		let inner = block;
		if (isBlock) {
			const margin = sidesOf(own, 'margin');
			const padding = sidesOf(own, 'padding');
			inner = {
				left: block.left + margin.left + padding.left,
				right: block.right + margin.right + padding.right,
				above: margin.top + padding.top
			};
			open(next, inner, own);
		}
		if (each.name === 'br') {
			if (!current) open(next, { ...block, above: 0 }, {});
			current.lines.push([]);
			return;
		}
		if (typeof each.value === 'string' && each.value !== '') {
			if (!current) open(next, { ...block, above: 0 }, {});
			const parts = each.value.split('\n');
			parts.forEach((part, index) => {
				if (index > 0) current.lines.push([]);
				if (part !== '') current.lines.at(-1).push({ text: part, ...next });
			});
		}
		for (const child of each.children ?? []) visit(child, next, { ...inner, above: 0 });
		if (isBlock) {
			const { bottom: margin } = sidesOf(own, 'margin');
			const { bottom: padding } = sidesOf(own, 'padding');
			const last = paragraphs.at(-1);
			if (last) last.below += margin + padding;
		}
		if (each.name === 'p') current = null;
	};
	visit(node, inherited, { left: 0, right: 0, above: 0 });
	return paragraphs.filter((paragraph) => paragraph.lines.some((line) => line.length > 0));
}

/** Where a rich-text block sits up and down its box: `start`, `center` or `end`. */
function verticalAlign(node) {
	let found = 'start';
	const visit = (each) => {
		if (!each) return;
		if (has(each, 'xfaRich') && style(each).justifyContent) {
			found = style(each).justifyContent;
			return;
		}
		for (const child of each.children ?? []) visit(child);
	};
	visit(node);
	return found === 'center' ? 'center' : found === 'end' || found === 'flex-end' ? 'end' : 'start';
}

/** A run's text without the characters its face has no glyph for, and those characters. */
function inFace(face, text) {
	let kept = '';
	const lacking = [];
	for (const character of text) {
		const point = character.codePointAt(0);
		if (/\s/.test(character) || face.face.hasGlyphForCodePoint(point)) kept += character;
		else lacking.push(character);
	}
	return { kept, lacking };
}

/** A piece's advance: its glyphs' own, and the letter spacing after each character. */
const advanceOf = (word) =>
	widthOf(word.face, word.text, word.size) + (word.spacing || 0) * [...word.text].length;

/**
 * Text broken into lines a width wide, each line its runs and height, and the lines' height.
 * Characters the face lacks are left out and named in `lacking`.
 */
async function breakLines(node, width, font, book) {
	const lines = [];
	const lacking = new Set();
	let below = 0;
	for (const paragraph of paragraphsOf(node, font)) {
		let above = Math.max(below, paragraph.above);
		below = paragraph.below;
		let first = true;
		for (const source of paragraph.lines) {
			const words = [];
			for (const run of source) {
				const face = await book.get(run.family, run.bold, run.italic);
				const { kept, lacking: missing } = inFace(face, run.text);
				for (const character of missing) lacking.add(character);
				for (const piece of kept.split(/(\s+)/)) {
					if (piece === '') continue;
					words.push({
						text: piece,
						face,
						size: run.size,
						colour: run.colour,
						underline: run.underline,
						spacing: run.spacing,
						shift: run.shift,
						space: /^\s+$/.test(piece)
					});
				}
			}
			const fresh = () => {
				const indent = first ? paragraph.indent : 0;
				const made = {
					runs: [],
					width: 0,
					align: paragraph.align,
					left: paragraph.left + indent,
					room: width - paragraph.left - paragraph.right - indent,
					lineHeight: paragraph.lineHeight,
					above
				};
				first = false;
				above = 0;
				return made;
			};
			let line = fresh();
			const flush = (last) => {
				while (line.runs.length && line.runs.at(-1).space) line.width -= line.runs.pop().width;
				line.last = last;
				lines.push(line);
				line = fresh();
			};
			for (const word of words) {
				const advance = advanceOf(word);
				if (word.space && line.runs.length === 0) continue;
				if (!word.space && line.width + advance > line.room + 0.01 && line.runs.length > 0)
					flush(false);
				if (word.space && line.runs.length === 0) continue;
				line.runs.push({ ...word, width: advance });
				line.width += advance;
			}
			flush(true);
		}
	}
	let height = below;
	for (const line of lines) {
		const metrics = line.runs.length
			? line.runs.map((run) => verticalOf(run.face, run.size))
			: [verticalOf(await book.get(font.family, font.bold, font.italic), font.size)];
		const content = Math.max(...metrics.map((each) => each.ascent - each.descent));
		const sizes = line.runs.length ? line.runs.map((run) => run.size) : [font.size];
		line.height = Number.isFinite(line.lineHeight)
			? line.lineHeight
			: Math.max(
					content,
					...metrics.map((each, index) =>
						Math.max(LINE_HEIGHT * sizes[index], each.ascent - each.descent + each.gap)
					)
				);
		line.ascent = (line.height - content) / 2 + Math.max(...metrics.map((each) => each.ascent));
		height += line.above + line.height;
	}
	return { lines, height, lacking: [...lacking] };
}

/**
 * Text broken into lines inside a box: each line its runs, each run its face, size, colour and
 * x, and the line its baseline, all in points. A justified line but a paragraph's last spreads
 * its spaces to fill the line.
 */
async function setText(node, box, font, book) {
	const { lines, height, lacking } = await breakLines(node, box.w, font, book);
	const align = verticalAlign(node);
	let top =
		box.y + (align === 'center' ? (box.h - height) / 2 : align === 'end' ? box.h - height : 0);
	const placed = [];
	for (const line of lines) {
		top += line.above;
		const baseline = top + line.ascent;
		top += line.height;
		if (line.runs.length === 0) continue;
		const left = box.x + line.left;
		const room = line.room;
		let x =
			line.align === 'center'
				? left + (room - line.width) / 2
				: line.align === 'right' || line.align === 'end'
					? left + room - line.width
					: left;
		const spaces = line.runs.filter((run) => run.space).length;
		const stretch =
			line.align === 'justify' && !line.last && spaces > 0 ? (room - line.width) / spaces : 0;
		const runs = [];
		for (const run of line.runs) {
			const width = run.width + (run.space ? stretch : 0);
			const last = runs.at(-1);
			const same =
				last &&
				!stretch &&
				last.face === run.face &&
				last.size === run.size &&
				last.colour.join() === run.colour.join() &&
				last.underline === run.underline &&
				last.spacing === run.spacing &&
				last.shift === run.shift;
			if (same) {
				last.text += run.text;
				last.width += width;
			} else
				runs.push({
					text: run.text,
					face: run.face,
					size: run.size,
					colour: run.colour,
					underline: run.underline,
					spacing: run.spacing,
					shift: run.shift,
					x,
					width
				});
			x += width;
		}
		runs[0].text = runs[0].text.replace(/^\s+/, '');
		runs.at(-1).text = runs.at(-1).text.replace(/\s+$/, '');
		placed.push({ baseline, runs: runs.filter((run) => run.text !== '') });
	}
	return { lines: placed, lacking };
}

/** A draw's text without its shapes, or null when it holds none. */
function textOf(node) {
	const hasText = (each) =>
		(typeof each.value === 'string' && each.value.trim() !== '') ||
		(each.children ?? []).some(hasText);
	const children = (node.children ?? []).filter((child) => child.name !== 'svg');
	return children.some(hasText) ? { ...node, children } : null;
}

function edgesOf(box, each) {
	const widths = sides(each.borderWidth);
	const styles = String(each.borderStyle ?? '')
		.trim()
		.split(/\s+/);
	const colours = String(each.borderColor ?? '')
		.trim()
		.split(/\s+/)
		.map(colour);
	const pick = (list, index) => list[index] ?? list[list.length === 2 ? index % 2 : 0];
	const visible = (index) => {
		const kind = pick(styles, index);
		return kind && kind !== 'none' && kind !== 'hidden' && widths[index] > 0;
	};
	const strokes = [];
	const { x, y, w, h } = box;
	const segments = [
		[x, y, x + w, y],
		[x + w, y, x + w, y + h],
		[x, y + h, x + w, y + h],
		[x, y, x, y + h]
	];
	segments.forEach(([x1, y1, x2, y2], index) => {
		if (!visible(index)) return;
		strokes.push({
			x1,
			y1,
			x2,
			y2,
			width: widths[index],
			colour: pick(colours, index) ?? [0, 0, 0],
			dash:
				pick(styles, index) === 'dashed' ? 'dash' : pick(styles, index) === 'dotted' ? 'dot' : null
		});
	});
	return strokes;
}

/**
 * The control each field of the template names, which pdf.js leaves out of its markup (a
 * signature or password, a date or number edit, a comb, a list that stays open): `get(path)`
 * answers the field whose subforms, exclusion groups and own name are `path`, else the one
 * field of that name.
 */
async function templateUis(document) {
	let xml = '';
	const bytes = await document.getData();
	if (/\/Encrypt\b/.test(new TextDecoder('latin1').decode(bytes))) return { get: () => null };
	try {
		const { PDFDocument, PDFArray, PDFName, PDFRawStream, decodePDFRawStream } =
			await requireModule('pdf-lib');
		const pdf = await PDFDocument.load(bytes, {
			ignoreEncryption: true,
			throwOnInvalidObject: false,
			updateMetadata: false
		});
		const xfa = pdf.catalog.lookup(PDFName.of('AcroForm'))?.lookup?.(PDFName.of('XFA'));
		const streams =
			xfa instanceof PDFArray
				? xfa.asArray().map((each) => pdf.context.lookup(each))
				: [pdf.context.lookup(xfa)];
		const decoder = new TextDecoder();
		for (const stream of streams)
			if (stream instanceof PDFRawStream)
				xml += decoder.decode(decodePDFRawStream(stream).decode());
	} catch {
		xml = '';
	}
	const template = (/<template[\s>][\s\S]*?<\/template>/.exec(xml)?.[0] ?? '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
		.replace(/<(script|exData)[\s>][\s\S]*?<\/\1>/g, '');
	const attribute = (source, name) =>
		new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(source)?.[1];
	const byPath = new Map();
	const byName = new Map();
	const stack = [];
	for (const [, closing, tag, rest, empty] of template.matchAll(
		/<(\/?)([\w:.-]+)([^>]*?)(\/?)>/g
	)) {
		const local = tag.replace(/^.*:/, '');
		if (closing) {
			let element;
			do element = stack.pop();
			while (element && element.tag !== local);
			if (element?.tag === 'field') {
				const ui = element.ui ?? {};
				byPath.set(element.path.join('.'), ui);
				const name = element.path.at(-1);
				byName.set(name, byName.has(name) ? null : ui);
			}
			continue;
		}
		const parent = stack.at(-1);
		const field = stack.findLast((each) => each.tag === 'field');
		if (field && parent?.tag === 'ui' && !field.ui.kind)
			field.ui = { ...field.ui, kind: local, open: attribute(rest, 'open') };
		if (field && local === 'comb') field.ui = { ...field.ui, comb: true };
		const element = { tag: local, name: attribute(rest, 'name') };
		if (local === 'field') {
			element.ui = {};
			element.path = [...stack, element]
				.filter((each) => ['subform', 'exclGroup', 'field'].includes(each.tag) && each.name)
				.map((each) => each.name);
		}
		if (!empty) stack.push(element);
	}
	return {
		get: (path) => byPath.get(path.join('.')) ?? byName.get(path.at(-1)) ?? null
	};
}

/** A CSS `rotate(...)` in degrees, clockwise as the page reads, or 0. */
function rotationOf(node) {
	const match = /rotate\(\s*(-?[\d.]+)deg\s*\)/.exec(style(node).transform ?? '');
	return match ? Number(match[1]) % 360 : 0;
}

/** A point turned `degrees` clockwise about `origin`, as CSS turns a box about its top left. */
function turned(origin, degrees, x, y) {
	const angle = (degrees * Math.PI) / 180;
	const cos = Math.round(Math.cos(angle) * 1e9) / 1e9;
	const sin = Math.round(Math.sin(angle) * 1e9) / 1e9;
	const [dx, dy] = [x - origin.x, y - origin.y];
	return { x: origin.x + dx * cos - dy * sin, y: origin.y + dx * sin + dy * cos };
}

function turnedBox(origin, degrees, box) {
	const corners = [
		turned(origin, degrees, box.x, box.y),
		turned(origin, degrees, box.x + box.w, box.y + box.h)
	];
	const x = Math.min(...corners.map((each) => each.x));
	const y = Math.min(...corners.map((each) => each.y));
	return {
		x,
		y,
		w: Math.max(...corners.map((each) => each.x)) - x,
		h: Math.max(...corners.map((each) => each.y)) - y
	};
}

/** Where a line's glyphs leave ink, from the top of the tallest to the foot of the deepest. */
function inkOf(line) {
	let top = Infinity;
	let bottom = -Infinity;
	for (const run of line.runs) {
		const scale = run.size / run.face.face.unitsPerEm;
		for (const glyph of run.face.face.layout(run.text).glyphs) {
			const { minY, maxY } = glyph.bbox;
			if (!(maxY > minY)) continue;
			top = Math.min(top, line.baseline + (run.shift ?? 0) - maxY * scale);
			bottom = Math.max(bottom, line.baseline + (run.shift ?? 0) - minY * scale);
		}
	}
	const first = line.runs[0];
	const last = line.runs.at(-1);
	return { x: first.x, right: last.x + last.width, top, bottom };
}

/** A list of names as the report prints it: the first few, and how many more. */
const some = (names) =>
	names.length > 6
		? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more`
		: names.join(', ');

/** The value a field's markup ships: its text, its chosen option, or `true` when checked. */
function valueOf(control, type) {
	const attributes = control.attributes ?? {};
	if (type === 'checkbox' || type === 'radio') return attributes.checked ? true : null;
	if (type === 'select') {
		const chosen = (control.children ?? []).find(
			(option) => option.attributes?.selected && !option.attributes?.hidden
		);
		return chosen ? String(chosen.attributes?.value ?? chosen.value ?? '').trim() || null : null;
	}
	const value = type === 'textarea' ? attributes.textContent : attributes.value;
	return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/**
 * @param {import('pdfjs-dist').PDFDocumentProxy} document a document opened with `enableXfa`
 *   whose `isPureXfa` is true
 * @param {Awaited<ReturnType<import('./form-fonts.mjs').fontBook>>} book
 */
export async function xfaPages(document, book) {
	const pages = [];
	const dropped = [];
	const traits = new Map();
	const uis = await templateUis(document);
	let serial = 0;
	const trait = (what, path) => {
		if (!traits.has(what)) traits.set(what, []);
		traits.get(what).push(path.join('.') || '(unnamed)');
	};
	for (let number = 1; number <= document.numPages; number++) {
		const page = await document.getPage(number);
		const tree = await page.getXfa();
		const width = px(style(tree).width) || page.view[2] - page.view[0];
		const height = px(style(tree).height) || page.view[3] - page.view[1];
		const out = {
			number,
			width,
			height,
			fields: [],
			texts: [],
			strokes: [],
			fills: [],
			ellipses: []
		};
		const drop = (what) => dropped.push(`page ${number}: ${what}`);
		const lacking = new Map();
		const owners = new Map();

		const text = async (node, box, font, name) => {
			const { lines, lacking: missing } = await setText(node, box, font, book);
			for (const character of missing) {
				if (!lacking.has(character)) lacking.set(character, new Set());
				lacking.get(character).add(name ?? 'a caption');
			}
			for (const line of lines)
				for (const run of line.runs) {
					if (!run.underline) continue;
					const { face, unitsPerEm } = {
						face: run.face.face,
						unitsPerEm: run.face.face.unitsPerEm
					};
					const thickness = Math.max(
						((face.underlineThickness || 50) / unitsPerEm) * run.size,
						0.5
					);
					const y =
						line.baseline +
						(run.shift ?? 0) -
						((face.underlinePosition || -100) / unitsPerEm) * run.size;
					out.strokes.push({
						x1: run.x,
						y1: y,
						x2: run.x + run.width,
						y2: y,
						width: thickness,
						colour: run.colour,
						dash: null,
						butt: true
					});
				}
			out.texts.push(...lines);
			return lines;
		};

		const backdrop = (node, box) => {
			const own = style(node);
			const fill = colour(own['background-color']);
			if (!fill) return;
			const area =
				own.padding === undefined && own.margin !== undefined ? inset(box, own.margin) : box;
			out.fills.push({ ...area, colour: fill });
		};

		const svg = (node, box, name) => {
			for (const shape of node.children ?? []) {
				const each = style(shape);
				const attributes = shape.attributes ?? {};
				const stroke = colour(each.stroke);
				const strokeWidth = px(each.strokeWidth);
				if (shape.name === 'line') {
					const at = (value, whole) =>
						Number.isFinite(length(value, whole)) ? length(value, whole) : 0;
					if (stroke && strokeWidth > 0)
						out.strokes.push({
							x1: box.x + at(attributes.x1, box.w),
							y1: box.y + at(attributes.y1, box.h),
							x2: box.x + at(attributes.x2, box.w),
							y2: box.y + at(attributes.y2, box.h),
							width: strokeWidth,
							colour: stroke,
							dash: null
						});
				} else if (shape.name === 'rect') {
					const rect = {
						x: box.x + (length(attributes.x, box.w) || 0),
						y: box.y + (length(attributes.y, box.h) || 0),
						w: length(attributes.width ?? '100%', box.w),
						h: length(attributes.height ?? '100%', box.h)
					};
					const fill = colour(each.fill);
					if (fill) out.fills.push({ ...rect, colour: fill });
					if (stroke && strokeWidth > 0)
						out.strokes.push(
							...edgesOf(rect, {
								borderWidth: `${strokeWidth}px`,
								borderStyle: 'solid',
								borderColor: each.stroke
							})
						);
				} else if (shape.name === 'ellipse') {
					const rx = length(attributes.rx ?? '50%', box.w);
					const ry = length(attributes.ry ?? '50%', box.h);
					const cx = box.x + length(attributes.cx ?? '50%', box.w);
					const cy = box.y + length(attributes.cy ?? '50%', box.h);
					out.ellipses.push({
						x: cx - rx,
						y: cy - ry,
						w: 2 * rx,
						h: 2 * ry,
						width: stroke && strokeWidth > 0 ? strokeWidth : 0,
						colour: stroke ?? [0, 0, 0],
						fill: colour(each.fill)
					});
				} else drop(`${name ?? 'a draw'} is a ${shape.name}, not drawn`);
			}
		};

		const field = async (node, box, context) => {
			const name = node.attributes?.xfaName ?? '';
			const path = [...context.path, name].filter(Boolean);
			const label = (node.children ?? []).find((child) => child.name === 'label');
			const parts = label?.children ?? node.children ?? [];
			const caption = parts.find(
				(child) => has(child, 'xfaCaption') || has(child, 'xfaCaptionForCheckButton')
			);
			const control = parts.find((child) =>
				['input', 'textarea', 'select', 'button'].includes(child.name)
			);
			const placement =
				['xfaTop', 'xfaBottom', 'xfaRight', 'xfaLeft'].find((each) => has(label, each)) ??
				'xfaLeft';
			const font = fontOf(node, context.font);
			const tooltip = node.attributes?.title ?? control?.attributes?.['aria-label'] ?? null;
			backdrop(node, box);
			const inner = inset(box, style(node).padding ?? style(node).margin);
			const ui = uis.get(path);
			if (!control) {
				if (ui?.kind === 'signature') {
					serial++;
					out.fields.push({
						id: `xfa:${serial}`,
						path,
						page: number - 1,
						rect: { ...inner },
						tooltip,
						caption: null,
						kind: 'signature',
						...(name ? {} : { unnamed: true })
					});
				} else if (ui?.kind === 'passwordEdit')
					drop(`field ${path.join('.') || '(unnamed)'} is a password field, left out`);
				else
					drop(`field ${path.join('.') || '(unnamed)'} has no control a form can fill, left out`);
				return;
			}
			const type = control.name === 'input' ? control.attributes?.type : control.name;
			const check = type === 'checkbox' || type === 'radio';
			const reserveOf = (key) => {
				const value = px(style(caption)[key]);
				return Number.isFinite(value) ? value : 0;
			};
			let widget = { ...inner };
			let captionBox = null;
			if (check) {
				const size = Math.min(px(style(control).width) || 10, inner.h, inner.w);
				const y = inner.y + (inner.h - size) / 2;
				if (placement === 'xfaLeft') {
					widget = { x: inner.x + inner.w - size, y, w: size, h: size };
					captionBox = { x: inner.x, y: inner.y, w: inner.w - size, h: inner.h };
				} else if (placement === 'xfaRight') {
					widget = { x: inner.x, y, w: size, h: size };
					captionBox = {
						x: inner.x + size,
						y: inner.y,
						w: Math.max(inner.w - size, reserveOf('width')),
						h: inner.h
					};
				} else {
					const reserve = reserveOf('height');
					const top = placement === 'xfaTop' ? inner.y + reserve : inner.y;
					widget = {
						x: inner.x + (inner.w - size) / 2,
						y: top + (inner.h - reserve - size) / 2,
						w: size,
						h: size
					};
					captionBox =
						placement === 'xfaTop'
							? { x: inner.x, y: inner.y, w: inner.w, h: reserve }
							: { x: inner.x, y: inner.y + inner.h - reserve, w: inner.w, h: reserve };
				}
			} else if (caption) {
				if (placement === 'xfaLeft') {
					const reserve = reserveOf('width');
					captionBox = { x: inner.x, y: inner.y, w: reserve, h: inner.h };
					widget = { x: inner.x + reserve, y: inner.y, w: inner.w - reserve, h: inner.h };
				} else if (placement === 'xfaRight') {
					const reserve = reserveOf('width');
					captionBox = { x: inner.x + inner.w - reserve, y: inner.y, w: reserve, h: inner.h };
					widget = { x: inner.x, y: inner.y, w: inner.w - reserve, h: inner.h };
				} else if (placement === 'xfaTop') {
					const reserve = reserveOf('height');
					captionBox = { x: inner.x, y: inner.y, w: inner.w, h: reserve };
					widget = { x: inner.x, y: inner.y + reserve, w: inner.w, h: inner.h - reserve };
				} else {
					const reserve = reserveOf('height');
					captionBox = { x: inner.x, y: inner.y + inner.h - reserve, w: inner.w, h: reserve };
					widget = { x: inner.x, y: inner.y, w: inner.w, h: inner.h - reserve };
				}
			}
			const own = [];
			if (caption && captionBox && captionBox.w > 0 && captionBox.h > 0)
				own.push(
					...(await text(
						caption,
						inset(captionBox, style(caption).padding),
						fontOf(caption, font),
						path.join('.') || undefined
					))
				);
			const look = style(control);
			if (look.borderStyle) out.strokes.push(...edgesOf(widget, look));
			const value = valueOf(control, type);
			const fixed =
				value !== null &&
				['xfaReadOnly', 'xfaNonInteractive', 'xfaDisabled'].some((each) => has(node, each));
			if (check) {
				const mark = { ...widget, width: 0.5, colour: [0, 0, 0] };
				if (type === 'radio') {
					out.ellipses.push({
						...mark,
						x: widget.x + 0.25,
						y: widget.y + 0.25,
						w: widget.w - 0.5,
						h: widget.h - 0.5,
						fill: null
					});
					if (fixed) {
						const dot = widget.w / 4;
						out.ellipses.push({
							x: widget.x + dot,
							y: widget.y + dot,
							w: widget.w - 2 * dot,
							h: widget.h - 2 * dot,
							width: 0,
							colour: [0, 0, 0],
							fill: [0, 0, 0]
						});
					}
				} else {
					out.strokes.push(
						...edgesOf(inset(widget, '0.25px'), {
							borderWidth: '0.5px',
							borderStyle: 'solid',
							borderColor: '#000000'
						})
					);
					if (fixed) {
						const tick = inset(widget, `${widget.w / 5}px`);
						out.strokes.push(
							{
								x1: tick.x,
								y1: tick.y,
								x2: tick.x + tick.w,
								y2: tick.y + tick.h,
								width: 1,
								colour: [0, 0, 0],
								dash: null
							},
							{
								x1: tick.x,
								y1: tick.y + tick.h,
								x2: tick.x + tick.w,
								y2: tick.y,
								width: 1,
								colour: [0, 0, 0],
								dash: null
							}
						);
					}
				}
			}
			if (fixed) {
				if (!check) {
					const shown =
						type === 'select'
							? String(
									(control.children ?? []).find((option) => option.attributes?.selected)?.value ??
										value
								).trim()
							: value;
					const [top, right, bottom, left] = sides(look.borderWidth);
					const pad = type === 'textarea' ? [2, 2] : [1, 2];
					await text(
						{
							name: 'div',
							attributes: {
								class: ['xfaRich'],
								style: { justifyContent: type === 'textarea' ? 'start' : 'center' }
							},
							children: [{ name: 'span', value: shown }]
						},
						{
							x: widget.x + left + pad[1],
							y: widget.y + top + pad[0],
							w: widget.w - left - right - 2 * pad[1],
							h: widget.h - top - bottom - 2 * pad[0]
						},
						font,
						path.join('.') || undefined
					);
				}
				trait('read-only fields, their values drawn as fixed text and not fillable', path);
				return;
			}
			const captionText = caption
				? paragraphsOf(caption, font)
						.flatMap((paragraph) => paragraph.lines.flat())
						.map((run) => run.text)
						.join(' ')
						.replace(/\s+/g, ' ')
						.trim()
				: '';
			const entry = {
				id: `xfa:${++serial}`,
				path,
				page: number - 1,
				rect: { x: widget.x, y: widget.y, w: widget.w, h: widget.h },
				tooltip,
				caption: captionText || null,
				value,
				...(name ? {} : { unnamed: true })
			};
			owners.set(entry.id, new Set(own));
			if (control.attributes?.required || control.attributes?.['aria-required'] === true)
				trait('required fields, not marked as required', path);
			if (type === 'checkbox') out.fields.push({ ...entry, kind: 'checkbox' });
			else if (type === 'radio')
				out.fields.push({
					...entry,
					kind: 'radio',
					group: context.group ?? path.slice(0, -1),
					groupId: context.groupId ?? `xfa:${++serial}`,
					option: control.attributes?.xfaOn ?? name,
					label: captionText || name
				});
			else if (type === 'select') {
				const options = (control.children ?? [])
					.filter((child) => child.name === 'option' && !child.attributes?.hidden)
					.map((child) => ({
						value: String(child.attributes?.value ?? child.value ?? '').trim(),
						label: String(child.value ?? '').trim()
					}))
					.filter((option) => option.value !== '' || option.label !== '');
				if (control.attributes?.multiple) trait('multi-select lists, set as a single choice', path);
				else if (ui?.open === 'always') trait('lists that stay open, set as a dropdown', path);
				out.fields.push({ ...entry, kind: 'choice', options });
			} else if (type === 'button') drop(`field ${path.join('.')} is a button, left out`);
			else if (type === 'textarea' || type === 'text' || type === undefined) {
				if (ui?.comb) trait('comb fields, set as plain text', path);
				if (ui?.kind === 'dateTimeEdit') trait('date fields, set as plain text', path);
				if (ui?.kind === 'numericEdit') trait('number fields, set as plain text', path);
				out.fields.push({
					...entry,
					kind: type === 'textarea' ? 'multiline' : 'text',
					maxLen:
						Number(control.attributes?.maxLength) > 0 ? Number(control.attributes.maxLength) : null
				});
			} else drop(`field ${path.join('.')} is a ${type} control, left out`);
		};

		const draw = async (node, box, context) => {
			backdrop(node, box);
			const inner = inset(box, style(node).padding ?? style(node).margin);
			const name = node.attributes?.xfaName;
			for (const child of node.children ?? []) {
				if (child.name === 'svg') svg(child, inner, name);
				else if (child.name === 'img') drop(`${name ?? 'a draw'} is an image, not drawn`);
			}
			const words = textOf(node);
			if (words) await text(words, inner, fontOf(node, context.font), name);
		};

		/**
		 * A box's height as the viewer's stylesheet holds it between its least and most. A growable
		 * draw's text is measured again in the face it is set in: pdf.js grows the box by its own
		 * metrics, which break a line that the face fits.
		 */
		const heightOf = async (node, box, font) => {
			const own = style(node);
			const least = px(own.minHeight);
			const most = px(own.maxHeight);
			const drawn = (node.children ?? []).find((child) => has(child, 'xfaDraw') && !hidden(child));
			const words = Number.isFinite(least) && drawn ? textOf(drawn) : null;
			let fitted = box.h;
			if (words) {
				const padding = sides(style(drawn).padding ?? style(drawn).margin);
				const lines = await breakLines(
					words,
					box.w - padding[1] - padding[3],
					fontOf(drawn, font),
					book
				);
				fitted = lines.height + padding[0] + padding[2];
			}
			if (Number.isFinite(most)) fitted = Math.min(fitted, most);
			if (Number.isFinite(least)) fitted = Math.max(fitted, least);
			return fitted;
		};

		const wrapper = async (node, box, context) => {
			const own = style(node);
			const fill = colour(own.background ?? own.backgroundColor);
			if (fill) out.fills.push({ ...box, colour: fill });
			for (const child of node.children ?? []) {
				if (hidden(child)) continue;
				if (has(child, 'xfaBorder')) {
					const each = style(child);
					const left = length(each.left, box.w) || 0;
					const top = length(each.top, box.h) || 0;
					const border = {
						x: box.x + left,
						y: box.y + top,
						w: Number.isFinite(length(each.width, box.w)) ? length(each.width, box.w) : box.w,
						h: Number.isFinite(length(each.height, box.h)) ? length(each.height, box.h) : box.h
					};
					const inside = colour(each.background ?? each.backgroundColor);
					if (inside) out.fills.push({ ...border, colour: inside });
					const widths = sides(each.borderWidth);
					out.strokes.push(
						...edgesOf(
							{
								x: border.x + widths[3] / 2,
								y: border.y + widths[0] / 2,
								w: border.w - (widths[1] + widths[3]) / 2,
								h: border.h - (widths[0] + widths[2]) / 2
							},
							each
						)
					);
				} else await place(child, box, context);
			}
		};

		/**
		 * A subform's children placed in its box by its layout; answers the height they take, as a
		 * subform whose height the template leaves open grows to.
		 */
		const container = async (node, box, context) => {
			const own = style(node);
			const name = node.attributes?.xfaName;
			const next = {
				font: fontOf(node, context.font),
				path:
					has(node, 'xfaSubform') || has(node, 'xfaExclgroup')
						? [...context.path, name].filter(Boolean)
						: context.path,
				group: has(node, 'xfaExclgroup') ? [...context.path, name].filter(Boolean) : context.group,
				groupId: has(node, 'xfaExclgroup') ? `xfa:${++serial}` : context.groupId
			};
			backdrop(node, box);
			const inner = inset(box, own.padding ?? own.margin);
			const layout = has(node, 'xfaLr')
				? 'xfaRow'
				: has(node, 'xfaRl')
					? 'xfaRlRow'
					: (LAYOUTS.find((each) => has(node, each)) ?? 'xfaPosition');
			let cursorX = layout === 'xfaRlTb' || layout === 'xfaRlRow' ? inner.x + inner.w : inner.x;
			let cursorY = inner.y;
			let rowHeight = 0;
			let extent = inner.y;
			for (const child of node.children ?? []) {
				if (hidden(child)) continue;
				const each = style(child);
				const w = length(each.width, inner.w);
				const h = length(each.height, inner.h);
				const width = Number.isFinite(w) ? w : inner.w;
				let height = await heightOf(
					child,
					{ w: width, h: Number.isFinite(h) ? h : inner.h },
					next.font
				);
				if (has(child, 'xfaLr') || has(child, 'xfaRl')) {
					const lineHeight = Math.max(
						0,
						...(child.children ?? [])
							.filter((cell) => !hidden(cell))
							.map((cell) => length(style(cell).height, inner.h))
							.filter(Number.isFinite)
					);
					await container(child, { x: inner.x, y: cursorY, w: inner.w, h: lineHeight }, next);
					cursorY += lineHeight;
					extent = Math.max(extent, cursorY);
					continue;
				}
				const positioned =
					each.position === 'absolute' ||
					Number.isFinite(px(each.top)) ||
					Number.isFinite(px(each.left));
				if (positioned || layout === 'xfaPosition') {
					const at = {
						x: inner.x + (length(each.left, inner.w) || 0),
						y: inner.y + (length(each.top, inner.h) || 0),
						w: width,
						h: height
					};
					const used = await place(child, at, next);
					extent = Math.max(extent, at.y + (Number.isFinite(h) ? height : (used ?? height)));
					continue;
				}
				const sized = async (at) => {
					const used = await place(child, at, next);
					if (!Number.isFinite(h) && Number.isFinite(used)) height = used;
				};
				if (layout === 'xfaTb' || layout === 'xfaTable') {
					await sized({ x: inner.x, y: cursorY, w: width, h: height });
					cursorY += height;
				} else if (layout === 'xfaRow') {
					await sized({ x: cursorX, y: inner.y, w: width, h: height });
					cursorX += width;
					rowHeight = Math.max(rowHeight, height);
				} else if (layout === 'xfaRlRow') {
					cursorX -= width;
					await sized({ x: cursorX, y: inner.y, w: width, h: height });
					rowHeight = Math.max(rowHeight, height);
				} else if (layout === 'xfaLrTb') {
					if (cursorX > inner.x && cursorX + width > inner.x + inner.w + 0.5) {
						cursorX = inner.x;
						cursorY += rowHeight;
						rowHeight = 0;
					}
					await sized({ x: cursorX, y: cursorY, w: width, h: height });
					cursorX += width;
					rowHeight = Math.max(rowHeight, height);
				} else {
					if (cursorX < inner.x + inner.w && cursorX - width < inner.x - 0.5) {
						cursorX = inner.x + inner.w;
						cursorY += rowHeight;
						rowHeight = 0;
					}
					cursorX -= width;
					await sized({ x: cursorX, y: cursorY, w: width, h: height });
					rowHeight = Math.max(rowHeight, height);
				}
				extent = Math.max(extent, cursorY + rowHeight);
			}
			return extent - box.y + sides(own.padding ?? own.margin)[2];
		};

		const place = async (node, box, context) => {
			if (!node || hidden(node)) return undefined;
			const degrees = rotationOf(node);
			if (degrees) return turn(node, box, context, degrees);
			if (has(node, 'xfaWrapper')) return wrapper(node, box, context);
			if (has(node, 'xfaField')) return field(node, box, context);
			if (has(node, 'xfaDraw')) return draw(node, box, context);
			if (node.name === 'div' || has(node, 'xfaSubform') || has(node, 'xfaExclgroup'))
				return container(node, box, context);
			return undefined;
		};

		/**
		 * A node CSS turns about its top left, laid out upright and then turned: its text set at
		 * the angle, its rules and boxes turned with it, and a field's box turned to where it lands.
		 */
		const turn = async (node, box, context, degrees) => {
			const counts = Object.fromEntries(
				['texts', 'strokes', 'fills', 'ellipses', 'fields'].map((key) => [key, out[key].length])
			);
			const upright = {
				...node,
				attributes: { ...node.attributes, style: { ...style(node), transform: '' } }
			};
			const used = await place(upright, box, context);
			const origin = { x: box.x, y: box.y };
			for (const line of out.texts.slice(counts.texts)) {
				for (const run of line.runs) {
					const at = turned(origin, degrees, run.x, line.baseline + (run.shift ?? 0));
					run.x = at.x;
					run.y = at.y;
				}
				line.rotate = ((line.rotate ?? 0) + degrees) % 360;
			}
			for (const stroke of out.strokes.slice(counts.strokes)) {
				const start = turned(origin, degrees, stroke.x1, stroke.y1);
				const end = turned(origin, degrees, stroke.x2, stroke.y2);
				Object.assign(stroke, { x1: start.x, y1: start.y, x2: end.x, y2: end.y });
			}
			for (const key of ['fills', 'ellipses'])
				for (const shape of out[key].slice(counts[key]))
					Object.assign(shape, turnedBox(origin, degrees, shape));
			for (const each of out.fields.slice(counts.fields)) {
				each.rect = turnedBox(origin, degrees, each.rect);
				trait(`fields turned ${degrees}°, their values set upright`, each.path);
			}
			return used;
		};

		await container(
			tree,
			{ x: 0, y: 0, w: width, h: height },
			{
				font: {
					family: 'Courier',
					size: 10,
					bold: false,
					italic: false,
					align: 'left',
					colour: [0, 0, 0],
					underline: false
				},
				path: [],
				group: null
			}
		);
		if (lacking.size)
			drop(
				`characters the faces lack, left out: ${[...lacking]
					.map(([character, names]) => `${character} (${some([...names])})`)
					.join(', ')}`
			);
		const overlaps = [];
		const upright = out.texts.filter((line) => !line.rotate && line.runs.length);
		const inks = new Map(upright.map((line) => [line, inkOf(line)]));
		for (const each of out.fields) {
			const own = owners.get(each.id) ?? new Set();
			const { x, y, w, h } = each.rect;
			let deepest = 0;
			for (const [line, ink] of inks) {
				if (own.has(line)) continue;
				if (ink.right <= x || ink.x >= x + w) continue;
				const overlap = Math.min(y + h, ink.bottom) - Math.max(y, ink.top);
				deepest = Math.max(deepest, Math.min(overlap, h));
			}
			if (deepest > 0.25)
				overlaps.push(`${each.path.join('.') || '(unnamed)'} by ${round(deepest)}pt`);
		}
		if (overlaps.length)
			drop(
				`${overlaps.length} field box${overlaps.length === 1 ? '' : 'es'} overlap the ink of printed text that is not their caption: ${some(overlaps)}`
			);
		pages.push(out);
	}
	for (const [what, paths] of traits)
		dropped.push(`${what} (${paths.length}): ${some([...new Set(paths)])}`);
	return { pages, dropped };
}

/**
 * A page's upright text as the lines `pdf-lines.mjs` reads off a drawn page: a raised or lowered
 * run is read on its own baseline, as a reader of the drawn page finds it.
 */
export function xfaLinesOf(page) {
	return page.texts
		.filter((line) => line.runs.length && !line.rotate)
		.flatMap((line) => {
			const pieces = new Map();
			for (const run of line.runs) {
				const baseline = line.baseline + (run.shift ?? 0);
				if (!pieces.has(baseline)) pieces.set(baseline, { baseline, runs: [] });
				pieces.get(baseline).runs.push(run);
			}
			return [...pieces.values()];
		})
		.map(({ baseline, runs }) => {
			const first = runs[0];
			const last = runs.at(-1);
			return {
				text: runs
					.map((run) => run.text)
					.join('')
					.replace(/\s+/g, ' ')
					.trim(),
				x: round(first.x),
				y: round(baseline),
				right: round(last.x + last.width),
				size: round(first.size),
				font: first.face.face.postscriptName ?? first.face.family
			};
		})
		.filter((line) => line.text !== '')
		.sort((a, b) => a.y - b.y || a.x - b.x);
}
