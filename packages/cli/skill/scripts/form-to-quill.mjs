#!/usr/bin/env node
/**
 * A PDF form as an acroform quill: `Quill.yaml` with a field per form field, `Form.yaml`
 * placing each one, and `form.pdf`, the background the acroform backend fills. A fillable
 * form's background is its own pages with their fields taken off; a pure XFA form's is drawn
 * from its template's layout, its captions set in open faces with the metrics of the ones it
 * names. What could not be carried over is listed, never dropped silently.
 *
 * Usage: node form-to-quill.mjs <form.pdf> <quills/name> [--force]
 * Writes <quills/name>/0.1.0/. Exits 0 when written, 2 when the form cannot be read or the
 * version directory already exists without --force.
 */

import { mkdir, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { readForm } from './form-read.mjs';
import { requireModule } from './pdf-modules.mjs';

const VERSION = '0.1.0';
const FORM_SCHEMA = 'quillmark/form@0.3.0';

const args = process.argv.slice(2);
const force = args.includes('--force');
const [source, target] = args.filter((arg) => !arg.startsWith('--'));
if (!source || !target) {
	console.error('Usage: node form-to-quill.mjs <form.pdf> <quills/name> [--force]');
	process.exit(2);
}
const name = basename(target);
if (!/^[a-z][a-z0-9_]*$/.test(name)) {
	console.error(`${name} is not a quill name: use snake_case, as quills/<name>.`);
	process.exit(2);
}
const directory = join(target, VERSION);
if (!force && (await stat(directory).catch(() => null))) {
	console.error(`${directory} exists; pass --force to write over it.`);
	process.exit(2);
}

let form;
try {
	form = await readForm(source);
} catch (error) {
	console.error(error.message);
	process.exit(2);
}

const round = (value) => Math.round(value * 100) / 100;

/** A label's words, lower case: a camel-cased name split where a new word starts. */
const wordsOf = (text) =>
	String(text ?? '')
		.normalize('NFKD')
		.replace(/\[\d+\]/g, '')
		.replace(/([a-z\d])([A-Z][a-z])/g, '$1 $2')
		.replace(/([A-Z])([A-Z][a-z]{2,})/g, '$1 $2')
		.replace(/[^A-Za-z\d]+/g, ' ')
		.trim()
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean);

/** A word list as a schema key: lower snake_case, starting with a letter. */
const slug = (text) => wordsOf(text).slice(0, 6).join('_');

/** A name a form tool gave a field by default, which says nothing about what it holds. */
const GENERIC =
	/^(text|text_?field|field|fill(_?in)?|check_?box|button|radio_?button|radio|drop_?down(_?list)?|list_?box|combo_?box|date_?field|date_?time_?field|numeric_?field|decimal_?field|untitled|signature_?field|group|subform)(_?\d+)*$/;

/** The words a field's key is made of: its own name, else its label; none where neither says anything. */
function keyWords(path, label) {
	const segments = path.map((segment) => slug(segment)).filter(Boolean);
	const own = segments.at(-1) ?? '';
	if (own && !GENERIC.test(own) && !/^\d/.test(own)) return own.split('_');
	const words = wordsOf(label);
	if (words.length && !GENERIC.test(words.slice(0, 6).join('_'))) return words;
	const parent = segments.at(-2);
	return /^\d+$/.test(own) && parent && !GENERIC.test(parent) ? [...parent.split('_'), own] : [];
}

const MAX_KEY = 48;
const keyOf = (words, index) => {
	let key = words.slice(0, 6).join('_') || `field_${index}`;
	if (/^\d/.test(key)) key = `field_${key}`;
	return key.slice(0, MAX_KEY).replace(/_+$/, '');
};

const taken = new Set(['body']);
function claim(key) {
	let unique = key;
	for (let n = 2; taken.has(unique); n++)
		unique = `${key.slice(0, MAX_KEY - String(n).length - 1).replace(/_+$/, '')}_${n}`;
	taken.add(unique);
	return unique;
}

/**
 * Keys for labels that share their first words, each told apart by the words where the labels
 * differ, after as many shared words as name what they have in common.
 */
