/**
 * A PDF form read for its quill: each field with its kind, page and box, and what its
 * background needs. A fillable form keeps its own pages, its fields taken off them; a pure XFA
 * form, whose one drawn page is a placeholder, has its pages laid out from its template by
 * `xfa-layout.mjs`. Every box is in points from its page's top-left corner, as `Form.yaml`
 * places fields.
 */

import { readFile } from 'node:fs/promises';
import { fontBook } from './form-fonts.mjs';
import { openPdf } from './pdf-modules.mjs';
import { xfaPages } from './xfa-layout.mjs';

/** pdf.js's annotation type for a form field's widget, and its border styles. */
const WIDGET = 20;
const DASHED = 2;
const UNDERLINE = 5;
/** A choice field's flag for a box a writer may type in. */
const EDIT = 1 << 18;

/** A field value as text, a list of choices joined by line. */
const textOf = (value) =>
	Array.isArray(value)
		? value.join('\n')
		: typeof value === 'string'
			? value.replace(/\r\n?/g, '\n')
			: '';

/**
 * What a widget carries that its quill field does not: settings the acroform backend has no
 * equivalent for, each named for the converter's report.
 */
function traitsOf(widget) {
	const traits = [];
	if (widget.readOnly) traits.push('read-only');
	if (widget.required) traits.push('required');
	if (widget.password) traits.push('password');
	if (widget.comb) traits.push('comb');
	if (widget.textAlignment === 1) traits.push('centred');
	if (widget.textAlignment === 2) traits.push('right-aligned');
	if (widget.fieldType === 'Ch' && !widget.combo) traits.push('list box');
	if (widget.fieldType === 'Ch' && widget.multiSelect) traits.push('multi-select');
	if (widget.fieldType === 'Ch' && widget.combo && widget.fieldFlags & EDIT)
		traits.push('editable');
	return traits;
}

/**
 * The value a widget ships as its default: text, a choice, a radio button's option, or `true`
 * for a checked box. `filled` says the field also holds a value someone typed over it.
 */
function valueOf(widget) {
	const initial = textOf(widget.defaultFieldValue);
	const current = textOf(widget.fieldValue);
	const filled = current.trim() !== '' && current !== 'Off' && current !== initial;
	if (widget.fieldType === 'Btn') {
		if (!initial || initial === 'Off') return { value: null, filled };
		if (widget.checkBox)
			return { value: initial === String(widget.exportValue) ? true : null, filled };
		return { value: initial, filled };
	}
	if (
		widget.fieldType === 'Ch' &&
		Array.isArray(widget.defaultFieldValue) &&
		widget.defaultFieldValue.length > 1
	)
		return { value: null, filled };
	return { value: initial.trim() ? initial : null, filled };
}

const rgb = (channels) =>
	channels && channels.length >= 3 ? [...channels].slice(0, 3).map((each) => each / 255) : null;

