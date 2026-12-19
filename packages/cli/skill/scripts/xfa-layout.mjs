/**
 * A pure XFA form's pages as pdf.js lays them out in Node: every field with its control and the
 * box its value goes in, and every caption, rule, border and fill the background draws, each in
 * points from the page's top-left corner. pdf.js answers each page as markup positioned the way
 * its viewer's stylesheet places it; this module places it the same way without a browser, and
 * sets text in the faces `form-fonts.mjs` maps, breaking lines itself.
 */

import { verticalOf, widthOf } from './form-fonts.mjs';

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

/** The text a node and its descendants hold, as paragraphs of styled runs. */
function paragraphsOf(node, inherited) {
	const paragraphs = [];
	let current = null;
	const open = (align) => {
		current = { align, lines: [[]] };
		paragraphs.push(current);
	};
	const visit = (each, font) => {
		if (!each) return;
		const own = style(each);
		const next = {
			family: own.fontFamily ?? font.family,
			size: Number.isFinite(sizeOf(own.fontSize)) ? sizeOf(own.fontSize) : font.size,
			bold: own.fontWeight ? /bold|[6-9]00/.test(own.fontWeight) : font.bold,
			italic: own.fontStyle ? own.fontStyle === 'italic' : font.italic,
			align: own.textAlign ?? font.align
		};
		if (each.name === 'p' || (each.name === 'div' && has(each, 'xfaRich'))) open(next.align);
		if (each.name === 'br') {
			if (!current) open(next.align);
			current.lines.push([]);
			return;
		}
		if (typeof each.value === 'string' && each.value !== '') {
			if (!current) open(next.align);
			const parts = each.value.split('\n');
			parts.forEach((part, index) => {
				if (index > 0) current.lines.push([]);
				if (part !== '') current.lines.at(-1).push({ text: part, ...next });
			});
		}
		for (const child of each.children ?? []) visit(child, next);
		if (each.name === 'p') current = null;
	};
	visit(node, inherited);
	return paragraphs.filter((paragraph) => paragraph.lines.some((line) => line.length > 0));
}