function distinguished(lists, index) {
	const keys = lists.map((words, at) => keyOf(words, index[at]));
	const sharing = new Map();
	keys.forEach((key, at) => {
		if (lists[at].length) sharing.set(key, [...(sharing.get(key) ?? []), at]);
	});
	for (const members of sharing.values()) {
		if (members.length < 2) continue;
		const words = members.map((at) => lists[at]);
		const shortest = Math.min(...words.map((each) => each.length));
		let head = 0;
		while (head < shortest && words.every((each) => each[head] === words[0][head])) head++;
		let tail = 0;
		while (
			tail < shortest - head &&
			words.every((each) => each.at(-1 - tail) === words[0].at(-1 - tail))
		)
			tail++;
		for (const at of members) {
			const differing = lists[at].slice(head, lists[at].length - tail).slice(0, 3);
			if (differing.length)
				keys[at] = keyOf([...lists[at].slice(0, Math.min(head, 3)), ...differing], index[at]);
		}
	}
	return keys;
}

/** What a field holds, in the form's own words, its numbering left off. */
const describe = (...texts) => {
	const text = texts.find((each) => each && String(each).trim());
	return text
		? String(text)
				.replace(/\s+/g, ' ')
				.replace(/^\(?(\d{1,3}[a-z]?|[A-Za-z]|[ivxIVX]{2,4})[.)]\s+/, '')
				.replace(/[:\s]+$/, '')
				.trim() || undefined
		: undefined;
};

/** Characters Windows-1252 holds, the encoding the backend's drawn preview sets text in. */
const CP1252 = String.raw`\t\n\x20-\x7e\xa0-\xff\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178`;
const WINDOWS_1252 = new RegExp(`^[${CP1252}]*$`);
const OUTSIDE_1252 = new RegExp(`[^${CP1252}]`, 'g');

/**
 * Whether the backend prints `value` in a box `rect` at a size a reader can read: it sets
 * Helvetica at 65% of the box's height, between 4 and 12 pt, shrinking a line to the box's
 * width or wrapped lines to its height, and warns below 6 pt.
 */
let helvetica;
try {
	const { PDFDocument, StandardFonts } = await requireModule('pdf-lib');
	helvetica = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
} catch (error) {
	console.error(error.message);
	process.exit(2);
}
function readable(value, { w, h }, lines) {
	const width = (text) => helvetica.widthOfTextAtSize(text.replace(OUTSIDE_1252, '?'), 1);
	const room = w - 4;
	let size = Math.min(Math.max(h * 0.65, 4), 12);
	if (!lines) {
		const widest = Math.max(...value.split('\n').map(width));
		if (widest * size > room) size = Math.floor((room / widest) * 100) / 100;
		return size >= 6;
	}
	const wrapped = (at) => {
		let count = 0;
		for (const paragraph of value.split('\n')) {
			let line = '';
			count++;
			for (const word of paragraph.split(' ')) {
				const next = line ? `${line} ${word}` : word;
				if (line && width(next) * at > room) {
					count++;
					line = word;
				} else line = next;
			}
		}
		return count;
	};
	while (size >= 6 && 1 + size + (wrapped(size) - 1) * size * 1.2 > h) size -= 0.5;
	return size >= 6;
}

const rectOf = ({ x, y, w, h }) => ({ x: round(x), y: round(y), w: round(w), h: round(h) });

/**
 * Each form field once, in page then reading order, with every box it fills. Boxes whose
 * heights mostly overlap read as one row, left to right, so a box a fraction of a point higher
 * than its neighbour does not jump ahead of it.
 */
