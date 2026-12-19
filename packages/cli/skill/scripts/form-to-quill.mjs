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

/** A word list as a schema key: lower snake_case, starting with a letter. */
const slug = (text) =>
	String(text ?? '')
		.normalize('NFKD')
		.replace(/\[\d+\]/g, '')
		.replace(/([a-z\d])([A-Z])/g, '$1 $2')
		.replace(/[^A-Za-z\d]+/g, ' ')
		.trim()
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 6)
		.join('_');

/** A name a form tool gave a field by default, which says nothing about what it holds. */
const GENERIC =
	/^(text|text_?field|field|fill(_?in)?|check_?box|button|radio_?button|radio|drop_?down|list_?box|combo_?box|date_?field|date_?time_?field|numeric_?field|decimal_?field|untitled|signature_?field|group|subform)(_?\d+)*$/;

const taken = new Set();
function keyFor(path, tooltip, index) {
	const segments = path.map((segment) => slug(segment)).filter(Boolean);
	let key = segments.at(-1) ?? '';
	if (!key || GENERIC.test(key) || /^\d/.test(key)) key = slug(tooltip);
	if (!key || GENERIC.test(key)) key = `field_${index}`;
	if (/^\d/.test(key)) key = `field_${key}`;
	key = key.slice(0, 48).replace(/_+$/, '');
	let unique = key;
	for (let n = 2; taken.has(unique); n++) unique = `${key}_${n}`;
	taken.add(unique);
	return unique;
}

/** What a field holds, in the form's own words: its tooltip, else the caption printed by it. */
const describe = (...texts) => {
	const text = texts.find((each) => each && String(each).trim());
	return text
		? String(text)
				.replace(/\s+/g, ' ')
				.replace(/^\(?(\d{1,3}|[A-Za-z]|[ivxIVX]{2,4})[.)]\s+/, '')
				.replace(/[:\s]+$/, '')
				.trim() || undefined
		: undefined;
};

const rectOf = ({ x, y, w, h }) => ({ x: round(x), y: round(y), w: round(w), h: round(h) });

/** Each form field once, in page then reading order, with every box it fills. */
const widgets = form.pages
	.flatMap((page) => page.fields)
	.sort((a, b) => a.page - b.page || a.rect.y - b.rect.y || a.rect.x - b.rect.x);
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

const fields = {};
const placed = [];
const unbound = [];
const report = [];
let index = 0;
for (const members of groups.values()) {
	index++;
	const [first] = members;
	const kind =
		first.kind === 'checkbox' && new Set(members.map((member) => member.option)).size > 1
			? 'radio'
			: first.kind;
	const tooltip = members.map((member) => member.tooltip).find(Boolean);
	const caption = kind === 'radio' ? null : members.map((member) => member.caption).find(Boolean);
	if (first.kind === 'signature') {
		for (const member of members)
			unbound.push({
				name: boxName(keyFor(member.path, member.tooltip ?? 'signature', index)),
				type: 'signature',
				page: member.page,
				rect: rectOf(member.rect),
				...(describe(member.tooltip) ? { tooltip: describe(member.tooltip) } : {})
			});
		continue;
	}
	const path = first.kind === 'radio' ? first.group : first.path;
	const options = kind === 'radio' ? optionsOf(members) : null;
	const key = keyFor(path, describe(tooltip, caption), index);
	const spec = {};
	if (kind === 'text' || kind === 'multiline') {
		spec.type = 'text';
		if (members.some((member) => member.kind === 'multiline')) spec.shape = 'lines';
		const max = members.map((member) => member.maxLen).find((value) => value > 0);
		if (max) spec.max = max;
	} else if (kind === 'checkbox') spec.type = 'boolean';
	else if (kind === 'choice' || kind === 'radio') {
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
	}
	const description = describe(tooltip, caption);
	if (description) spec.description = description;
	fields[key] = spec;
	members.forEach((member, at) => {
		const entry = {
			name: boxName(members.length > 1 ? `${key}_${at + 1}` : key),
			schema_field: key,
			page: member.page,
			rect: rectOf(member.rect)
		};
		if (kind === 'radio') entry.option = options[at];
		placed.push(entry);
	});
}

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
		}
		const kept = await PDFDocument.create({ updateMetadata: false });
		const copied = await kept.copyPages(document, document.getPageIndices());
		copied.forEach((page, at) => {
			kept.addPage(page);
			const read = form.pages[at];
			if (!read) return;
			for (const { box, border, width, underline, dash, fill } of read.decorations) {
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
							[left, top, left, bottom]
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