/** The font a node sets for its text, from its own style and its ancestors'. */
function fontOf(node, inherited) {
	const own = style(node);
	return {
		family: own.fontFamily ?? inherited.family,
		size: Number.isFinite(sizeOf(own.fontSize)) ? sizeOf(own.fontSize) : inherited.size,
		bold: own.fontWeight ? /bold|[6-9]00/.test(own.fontWeight) : inherited.bold,
		italic: own.fontStyle ? own.fontStyle === 'italic' : inherited.italic,
		align: own.textAlign ?? inherited.align
	};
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

/** Text broken into lines a width wide, each line its runs and height, and the lines' height. */
async function breakLines(node, width, font, book) {
	const paragraphs = paragraphsOf(node, font);
	const lines = [];
	for (const paragraph of paragraphs) {
		for (const source of paragraph.lines) {
			const words = [];
			for (const run of source) {
				const face = await book.get(run.family, run.bold, run.italic);
				for (const piece of run.text.split(/(\s+)/)) {
					if (piece === '') continue;
					words.push({ text: piece, face, size: run.size, space: /^\s+$/.test(piece) });
				}
			}
			let line = { runs: [], width: 0, align: paragraph.align };
			const flush = () => {
				while (line.runs.length && line.runs.at(-1).space) line.width -= line.runs.pop().width;
				lines.push(line);
				line = { runs: [], width: 0, align: paragraph.align };
			};
			for (const word of words) {
				const advance = widthOf(word.face, word.text, word.size);
				if (word.space && line.runs.length === 0) continue;
				if (!word.space && line.width + advance > width + 0.01 && line.runs.length > 0) flush();
				if (word.space && line.runs.length === 0) continue;
				line.runs.push({ ...word, width: advance });
				line.width += advance;
			}
			flush();
		}
	}
	let height = 0;
	for (const line of lines) {
		const metrics = line.runs.length
			? line.runs.map((run) => verticalOf(run.face, run.size))
			: [verticalOf(await book.get(font.family, font.bold, font.italic), font.size)];
		const content = Math.max(...metrics.map((each) => each.ascent - each.descent));
		const sizes = line.runs.length ? line.runs.map((run) => run.size) : [font.size];
		line.height = Math.max(
			content,
			...metrics.map((each, index) =>
				Math.max(LINE_HEIGHT * sizes[index], each.ascent - each.descent + each.gap)
			)
		);
		line.ascent = (line.height - content) / 2 + Math.max(...metrics.map((each) => each.ascent));
		height += line.height;
	}
	return { lines, height };
}

/**
 * Text broken into lines inside a box: each line its runs, each run its face, size and x, and
 * the line its baseline, all in points.
 */
async function setText(node, box, font, book) {
	const { lines, height } = await breakLines(node, box.w, font, book);
	const align = verticalAlign(node);
	let top =
		box.y + (align === 'center' ? (box.h - height) / 2 : align === 'end' ? box.h - height : 0);
	const placed = [];
	for (const line of lines) {
		const baseline = top + line.ascent;
		top += line.height;
		if (line.runs.length === 0) continue;
		let x =
			line.align === 'center'
				? box.x + (box.w - line.width) / 2
				: line.align === 'right' || line.align === 'end'
					? box.x + box.w - line.width
					: box.x;
		const runs = [];
		for (const run of line.runs) {
			const last = runs.at(-1);
			if (last && last.face === run.face && last.size === run.size) {
				last.text += run.text;
				last.width += run.width;
			} else runs.push({ text: run.text, face: run.face, size: run.size, x, width: run.width });
			x += run.width;
		}
		runs[0].text = runs[0].text.replace(/^\s+/, '');
		runs.at(-1).text = runs.at(-1).text.replace(/\s+$/, '');
		placed.push({ baseline, runs: runs.filter((run) => run.text !== '') });
	}
	return placed;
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
 * @param {import('pdfjs-dist').PDFDocumentProxy} document a document opened with `enableXfa`
 *   whose `isPureXfa` is true
 * @param {Awaited<ReturnType<import('./form-fonts.mjs').fontBook>>} book
 */
export async function xfaPages(document, book) {
	const pages = [];
	const dropped = [];
	let serial = 0;
	for (let number = 1; number <= document.numPages; number++) {
		const page = await document.getPage(number);
		const tree = await page.getXfa();
		const width = px(style(tree).width) || page.view[2] - page.view[0];
		const height = px(style(tree).height) || page.view[3] - page.view[1];
		const out = { number, width, height, fields: [], texts: [], strokes: [], fills: [] };
		const drop = (what) => dropped.push(`page ${number}: ${what}`);

		const text = async (node, box, font) => {
			const lines = await setText(node, box, font, book);
			if (lines.length) out.texts.push(...lines);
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
				} else drop(`${name ?? 'a draw'} is a ${shape.name}, not drawn`);
			}
		};

		const field = async (node, box, context) => {
			const name = node.attributes?.xfaName ?? '';
			const path = [...context.path, name].filter(Boolean);
			const inner = inset(box, style(node).padding ?? style(node).margin);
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
			if (!control) {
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
			if (caption && captionBox && captionBox.w > 0 && captionBox.h > 0)
				await text(caption, inset(captionBox, style(caption).padding), fontOf(caption, font));
			const ui = style(control);
			if (ui.borderStyle) out.strokes.push(...edgesOf(widget, ui));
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
				caption: captionText || null
			};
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
					.filter((child) => child.name === 'option')
					.map((child) => ({
						value: String(child.attributes?.value ?? child.value ?? '').trim(),
						label: String(child.value ?? '').trim()
					}))
					.filter((option) => option.value !== '' || option.label !== '');
				out.fields.push({ ...entry, kind: 'choice', options });
			} else if (type === 'button') drop(`field ${path.join('.')} is a button, left out`);
			else if (type === 'textarea' || type === 'text' || type === undefined)
				out.fields.push({
					...entry,
					kind: type === 'textarea' ? 'multiline' : 'text',
					maxLen:
						Number(control.attributes?.maxLength) > 0 ? Number(control.attributes.maxLength) : null
				});
			else drop(`field ${path.join('.')} is a ${type} control, left out`);
		};

		const draw = async (node, box, context) => {
			const inner = inset(box, style(node).padding ?? style(node).margin);
			const name = node.attributes?.xfaName;
			for (const child of node.children ?? []) {
				if (child.name === 'svg') svg(child, inner, name);
				else if (child.name === 'img') drop(`${name ?? 'a draw'} is an image, not drawn`);
			}
			const words = textOf(node);
			if (words) await text(words, inner, fontOf(node, context.font));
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
			const inner = inset(box, own.padding ?? own.margin);
			const layout = has(node, 'xfaLr')
				? 'xfaRow'
				: has(node, 'xfaRl')
					? 'xfaRlRow'
					: (LAYOUTS.find((each) => has(node, each)) ?? 'xfaPosition');
			let cursorX = layout === 'xfaRlTb' || layout === 'xfaRlRow' ? inner.x + inner.w : inner.x;
			let cursorY = inner.y;
			let rowHeight = 0;
			for (const child of node.children ?? []) {
				if (hidden(child)) continue;
				const each = style(child);
				const w = length(each.width, inner.w);
				const h = length(each.height, inner.h);
				const width = Number.isFinite(w) ? w : inner.w;
				const height = await heightOf(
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
					continue;
				}
				const positioned =
					each.position === 'absolute' ||
					Number.isFinite(px(each.top)) ||
					Number.isFinite(px(each.left));
				if (positioned || !has(child, 'xfaWrapper') || layout === 'xfaPosition') {
					await place(
						child,
						{
							x: inner.x + (length(each.left, inner.w) || 0),
							y: inner.y + (length(each.top, inner.h) || 0),
							w: width,
							h: height
						},
						next
					);
					continue;
				}
				if (layout === 'xfaTb' || layout === 'xfaTable') {
					await place(child, { x: inner.x, y: cursorY, w: width, h: height }, next);
					cursorY += height;
				} else if (layout === 'xfaRow') {
					await place(child, { x: cursorX, y: inner.y, w: width, h: height }, next);
					cursorX += width;
				} else if (layout === 'xfaRlRow') {
					cursorX -= width;
					await place(child, { x: cursorX, y: inner.y, w: width, h: height }, next);
				} else if (layout === 'xfaLrTb') {
					if (cursorX > inner.x && cursorX + width > inner.x + inner.w + 0.5) {
						cursorX = inner.x;
						cursorY += rowHeight;
						rowHeight = 0;
					}
					await place(child, { x: cursorX, y: cursorY, w: width, h: height }, next);
					cursorX += width;
					rowHeight = Math.max(rowHeight, height);
				} else {
					if (cursorX < inner.x + inner.w && cursorX - width < inner.x - 0.5) {
						cursorX = inner.x + inner.w;
						cursorY += rowHeight;
						rowHeight = 0;
					}
					cursorX -= width;
					await place(child, { x: cursorX, y: cursorY, w: width, h: height }, next);
					rowHeight = Math.max(rowHeight, height);
				}
			}
		};

		const place = async (node, box, context) => {
			if (!node || hidden(node)) return;
			if (has(node, 'xfaWrapper')) return wrapper(node, box, context);
			if (has(node, 'xfaField')) return field(node, box, context);
			if (has(node, 'xfaDraw')) return draw(node, box, context);
			if (node.name === 'div' || has(node, 'xfaSubform') || has(node, 'xfaExclgroup'))
				return container(node, box, context);
		};

		await container(
			tree,
			{ x: 0, y: 0, w: width, h: height },
			{
				font: { family: 'Courier', size: 10, bold: false, italic: false, align: 'left' },
				path: [],
				group: null
			}
		);
		pages.push(out);
	}
	return { pages, dropped };
}

/** A page's text as the lines `pdf-lines.mjs` reads off a drawn page. */
export function xfaLinesOf(page) {
	return page.texts
		.filter((line) => line.runs.length)
		.map((line) => {
			const first = line.runs[0];
			const last = line.runs.at(-1);
			return {
				text: line.runs
					.map((run) => run.text)
					.join('')
					.replace(/\s+/g, ' ')
					.trim(),
				x: round(first.x),
				y: round(line.baseline),
				right: round(last.x + last.width),
				size: round(first.size),
				font: first.face.face.postscriptName ?? first.face.family
			};
		})
		.sort((a, b) => a.y - b.y || a.x - b.x);
}