const rows = [];
for (const widget of form.pages
	.flatMap((page) => page.fields)
	.sort((a, b) => a.page - b.page || a.rect.y - b.rect.y || a.rect.x - b.rect.x)) {
	const { y, h } = widget.rect;
	const row = rows.findLast(
		(each) =>
			each.page === widget.page &&
			Math.min(y + h, each.y + each.h) - Math.max(y, each.y) >= 0.5 * Math.max(h, each.h)
	);
	if (row) row.members.push(widget);
	else rows.push({ page: widget.page, y, h, members: [widget] });
}
const widgets = rows.flatMap((row) => row.members.sort((a, b) => a.rect.x - b.rect.x));
const groups = new Map();
for (const widget of widgets) {
	const identity =
		widget.kind === 'radio'
			? `radio:${widget.groupId ?? widget.group.join('.')}`
			: `${widget.kind}:${widget.id ?? widget.path.join('.')}`;
	if (!groups.has(identity)) groups.set(identity, []);
	groups.get(identity).push(widget);
}

/** A box name in `Form.yaml`, unique among every box the quill places. */
const boxes = new Set();
function boxName(base) {
	let unique = base;
	for (let n = 2; boxes.has(unique); n++) unique = `${base}_${n}`;
	boxes.add(unique);
	return unique;
}

/**
 * The value each button of a group stands for: its export value, else its caption or name
 * where the export values do not tell the buttons apart.
 */
function optionsOf(members) {
	const distinct = (values) => values.every(Boolean) && new Set(values).size === values.length;
	const exported = members.map((member) => String(member.option ?? '').trim());
	if (distinct(exported)) return exported;
	const labelled = members.map((member) => String(member.label ?? member.path.at(-1) ?? '').trim());
	if (distinct(labelled)) return labelled;
	return members.map((_, at) => `option_${at + 1}`);
}

/** Whether a button ships checked: its own `true`, or its group's value naming its option. */
const checked = (member) =>
	member.value === true || (typeof member.value === 'string' && member.value === member.option);

/** Keys as a list, cut to the first few where there are many. */
const named = (keys, few = 6) =>
	keys.length > few
		? `${keys.slice(0, few).join(', ')} and ${keys.length - few} more`
		: keys.join(', ');