/** A fillable form's fields off its widget annotations. */
async function acroFields(document) {
	const pages = [];
	const dropped = [];
	for (let number = 1; number <= document.numPages; number++) {
		const page = await document.getPage(number);
		const [left, bottom, right, top] = page.view;
		const out = {
			number,
			width: right - left,
			height: top - bottom,
			rotate: page.rotate,
			fields: [],
			decorations: []
		};
		if (page.rotate)
			dropped.push(`page ${number} is rotated ${page.rotate}°; its boxes are placed unrotated`);
		const printed = new Set(
			(await page.getAnnotations({ intent: 'print' })).map((annotation) => annotation.id)
		);
		for (const widget of await page.getAnnotations({ intent: 'any' })) {
			if (widget.annotationType !== WIDGET) continue;
			const name = widget.fieldName ?? '';
			const named = name || '(unnamed)';
			// A widget with no flags at all was never marked screen-only, and its producer's viewer
			// shows it; a quill prints the widgets it writes itself.
			if (!printed.has(widget.id) && widget.annotationFlags !== 0) {
				dropped.push(`field ${named} does not print, left out`);
				continue;
			}
			const [x1, y1, x2, y2] = widget.rect;
			const rect = { x: x1 - left, y: top - y2, w: x2 - x1, h: y2 - y1 };
			if (!(Math.round(rect.w * 100) > 0 && Math.round(rect.h * 100) > 0)) {
				dropped.push(`field ${named} has no width or height, left out`);
				continue;
			}
			if (
				rect.x >= right - left ||
				rect.x + rect.w <= 0 ||
				rect.y >= top - bottom ||
				rect.y + rect.h <= 0
			) {
				dropped.push(`field ${named} lies off page ${number}, left out`);
				continue;
			}
			const entry = {
				path: name.split('.').filter(Boolean),
				...(name ? {} : { id: widget.id }),
				page: number - 1,
				rect,
				tooltip: widget.alternativeText || null,
				...valueOf(widget),
				traits: traitsOf(widget)
			};
			const border = rgb(widget.borderColor);
			const width = widget.borderStyle?.width || (border ? 1 : 0);
			const fill = rgb(widget.backgroundColor);
			if (!widget.hidden && ((border && width > 0) || fill))
				out.decorations.push({
					box: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
					border: border && width > 0 ? border : null,
					width,
					underline: widget.borderStyle?.style === UNDERLINE,
					dash: widget.borderStyle?.style === DASHED ? (widget.borderStyle.dashArray ?? [3]) : null,
					cells: widget.comb ? widget.maxLen : null,
					fill
				});
			if (widget.hidden) dropped.push(`field ${name} is hidden, left out`);
			else if (widget.fieldType === 'Tx')
				out.fields.push({
					...entry,
					kind: widget.multiLine ? 'multiline' : 'text',
					maxLen: widget.maxLen > 0 ? widget.maxLen : null
				});
			else if (widget.fieldType === 'Btn' && widget.checkBox)
				out.fields.push({ ...entry, kind: 'checkbox', option: String(widget.exportValue ?? '') });
			else if (widget.fieldType === 'Btn' && widget.radioButton)
				out.fields.push({
					...entry,
					kind: 'radio',
					group: entry.path,
					option: String(widget.buttonValue ?? ''),
					label: String(widget.buttonValue ?? '')
				});
			else if (widget.fieldType === 'Ch')
				out.fields.push({
					...entry,
					kind: 'choice',
					options: (widget.options ?? []).map((option) => ({
						value: String(option.exportValue ?? option.displayValue ?? '').trim(),
						label: String(option.displayValue ?? option.exportValue ?? '').trim()
					}))
				});
			else if (widget.fieldType === 'Sig') out.fields.push({ ...entry, kind: 'signature' });
			else
				dropped.push(
					`field ${name} is a ${widget.pushButton ? 'button' : (widget.fieldType ?? 'widget')}, left out`
				);
		}
		pages.push(out);
	}
	return { pages, dropped };
}

/**
 * @param {string} path
 * @returns {Promise<{ kind: 'acroform' | 'xfa', title: string | null, bytes: Uint8Array,
 *   pages: Array<{ number: number, width: number, height: number, fields: object[] }>,
 *   dropped: string[], substituted: Map<string, string>, book: object | null }>}
 */
export async function readForm(path) {
	const bytes = new Uint8Array(await readFile(path));
	const { task, document } = await openPdf(bytes);
	try {
		const { info } = await document.getMetadata().catch(() => ({ info: {} }));
		const title = typeof info?.Title === 'string' && info.Title.trim() ? info.Title.trim() : null;
		if (document.isPureXfa) {
			const book = await fontBook();
			const { pages, dropped } = await xfaPages(document, book);
			return { kind: 'xfa', title, bytes, pages, dropped, substituted: book.substituted, book };
		}
		const { pages, dropped } = await acroFields(document);
		if (!pages.some((page) => page.fields.length > 0)) {
			const fieldsLeft = dropped.filter((line) => line.startsWith('field '));
			throw new Error(
				fieldsLeft.length
					? `${path} has form fields, but none a quill can fill, so it reads as a document, whose quill is built from it as an example (\`npx quillmark docs make-quill\`):\n${fieldsLeft.map((line) => `  ${line}`).join('\n')}`
					: `${path} has no form fields: it is a document, not a form, and its quill is built from it as an example (\`npx quillmark docs make-quill\`).`
			);
		}
		return { kind: 'acroform', title, bytes, pages, dropped, substituted: new Map(), book: null };
	} finally {
		await task.destroy();
	}
}