const fields = {};
const placed = [];
const unbound = [];
const report = [];
const traits = new Map();
const filled = [];
const outside = [];
const bound = [...groups.values()].filter(([first]) => first.kind !== 'signature');
const labelsOf = (members) => {
	const [first] = members;
	const tooltip = members.map((member) => member.tooltip).find(Boolean);
	const lone = first.kind === 'radio' && members.length === 1;
	const caption =
		first.kind === 'radio' && !lone ? null : members.map((member) => member.caption).find(Boolean);
	const path = first.kind === 'radio' ? first.group : first.unnamed ? [] : first.path;
	return { tooltip, caption, path, lone };
};
const keys = distinguished(
	bound.map((members) => {
		const { tooltip, caption, path } = labelsOf(members);
		return keyWords(path, describe(tooltip, caption));
	}),
	bound.map((members) => [...groups.values()].indexOf(members) + 1)
);
let index = 0;
for (const members of groups.values()) {
	index++;
	const [first] = members;
	if (first.kind === 'signature') {
		for (const member of members)
			unbound.push({
				name: boxName(
					keyOf(keyWords(member.unnamed ? [] : member.path, member.tooltip ?? 'signature'), index)
				),
				type: 'signature',
				page: member.page,
				rect: rectOf(member.rect),
				...(describe(member.tooltip) ? { tooltip: describe(member.tooltip) } : {})
			});
		continue;
	}
	const { tooltip, caption, lone } = labelsOf(members);
	const kind = lone
		? 'checkbox'
		: first.kind === 'checkbox' && new Set(members.map((member) => member.option)).size > 1
			? 'radio'
			: first.kind;
	const options = kind === 'radio' ? optionsOf(members) : null;
	const key = claim(keys[bound.indexOf(members)]);
	const spec = {};
	const shipped = members.map((member) => member.value).find((value) => value != null);
	let initial;
	if (kind === 'text' || kind === 'multiline') {
		spec.type = 'text';
		const lines = members.some((member) => member.kind === 'multiline');
		if (lines) spec.shape = 'lines';
		const max = members.map((member) => member.maxLen).find((value) => value > 0);
		if (max) spec.max = max;
		if (typeof shipped === 'string') initial = lines ? shipped : shipped.replace(/\s*\n\s*/g, ' ');
		if (initial && max && initial.length > max) {
			report.push(`${key}: its default is longer than its ${max} characters, not carried`);
			initial = undefined;
		}
		if (initial && !members.every((member) => readable(initial, member.rect, lines))) {
			report.push(
				`${key}: its default "${initial}" prints too small to read in its box, not carried`
			);
			initial = undefined;
		}
	} else if (kind === 'checkbox') {
		spec.type = 'boolean';
		if (members.some(checked)) initial = true;
	} else if (kind === 'choice' || kind === 'radio') {
		const values = [];
		for (const value of kind === 'choice'
			? first.options.map((option) => String(option.value ?? '').trim())
			: options)
			if (value && !values.includes(value)) values.push(value);
		if (values.length === 0) {
			report.push(`${key}: a dropdown with no options, left out`);
			continue;
		}
		spec.type = 'enum';
		spec.values = values;
		if (kind === 'radio') {
			const at = members.findIndex(checked);
			if (at !== -1) initial = options[at];
		} else if (typeof shipped === 'string' && shipped.trim()) {
			const wanted = shipped.trim();
			initial =
				first.options.find((option) => option.value === wanted || option.label === wanted)?.value ||
				undefined;
			if (!values.includes(initial)) {
				report.push(`${key}: its default "${wanted}" is none of its options, not carried`);
				initial = undefined;
			} else if (!members.every((member) => readable(initial, member.rect, false))) {
				report.push(
					`${key}: its default "${initial}" prints too small to read in its box, not carried`
				);
				initial = undefined;
			}
		}
		if (!values.every((value) => WINDOWS_1252.test(value))) outside.push(key);
	}
	const title = describe(caption);
	const told = describe(tooltip);
	if (title) spec.title = title;
	if (told && told.toLowerCase() !== title?.toLowerCase()) spec.description = told;
	if (initial !== undefined) {
		spec.default = initial;
		if (typeof initial === 'string' && !WINDOWS_1252.test(initial) && !outside.includes(key))
			outside.push(key);
	}
	if (members.some((member) => member.filled)) filled.push(key);
	for (const trait of new Set(members.flatMap((member) => member.traits ?? [])))
		traits.set(trait, [...(traits.get(trait) ?? []), key]);
	fields[key] = spec;
	members.forEach((member, at) => {
		const entry = {
			name: boxName(members.length > 1 ? `${key}_${at + 1}` : key),
			schema_field: key,
			page: member.page,
			rect: rectOf(member.rect)
		};
		if (kind === 'radio') entry.option = options[at];
		if (spec.title && !spec.description) entry.tooltip = spec.title;
		placed.push(entry);
	});
}

/** What each trait a form field carries becomes in the quill. */
const TRAITS = {
	'read-only': 'Read-only, filled like any other field',
	required: 'Required, not marked so in the quill',
	password: 'Password, filled as plain text',
	comb: 'Comb, one character per cell, filled as plain text',
	centred: 'Centred, filled left-aligned',
	'right-aligned': 'Right-aligned, filled left-aligned',
	'list box': 'List box, made a dropdown: its options no longer show on the page',
	'multi-select': 'Multi-select list, made a dropdown of one choice',
	editable: 'Dropdown a writer could type into, made a fixed choice'
};
const CHANGED = new Set(['list box', 'multi-select', 'editable']);
for (const [trait, holders] of traits)
	report.push(
		`${TRAITS[trait]} (${holders.length}): ${named(holders, CHANGED.has(trait) ? holders.length : 6)}`
	);
if (filled.length)
	report.push(`Filled in, the value not carried as a default (${filled.length}): ${named(filled)}`);
if (outside.length)
	report.push(
		`${named(outside)}: a default or option holds characters outside Windows-1252, which the form's drawn preview shows as "?"`
	);

const title = form.title ?? basename(source).replace(/\.pdf$/i, '');
const quill = {
	quill: {
		name,
		version: VERSION,
		backend: 'acroform',
		description: `${title}, filled in as its own PDF form`
	},
	schema: {
		main: {
			title,
			fields
		}
	}
};
const spec = {
	schema: FORM_SCHEMA,
	fields: placed,
	...(unbound.length ? { widgets: unbound } : {})
};

/** The background: a fillable form's own pages without their fields, or the XFA layout drawn. */
async function background() {
	const { PDFDocument, PDFName, rgb, LineCapStyle } = await requireModule('pdf-lib');
	if (form.kind === 'acroform') {
		let document;
		try {
			document = await PDFDocument.load(form.bytes, { updateMetadata: false });
		} catch (error) {
			if (error?.constructor?.name === 'EncryptedPDFError')
				throw new Error(
					`${source} is encrypted, and its pages cannot be copied until it is decrypted: run \`qpdf --decrypt ${source} decrypted.pdf\` and convert that.`
				);
			throw error;
		}
		for (const page of document.getPages()) {
			const annots = page.node.Annots();
			if (!annots) continue;
			for (let each = annots.size() - 1; each >= 0; each--) {
				const annot = annots.lookup(each);
				if (annot?.get?.(PDFName.of('Subtype'))?.toString() === '/Widget') annots.remove(each);
			}
			if (annots.size() === 0) page.node.delete(PDFName.of('Annots'));
			else page.node.set(PDFName.of('Annots'), document.context.obj(annots.asArray()));
		}
		const kept = await PDFDocument.create({ updateMetadata: false });
		const copied = await kept.copyPages(document, document.getPageIndices());
		copied.forEach((page, at) => {
			kept.addPage(page);
			const read = form.pages[at];
			if (!read) return;
			for (const { box, border, width, underline, dash, cells, fill } of read.decorations) {
				if (fill)
					page.drawRectangle({
						x: box.x,
						y: box.y,
						width: box.w,
						height: box.h,
						color: rgb(...fill),
						borderWidth: 0
					});
				if (!border) continue;
				const stroke = {
					color: rgb(...border),
					thickness: width,
					...(dash ? { dashArray: dash } : {})
				};
				const inside = width / 2;
				const [left, bottom] = [box.x + inside, box.y + inside];
				const [right, top] = [box.x + box.w - inside, box.y + box.h - inside];
				const edges = underline
					? [[left, bottom, right, bottom]]
					: [
							[left, bottom, right, bottom],
							[right, bottom, right, top],
							[right, top, left, top],
							[left, top, left, bottom],
							...Array.from({ length: cells > 1 ? cells - 1 : 0 }, (_, at) => {
								const x = box.x + ((at + 1) * box.w) / cells;
								return [x, bottom, x, top];
							})
						];
				for (const [x1, y1, x2, y2] of edges)
					page.drawLine({
						start: { x: x1, y: y1 },
						end: { x: x2, y: y2 },
						lineCap: LineCapStyle.Projecting,
						...stroke
					});
			}
		});
		return kept.save({ useObjectStreams: false, addDefaultPage: false });
	}

	const { PDFRawStream, decodePDFRawStream, degrees, setCharacterSpacing } =
		await requireModule('pdf-lib');
	const fontkit = (await requireModule('@pdf-lib/fontkit')).default;
	const document = await PDFDocument.create();
	document.registerFontkit(fontkit);
	if (form.title) document.setTitle(form.title);
	const embedded = new Map();
	const embed = async (font) => {
		if (!embedded.has(font.id))
			embedded.set(
				font.id,
				await document.embedFont(font.bytes, { subset: true, customName: font.face.postscriptName })
			);
		return embedded.get(font.id);
	};
	for (const read of form.pages) {
		const page = document.addPage([read.width, read.height]);
		const flip = (y) => read.height - y;
		for (const fill of read.fills)
			page.drawRectangle({
				x: fill.x,
				y: flip(fill.y + fill.h),
				width: fill.w,
				height: fill.h,
				color: rgb(...fill.colour)
			});
		for (const ellipse of read.ellipses)
			page.drawEllipse({
				x: ellipse.x + ellipse.w / 2,
				y: flip(ellipse.y + ellipse.h / 2),
				xScale: ellipse.w / 2,
				yScale: ellipse.h / 2,
				...(ellipse.fill ? { color: rgb(...ellipse.fill) } : {}),
				...(ellipse.width > 0
					? { borderColor: rgb(...ellipse.colour), borderWidth: ellipse.width }
					: {})
			});
		for (const stroke of read.strokes)
			page.drawLine({
				start: { x: stroke.x1, y: flip(stroke.y1) },
				end: { x: stroke.x2, y: flip(stroke.y2) },
				thickness: stroke.width,
				color: rgb(...stroke.colour),
				lineCap: stroke.butt ? LineCapStyle.Butt : LineCapStyle.Projecting,
				...(stroke.dash === 'dash'
					? { dashArray: [3 * stroke.width, 3 * stroke.width] }
					: stroke.dash === 'dot'
						? { dashArray: [stroke.width, stroke.width] }
						: {})
			});
		for (const line of read.texts)
			for (const run of line.runs) {
				if (run.spacing) page.pushOperators(setCharacterSpacing(run.spacing));
				page.drawText(run.text, {
					x: run.x,
					y: flip(run.y ?? line.baseline + (run.shift ?? 0)),
					size: run.size,
					font: await embed(run.face),
					color: rgb(...run.colour),
					...(line.rotate ? { rotate: degrees(-line.rotate) } : {})
				});
				if (run.spacing) page.pushOperators(setCharacterSpacing(0));
			}
	}
	await document.flush();
	// fontkit writes a CFF subset's header with an offset size outside 1 to 4, which FreeType
	// (Poppler, MuPDF) refuses and PDFium replaces with a sans; 4 holds any offset.
	for (const [ref, object] of document.context.enumerateIndirectObjects()) {
		if (!(object instanceof PDFRawStream)) continue;
		if (object.dict.get(PDFName.of('Subtype')) !== PDFName.of('CIDFontType0C')) continue;
		const program = decodePDFRawStream(object).decode();
		program[3] = 4;
		document.context.assign(
			ref,
			document.context.flateStream(program, { Subtype: 'CIDFontType0C' })
		);
	}
	return document.save({ useObjectStreams: false, addDefaultPage: false });
}

let pdf;
try {
	pdf = await background();
} catch (error) {
	console.error(error.message);
	process.exit(2);
}

await mkdir(directory, { recursive: true });
const yaml = (value) => stringify(value, { lineWidth: 0, version: '1.1' });
await writeFile(join(directory, 'Quill.yaml'), yaml(quill));
await writeFile(join(directory, 'Form.yaml'), yaml(spec));
await writeFile(join(directory, 'form.pdf'), pdf);

const kinds = {};
for (const each of Object.values(fields)) kinds[each.type] = (kinds[each.type] ?? 0) + 1;
console.log(
	`${directory}: ${form.kind === 'xfa' ? 'an XFA form, its background drawn from its layout' : 'a fillable form, its pages kept'}; ${form.pages.length} page${form.pages.length === 1 ? '' : 's'}, ${Object.keys(fields).length} fields (${Object.entries(
		kinds
	)
		.map(([type, count]) => `${count} ${type}`)
		.join(
			', '
		)}), ${placed.length} boxes${unbound.length ? `, ${unbound.length} signature boxes` : ''}.`
);
for (const [named, family] of form.substituted) console.log(`  ${named} is set in ${family}.`);
for (const line of [...form.dropped, ...report]) console.log(`  ${line}`);
const comparePath = fileURLToPath(new URL('compare.mjs', import.meta.url));
const compare = relative(process.cwd(), comparePath).startsWith('..')
	? comparePath
	: relative(process.cwd(), comparePath);
const rendered = `${name}-example.pdf`;
console.log(
	[
		'Next:',
		`  1. In Quill.yaml, give each field a plain name, a description and an example; in Form.yaml, rename its schema_field to match.`,
		`  2. npx quillmark render ${name} -o ${rendered}`,
		`  3. node ${compare} ${source} ${rendered} --tolerance 1, and look at every page of ${rendered}.`
	].join('\n')
);
