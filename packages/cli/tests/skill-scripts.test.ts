/**
 * The scripts the package ships for an agent building a quill (`skill/scripts/`), spawned as
 * the agent spawns them, and `adopt`'s PDF form converter beside them, over PDFs this
 * package's own `render` wrote and XFA forms written here.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';
import { adopt } from '../src/quill/adopt.js';
import { gate, renderPdf } from './helpers/verbs.js';
import { scratch } from './helpers/collection.js';
import type { PDFField, PDFObject, PDFRawStream } from 'pdf-lib';

const run = promisify(execFile);
const script = (name: string) =>
	fileURLToPath(new URL(`../skill/scripts/${name}.mjs`, import.meta.url));

/** A real Typst backend load and two pages compiled. */
const RENDER_MS = 120_000;

const temp = scratch('quillmark-skill-');
afterEach(() => temp.cleanup());

async function pdfs(): Promise<{ example: string; seed: string }> {
	const root = await temp.collection();
	const out = await temp.dir();
	const one = async (kind: 'example' | 'blank') =>
		(await renderPdf(root, 'showcase', kind, out)).file;
	return { example: await one('example'), seed: await one('blank') };
}

const XFA_TEMPLATE = [
	'<?xml version="1.0" encoding="UTF-8"?>',
	'<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">',
	'<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/">',
	'<subform name="form1" layout="tb">',
	'<pageSet><pageArea name="Page1"><contentArea x="0.25in" y="0.25in" w="8in" h="10.5in"/>',
	'<medium stock="letter" short="8.5in" long="11in"/>',
	'<draw x="0.25in" y="0.3in" w="8in" h="0.4in"><ui><textEdit/></ui><value><text>NOMINATION FOR AWARD</text></value>',
	'<font typeface="Arial" size="14pt" weight="bold"/><para hAlign="center"/></draw>',
	'</pageArea></pageSet>',
	'<subform w="8in" h="10.5in">',
	'<draw x="0.3in" y="0.6in" w="3in" h="0.2in"><ui><textEdit/></ui><value><text>1. AWARD</text></value>',
	'<font typeface="Calibri" size="8pt"/></draw>',
	'<draw x="0.25in" y="0.55in" w="4in" h="0.6in"><value><rectangle><edge thickness="0.5pt"/></rectangle></value></draw>',
	'<field name="award" x="0.3in" y="0.8in" w="3.8in" h="0.3in"><ui><textEdit/></ui>',
	'<font typeface="Calibri" size="10pt"/><value><text maxChars="40"/></value>',
	'<assist><toolTip>Name of the award</toolTip></assist></field>',
	'<field name="quarterly" x="4.5in" y="0.8in" w="0.2in" h="0.2in"><ui><checkButton/></ui>',
	'<items><integer>1</integer><integer>0</integer></items></field>',
	'<field name="category" x="5in" y="0.8in" w="2in" h="0.3in"><ui><choiceList/></ui>',
	'<items><text>Airman</text><text>NCO</text></items></field>',
	'<field name="narrative" x="0.3in" y="1.5in" w="7.8in" h="2in"><ui><textEdit multiLine="1"/></ui>',
	'<font typeface="Times New Roman" size="12pt"/></field>',
	'<exclGroup name="level" x="0.3in" y="3.8in" w="4in" h="0.3in">',
	'<field name="w" x="0in" y="0in" w="1in" h="0.2in"><ui><checkButton shape="round"/></ui><items><text>wing</text></items></field>',
	'<field name="g" x="1.5in" y="0in" w="1in" h="0.2in"><ui><checkButton shape="round"/></ui><items><text>group</text></items></field>',
	'</exclGroup>',
	'<field name="rank" x="0.3in" y="4.3in" w="3in" h="0.5in"><ui><textEdit/></ui>',
	'<caption placement="top" reserve="0.2in"><value><text>2. GRADE</text></value><font typeface="Arial" size="7pt"/></caption>',
	'<border><edge thickness="0.5pt"/></border></field>',
	'</subform>',
	'</subform>',
	'</template>',
	'</xdp:xdp>'
].join('\n');

/**
 * A template whose subforms flow left to right: one line of four fields that wraps, and a row
 * of a field and a yes-or-no pair that repeats three times.
 */
const XFA_FLOWED = [
	'<?xml version="1.0" encoding="UTF-8"?>',
	'<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">',
	'<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/">',
	'<subform name="form1" layout="tb">',
	'<pageSet><pageArea name="Page1"><contentArea x="0.25in" y="0.25in" w="8in" h="10.5in"/>',
	'<medium stock="letter" short="8.5in" long="11in"/></pageArea></pageSet>',
	'<subform name="flow" layout="lr-tb" w="8in">',
	...['a', 'b', 'c'].map(
		(name) => `<field name="${name}" w="2in" h="0.3in"><ui><textEdit/></ui></field>`
	),
	'<field name="d" w="3in" h="0.3in"><ui><textEdit/></ui></field>',
	'</subform>',
	'<subform name="row" layout="lr-tb" w="8in"><occur initial="3" max="-1"/>',
	'<field name="item" w="3in" h="0.3in"><ui><textEdit/></ui></field>',
	'<exclGroup name="answer" w="2in" h="0.3in" layout="lr-tb">',
	'<field name="yes" w="1in" h="0.3in"><ui><checkButton shape="round"/></ui></field>',
	'<field name="no" w="1in" h="0.3in"><ui><checkButton shape="round"/></ui></field>',
	'</exclGroup>',
	'</subform>',
	'</subform>',
	'</template>',
	'</xdp:xdp>'
].join('\n');

/**
 * Two captions sharing a row, each a draw that grows from the same least height and sits in
 * its middle: the second as wide as its text, which pdf.js measures a hair wider and breaks.
 */
const XFA_SNUG = [
	'<?xml version="1.0" encoding="UTF-8"?>',
	'<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">',
	'<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/">',
	'<subform name="form1" layout="tb">',
	'<pageSet><pageArea name="Page1"><contentArea x="0.25in" y="0.25in" w="8in" h="10.5in"/>',
	'<medium stock="letter" short="8.5in" long="11in"/></pageArea></pageSet>',
	'<subform w="8in" h="10.5in">',
	...[
		['0.3in', '2in', 'RANK/NAME OF NOMINEE'],
		['4in', '39.374mm', 'MAJCOM, FLDCOM, FOA OR DRU']
	].map(
		([x, w, text]) =>
			`<draw x="${x}" y="0.5in" w="${w}" minH="0.129in"><ui><textEdit/></ui><value><text>${text}</text></value>` +
			'<font typeface="Arial" size="7pt"/><para vAlign="middle"/></draw>'
	),
	'<field name="majcom" x="4in" y="0.65in" w="2in" h="0.2in"><ui><textEdit/></ui></field>',
	'</subform>',
	'</subform>',
	'</template>',
	'</xdp:xdp>'
].join('\n');

/**
 * A sheet of what an XFA page shows beyond plain captions and boxes: a shaded banner in white,
 * check buttons, values the form ships with, a read-only field, fields of kinds a quill cannot
 * carry, a hanging paragraph with a coloured span and a character no stand-in face holds, a
 * turned stamp, a field set into the text above it, and after the sheet a subform the viewer
 * flows without a wrapper.
 */
const XFA_SHEET = [
	'<?xml version="1.0" encoding="UTF-8"?>',
	'<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/">',
	'<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/">',
	'<subform name="form1" layout="tb">',
	'<pageSet><pageArea name="Page1"><contentArea x="0.25in" y="0.25in" w="8in" h="10.5in"/>',
	'<medium stock="letter" short="8.5in" long="11in"/></pageArea></pageSet>',
	'<subform name="sheet" w="8in" h="5in">',
	'<draw name="banner" x="0in" y="0in" w="8in" h="0.3in"><border><edge presence="hidden"/><fill><color value="0,0,0"/></fill></border><ui><textEdit/></ui><value><text>SECTION I</text></value><font typeface="Arial" size="10pt" weight="bold"><fill><color value="255,255,255"/></fill></font><para hAlign="center" vAlign="middle"/></draw>',
	'<field name="agree" x="0in" y="0.4in" w="2in" h="0.25in"><ui><checkButton/></ui><caption placement="right" reserve="1.7in"><value><text>I agree</text></value></caption><items><integer>1</integer><integer>0</integer></items><value><integer>1</integer></value></field>',
	'<exclGroup name="tier" x="2.5in" y="0.4in" w="3in" h="0.25in">',
	'<field name="gold" x="0in" y="0in" w="1in" h="0.25in"><ui><checkButton shape="round"/></ui><items><text>gold</text></items></field>',
	'<field name="silver" x="1.2in" y="0in" w="1in" h="0.25in"><ui><checkButton shape="round"/></ui><items><text>silver</text></items><value><text>silver</text></value></field>',
	'</exclGroup>',
	'<field name="org" x="0in" y="0.8in" w="3in" h="0.3in"><ui><textEdit/></ui><value><text>Department of the Air Force</text></value></field>',
	'<field name="formNo" access="readOnly" x="3.5in" y="0.8in" w="2in" h="0.3in"><ui><textEdit/></ui><value><text>FORM-1234</text></value></field>',
	'<field name="unit" x="6in" y="0.8in" w="1.5in" h="0.3in"><ui><choiceList/></ui><items><text>EA</text><text>BX</text></items><value><text>BX</text></value></field>',
	'<field x="0in" y="1.2in" w="2in" h="0.3in"><ui><textEdit/></ui></field>',
	'<field name="ssn" x="2.5in" y="1.2in" w="2in" h="0.3in"><ui><textEdit><comb numberOfCells="9"/></textEdit></ui><value><text maxChars="9"/></value></field>',
	'<field name="born" x="5in" y="1.2in" w="1.5in" h="0.3in"><ui><dateTimeEdit/></ui><validate nullTest="error"/></field>',
	'<field name="colours" x="0in" y="1.6in" w="2in" h="0.6in"><ui><choiceList open="multiSelect"/></ui><items><text>Red</text><text>Green</text></items></field>',
	'<field name="signed" x="2.5in" y="1.6in" w="2in" h="0.4in"><ui><signature/></ui></field>',
	'<draw name="note" x="0in" y="2.3in" w="7.5in" h="0.8in"><ui><textEdit/></ui><value><exData contentType="text/html"><body xmlns="http://www.w3.org/1999/xhtml"><p style="margin-left:0.5in;text-indent:-0.25in">Hanging <span style="color:#ff0000;text-decoration:underline">red</span> paragraph that runs long enough to wrap onto a second line inside its seven and a half inch box, and then some more words.</p><p>✓ done</p></body></exData></value><font typeface="Arial" size="9pt"/></draw>',
	'<draw name="stamp" x="7.8in" y="4.5in" w="1.5in" h="0.2in" rotate="90"><ui><textEdit/></ui><value><text>FORM ID 123</text></value><font typeface="Times New Roman" size="7pt"/></draw>',
	'<draw name="label" x="0in" y="3.3in" w="3in" h="0.2in"><ui><textEdit/></ui><value><text>Name of the employee (typed)</text></value><font typeface="Arial" size="9pt"/></draw>',
	'<field name="employee" x="0in" y="3.43in" w="3in" h="0.3in"><ui><textEdit/></ui></field>',
	'</subform>',
	'<subform name="rest" layout="tb" w="8in"><breakBefore targetType="pageArea" target="Page1"/>',
	'<draw name="restTitle" w="3in" h="0.3in"><ui><textEdit/></ui><value><text>CONTINUED</text></value></draw><field name="after" w="3in" h="9in"><ui><textEdit/></ui></field>',
	'</subform>',
	'</subform>',
	'</template>',
	'</xdp:xdp>'
].join('\n');

/** A PDF of `objects`, numbered from 1, the first its catalog, with a classic xref table. */
function pdfOf(objects: string[]): string {
	let pdf = '%PDF-1.7\n';
	const offsets = objects.map((body, index) => {
		const offset = Buffer.byteLength(pdf);
		pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
		return offset;
	});
	const xref = Buffer.byteLength(pdf);
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return pdf;
}

/**
 * A one-page form whose XFA template holds a title, a ruled box, a field of each kind and a
 * captioned field, with no AcroForm fields. With `NeedsRendering` its page is the placeholder a
 * viewer without XFA shows, the shape of a pure XFA form; without it the page is the form as
 * drawn. Its `/DR` names the faces the template sets, as a form's own resources do.
 */
async function xfaForm(needsRendering: boolean, xdp = XFA_TEMPLATE): Promise<string> {
	const stream = (body: string) =>
		`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`;
	const descriptor = (name: string, family: string, flags: number) =>
		`<< /Type /FontDescriptor /FontName /${name} /FontFamily (${family}) /FontWeight 400 /ItalicAngle 0 /Flags ${flags} /FontBBox [-166 -225 1000 931] /Ascent 718 /Descent -207 /CapHeight 718 /StemV 88 >>`;
	const trueType = (name: string, at: number) =>
		`<< /Type /Font /Subtype /TrueType /BaseFont /${name} /FirstChar 32 /LastChar 32 /Widths [250] /FontDescriptor ${at} 0 R /Encoding /WinAnsiEncoding >>`;
	const pdf = pdfOf([
		`<< /Type /Catalog /Pages 2 0 R /AcroForm 5 0 R${needsRendering ? ' /NeedsRendering true' : ''} >>`,
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>',
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FontDescriptor 8 0 R >>',
		'<< /XFA 7 0 R /DR << /Font << /Helv 4 0 R /TNR 9 0 R >> >> >>',
		stream('BT /F1 12 Tf 72 720 Td (Please wait...) Tj ET'),
		stream(xdp),
		descriptor('Helvetica', 'Helvetica', 32),
		trueType('TimesNewRomanPSMT', 10),
		descriptor('TimesNewRomanPSMT', 'Times New Roman', 34)
	]);
	const file = join(await temp.dir(), needsRendering ? 'pure-xfa.pdf' : 'static-xfa.pdf');
	await writeFile(file, pdf);
	return file;
}

/**
 * A one-page fillable form with a field of each kind, written by pdf-lib. `numbered` adds a
 * second box to the name field and a field named as Acrobat names a copy of it.
 */
async function fillableForm(numbered = false): Promise<string> {
	const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
	const document = await PDFDocument.create();
	document.setTitle('Leave Request');
	const font = await document.embedFont(StandardFonts.Helvetica);
	const page = document.addPage([612, 792]);
	page.drawText('Leave Request', { x: 72, y: 740, size: 18, font });
	const form = document.getForm();
	const name = form.createTextField('employee.name');
	name.setMaxLength(30);
	name.addToPage(page, { x: 120, y: 690, width: 200, height: 20, borderColor: rgb(0, 0, 0) });
	if (numbered) {
		name.addToPage(page, { x: 340, y: 690, width: 200, height: 20 });
		form.createTextField('name_2').addToPage(page, { x: 340, y: 600, width: 200, height: 20 });
	}
	const reason = form.createTextField('reason');
	reason.enableMultiline();
	reason.addToPage(page, { x: 72, y: 560, width: 400, height: 100 });
	form.createCheckBox('paid').addToPage(page, { x: 72, y: 520, width: 12, height: 12 });
	const kind = form.createDropdown('kind');
	kind.addOptions(['Annual', 'Sick']);
	kind.addToPage(page, { x: 72, y: 480, width: 120, height: 20 });
	const half = form.createRadioGroup('half');
	half.addOptionToPage('am', page, { x: 72, y: 440, width: 12, height: 12 });
	half.addOptionToPage('pm', page, { x: 100, y: 440, width: 12, height: 12 });
	const file = join(await temp.dir(), 'leave.pdf');
	await writeFile(file, await document.save());
	return file;
}

/** A one-pixel PNG, for a button's icon. */
const PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);

/**
 * A fillable form whose fields ship values: a default in each kind, a value typed over a
 * blank, a read-only centred box, a field with no annotation flags, a screen-only one and a
 * push button with an icon; `last` sits a fraction of a point above `first`, to its right.
 */
async function shippedForm(): Promise<string> {
	const { PDFDocument, PDFName, PDFNumber, PDFString, TextAlignment } = await import('pdf-lib');
	const document = await PDFDocument.create();
	const page = document.addPage([612, 792]);
	const form = document.getForm();
	const set = (field: PDFField, key: string, value: PDFObject) =>
		field.acroField.dict.set(PDFName.of(key), value);
	const flags = (field: PDFField, value: number) =>
		field.acroField.getWidgets()[0].dict.set(PDFName.of('F'), PDFNumber.of(value));
	const agency = form.createTextField('agency');
	agency.setText('Fish and Wildlife Service');
	set(agency, 'DV', PDFString.of('Fish and Wildlife Service'));
	agency.addToPage(page, { x: 72, y: 720, width: 300, height: 20 });
	const note = form.createTextField('note');
	note.setText('typed later');
	note.addToPage(page, { x: 72, y: 690, width: 300, height: 20 });
	const agree = form.createCheckBox('agree');
	agree.addToPage(page, { x: 72, y: 660, width: 12, height: 12 });
	agree.check();
	set(agree, 'DV', PDFName.of('Yes'));
	const size = form.createRadioGroup('size');
	size.addOptionToPage('small', page, { x: 72, y: 630, width: 12, height: 12 });
	size.addOptionToPage('large', page, { x: 100, y: 630, width: 12, height: 12 });
	set(size, 'DV', PDFName.of('large'));
	const city = form.createDropdown('city');
	city.addOptions(['Oslo', '\u6771\u4eac']);
	set(city, 'DV', PDFString.of('Oslo'));
	city.addToPage(page, { x: 72, y: 590, width: 120, height: 20 });
	form.createTextField('last').addToPage(page, { x: 300, y: 550.5, width: 150, height: 20 });
	form.createTextField('first').addToPage(page, { x: 72, y: 550, width: 150, height: 20 });
	const locked = form.createTextField('locked');
	locked.enableReadOnly();
	locked.setAlignment(TextAlignment.Center);
	locked.addToPage(page, { x: 72, y: 510, width: 150, height: 20 });
	const plain = form.createTextField('plain');
	plain.addToPage(page, { x: 72, y: 480, width: 150, height: 20 });
	flags(plain, 0);
	const screen = form.createTextField('screen');
	screen.addToPage(page, { x: 72, y: 450, width: 150, height: 20 });
	flags(screen, 32);
	const help = form.createButton('help');
	help.addToPage('', page, { x: 400, y: 450, width: 20, height: 20 });
	help.setImage(await document.embedPng(PIXEL));
	flags(help, 0);
	const file = join(await temp.dir(), 'shipped.pdf');
	await writeFile(file, await document.save());
	return file;
}

/**
 * A form written by hand: three text fields with no name, one named `body`, a comb field with a
 * border, a signature with no area, a radio button alone in its group, a multi-select list box,
 * and a link, the page holding its annotations in an indirect array.
 */
async function handForm(): Promise<string> {
	const widget = (rect: string, rest: string) =>
		`<< /Type /Annot /Subtype /Widget /F 4 /P 3 0 R /Rect [${rect}] ${rest} >>`;
	const pdf = pdfOf([
		'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R 11 0 R 12 0 R] /DA (/Helv 0 Tf 0 g) /DR << /Font << /Helv 4 0 R >> >> >> >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots 13 0 R /Contents 14 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
		widget('72 700 200 720', '/FT /Tx'),
		widget('72 670 200 690', '/FT /Tx'),
		widget('72 640 200 660', '/FT /Tx'),
		widget('300 700 400 720', '/FT /Tx /T (body)'),
		widget(
			'300 640 380 660',
			'/FT /Tx /T (code) /Ff 16777216 /MaxLen 4 /MK << /BC [0 0 0] >> /BS << /W 1 >>'
		),
		widget('0 0 0 0', '/FT /Sig /T (Sig1)'),
		widget(
			'300 600 312 612',
			'/FT /Btn /T (alone) /Ff 32768 /AS /Off /AP << /N << /on 16 0 R /Off 16 0 R >> >>'
		),
		widget('300 520 400 580', '/FT /Ch /T (picks) /Ff 2097152 /Opt [(a) (b)]'),
		'[5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R 11 0 R 12 0 R 15 0 R]',
		'<< /Length 44 >>\nstream\nBT /F1 12 Tf 72 740 Td (Hand form) Tj ET\nendstream',
		'<< /Type /Annot /Subtype /Link /Rect [72 600 200 620] /Border [0 0 0] >>',
		'<< /Type /XObject /Subtype /Form /BBox [0 0 12 12] /Length 0 >>\nstream\n\nendstream'
	]);
	const file = join(await temp.dir(), 'hand.pdf');
	await writeFile(file, pdf);
	return file;
}

/** The quill `adopt` makes of `form`, under a fresh `quills/` folder, and its notes, a line each. */
async function converted(form: string, name: string) {
	const root = await temp.dir();
	const adopted = await adopt({
		source: form,
		out: join('quills', name, '0.1.0'),
		name,
		cwd: root
	});
	const stdout = adopted.form!.notes.join('\n');
	const target = join(root, 'quills', name);
	const [version] = await readdir(target);
	const directory = join(target, version);
	const quill = parse(await readFile(join(directory, 'Quill.yaml'), 'utf8')) as {
		quill: { name: string; version: string; backend: string };
		schema: { main: { fields: Record<string, Record<string, unknown>> } };
	};
	const placed = parse(await readFile(join(directory, 'Form.yaml'), 'utf8')) as {
		fields: {
			name: string;
			schema_field: string;
			rect: { x: number; y: number };
			option?: string;
			tooltip?: string;
		}[];
		widgets?: { name: string }[];
	};
	return { root, directory, version, quill, placed, stdout, form: adopted.form! };
}

/** `values` rendered through the quill at `root`, compared with `source`. */
async function renderedAgainst(
	root: string,
	name: string,
	source: string,
	values: Record<string, unknown>
) {
	const out = await temp.dir();
	const document = join(out, 'document.md');
	await writeFile(document, `~~~\n$quill: ${name}\n${stringify(values)}~~~\n`);
	const { file } = await renderPdf(root, name, { path: document }, out);
	const { stdout } = await run(process.execPath, [script('compare'), source, file, '--json']);
	return JSON.parse(stdout) as Comparison;
}

/** Why `adopt` refuses `form`. */
const adoptRefusal = async (form: string) =>
	adopt({ source: form, cwd: await temp.dir() }).then(
		() => undefined,
		(error: Error) => error
	);

const refusal = (name: string, args: string[]) =>
	run(process.execPath, [script(name), ...args]).then(
		() => undefined,
		(error: { code: number; stderr: string }) => error
	);

interface Comparison {
	within: boolean;
	rows: { text: string }[];
	onlySource: unknown[];
}

describe('compare', () => {
	it(
		'passes a render against itself, pairing every line',
		async () => {
			const { example } = await pdfs();
			const { stdout } = await run(process.execPath, [
				script('compare'),
				example,
				example,
				'--json'
			]);
			const result = JSON.parse(stdout) as Comparison;
			expect(result.within).toBe(true);
			expect(result.rows.length).toBeGreaterThan(0);
			expect(result.onlySource).toEqual([]);
		},
		RENDER_MS
	);

	it(
		'fails the blank page against the filled one, naming the lines it lacks',
		async () => {
			const { example, seed } = await pdfs();
			const failed = await run(process.execPath, [script('compare'), example, seed, '--json']).then(
				() => undefined,
				(error: { code: number; stdout: string }) => error
			);
			expect(failed?.code).toBe(1);
			const result = JSON.parse(failed!.stdout) as Comparison;
			expect(result.within).toBe(false);
			expect(result.onlySource.length).toBeGreaterThan(0);
		},
		RENDER_MS
	);
});

describe('intake', () => {
	it(
		'reads every page with the lines it sets',
		async () => {
			const { example } = await pdfs();
			const { stdout } = await run(process.execPath, [script('intake'), example, '--json']);
			const { pages } = JSON.parse(stdout) as { pages: { lines: unknown[] }[] };
			expect(pages.length).toBeGreaterThan(0);
			expect(pages.flatMap((page) => page.lines).length).toBeGreaterThan(0);
		},
		RENDER_MS
	);
});

describe('a pure XFA form', () => {
	it('is refused by intake, naming the file and the command that converts it', async () => {
		const form = await xfaForm(true);
		const failed = await refusal('intake', [form, '--json']);
		expect(failed?.code).toBe(2);
		expect(failed?.stderr).toContain(form);
		expect(failed?.stderr).toContain('quillmark adopt');
	});

	it('is told apart from a form whose drawn page is the form', async () => {
		const form = await xfaForm(false);
		const { stdout } = await run(process.execPath, [script('intake'), form, '--json']);
		const { pages } = JSON.parse(stdout) as { pages: { lines: { text: string }[] }[] };
		expect(pages).toHaveLength(1);
		expect(pages[0].lines.map((line) => line.text)).toEqual(['Please wait...']);
	});

	it('is measured as drawn when its XFA holds no template pdf.js can read', async () => {
		const form = await xfaForm(
			true,
			'<?xml version="1.0"?><xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"></xdp:xdp>'
		);
		const { stdout } = await run(process.execPath, [script('intake'), form, '--json']);
		const { pages } = JSON.parse(stdout) as { pages: { lines: unknown[] }[] };
		expect(pages[0].lines.length).toBeGreaterThan(0);
	});

	it('is read by compare from its layout, not its placeholder', async () => {
		const form = await xfaForm(true);
		const { stdout } = await run(process.execPath, [script('compare'), form, form, '--json']);
		const result = JSON.parse(stdout) as Comparison;
		expect(result.within).toBe(true);
		expect(result.rows.map((row) => row.text)).toContain('NOMINATION FOR AWARD');
	});
});

describe('adopt <form.pdf>', () => {
	it(
		'makes a pure XFA form an acroform quill whose fill lands on the drawn form',
		async () => {
			const form = await xfaForm(true);
			const { root, version, quill, placed, form: read } = await converted(form, 'award');
			expect(quill.quill).toMatchObject({ name: 'award', version, backend: 'acroform' });
			expect(read).toMatchObject({ kind: 'xfa', pages: 1, boxes: placed.fields.length });
			const { fields } = quill.schema.main;
			expect(fields.award).toMatchObject({
				type: 'text',
				max: 40,
				description: 'Name of the award'
			});
			expect(fields.narrative).toMatchObject({ type: 'text', shape: 'lines' });
			expect(fields.quarterly).toMatchObject({ type: 'boolean' });
			expect(fields.category).toMatchObject({ type: 'enum', values: ['Airman', 'NCO'] });
			expect(fields.level).toMatchObject({ type: 'enum', values: ['wing', 'group'] });
			expect(fields.rank).toMatchObject({ type: 'text', title: 'GRADE' });
			expect(fields.rank.description).toBeUndefined();
			expect(placed.fields.find((each) => each.schema_field === 'rank')?.tooltip).toBe('GRADE');
			expect(
				placed.fields.filter((each) => each.schema_field === 'level').map((each) => each.option)
			).toEqual(['wing', 'group']);
			expect((await gate(root, { strict: true })).fail).toBe(0);
			const result = await renderedAgainst(root, 'award', form, {
				award: 'Airman of the Quarter',
				narrative: 'Led the squadron.',
				quarterly: true,
				category: 'NCO',
				level: 'group',
				rank: 'SSgt'
			});
			expect(result.within).toBe(true);
			expect(result.onlySource).toEqual([]);
		},
		RENDER_MS
	);

	it(
		'keeps the pages of a fillable form, its fields taken off, and fills the same boxes',
		async () => {
			const form = await fillableForm();
			const { root, directory, quill, placed, form: read } = await converted(form, 'leave_request');
			expect(read).toMatchObject({ kind: 'acroform', boxes: placed.fields.length });
			const { fields } = quill.schema.main;
			expect(fields.name).toMatchObject({ type: 'text', max: 30 });
			expect(fields.reason).toMatchObject({ type: 'text', shape: 'lines' });
			expect(fields.paid).toMatchObject({ type: 'boolean' });
			expect(fields.kind).toMatchObject({ type: 'enum', values: ['Annual', 'Sick'] });
			expect(fields.half).toMatchObject({ type: 'enum', values: ['am', 'pm'] });
			expect(placed.fields).toHaveLength(6);
			const { PDFDocument } = await import('pdf-lib');
			const background = await PDFDocument.load(await readFile(join(directory, 'form.pdf')));
			expect(background.getForm().getFields()).toEqual([]);
			expect((await gate(root, { strict: true })).fail).toBe(0);
			const result = await renderedAgainst(root, 'leave_request', form, {
				name: 'Ada Lovelace',
				reason: 'Family visit',
				paid: true,
				kind: 'Sick',
				half: 'pm'
			});
			expect(result.within).toBe(true);
			expect(result.onlySource).toEqual([]);
		},
		RENDER_MS
	);

	it('places the fields of a flowed XFA form apart, each repeat its own field', async () => {
		const form = await xfaForm(true, XFA_FLOWED);
		const { quill, placed } = await converted(form, 'flowed');
		const spots = new Set(placed.fields.map(({ rect }) => `${rect.x},${rect.y}`));
		expect(spots.size).toBe(placed.fields.length);
		const at = (name: string) => placed.fields.find((each) => each.schema_field === name)!.rect;
		expect(at('b').x).toBeGreaterThan(at('a').x);
		expect(at('d').y).toBeGreaterThan(at('a').y);
		const { fields } = quill.schema.main;
		expect(Object.keys(fields).filter((key) => key.startsWith('item'))).toHaveLength(3);
		expect(Object.keys(fields).filter((key) => key.startsWith('answer'))).toHaveLength(3);
	});

	it('draws a caption that just fits its box on one line, level with its row', async () => {
		const form = await xfaForm(true, XFA_SNUG);
		const { directory } = await converted(form, 'snug');
		const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
		const data = new Uint8Array(await readFile(join(directory, 'form.pdf')));
		const document = await getDocument({ data, verbosity: 0 }).promise;
		const { items } = await (await document.getPage(1)).getTextContent();
		const baselines = new Map<string, number[]>();
		for (const item of items)
			if ('str' in item && item.str.trim() !== '')
				baselines.set(item.str, [...(baselines.get(item.str) ?? []), item.transform[5]]);
		await document.loadingTask.destroy();
		expect([...baselines.keys()]).toEqual(['RANK/NAME OF NOMINEE', 'MAJCOM, FLDCOM, FOA OR DRU']);
		expect(new Set([...baselines.values()].flat()).size).toBe(1);
	});

	it('names every box apart, beside fields named as Acrobat numbers copies', async () => {
		const form = await fillableForm(true);
		const { placed } = await converted(form, 'leave_request');
		const names = placed.fields.map((each) => each.name);
		expect(new Set(names).size).toBe(names.length);
	});

	it('refuses a PDF with no form fields, naming the method for a document', async () => {
		const document = await xfaForm(false);
		const failed = await adoptRefusal(document);
		expect(failed?.message).toContain('make-quill');
	});

	it(
		'carries the values a form ships as defaults, and lists what it cannot carry',
		async () => {
			const form = await shippedForm();
			const { root, quill, placed, stdout } = await converted(form, 'shipped');
			const { fields } = quill.schema.main;
			expect(fields.agency.default).toBe('Fish and Wildlife Service');
			expect(fields.agree.default).toBe(true);
			expect(fields.size.default).toBe('large');
			expect(fields.city.default).toBe('Oslo');
			expect(fields.note.default).toBeUndefined();
			expect(stdout).toMatch(/Filled in.*\bnote\b/);
			expect(stdout).toMatch(/city: .*Windows-1252/);
			expect(stdout).toMatch(/Read-only.*\blocked\b/);
			expect(stdout).toMatch(/Centred.*\blocked\b/);
			expect(Object.keys(fields)).toContain('plain');
			expect(Object.keys(fields)).not.toContain('screen');
			expect(stdout).toContain('field screen does not print');
			expect(stdout).toContain('field help is a button');
			const order = placed.fields.map((each) => each.schema_field);
			expect(order.indexOf('first')).toBeLessThan(order.indexOf('last'));
			expect((await gate(root, { strict: true })).fail).toBe(0);
			const out = await temp.dir();
			const { file } = await renderPdf(root, 'shipped', 'blank', out);
			const { PDFDocument } = await import('pdf-lib');
			const filled = (await PDFDocument.load(await readFile(file))).getForm();
			expect(filled.getTextField('agency').getText()).toBe(fields.agency.default);
			expect(filled.getCheckBox('agree').isChecked()).toBe(true);
			const { stdout: compared } = await run(process.execPath, [
				script('compare'),
				form,
				file,
				'--json'
			]);
			expect((JSON.parse(compared) as Comparison).within).toBe(true);
		},
		RENDER_MS
	);

	it('makes each unnamed field its own and keeps every key and box loadable', async () => {
		const form = await handForm();
		const { root, directory, quill, placed, stdout } = await converted(form, 'hand');
		const { fields } = quill.schema.main;
		const keys = Object.keys(fields);
		expect(keys).not.toContain('body');
		expect(keys.filter((key) => key.startsWith('field_'))).toHaveLength(3);
		expect(fields.alone).toMatchObject({ type: 'boolean' });
		expect(placed.fields.find((each) => each.schema_field === 'alone')?.option).toBeUndefined();
		expect(placed.widgets ?? []).toEqual([]);
		expect(stdout).toContain('field Sig1 has no width or height');
		expect(stdout).toMatch(/List box.*\bpicks\b/);
		expect(stdout).toMatch(/Multi-select.*\bpicks\b/);
		expect(stdout).toMatch(/Comb.*\bcode\b/);
		expect((await gate(root, { strict: true })).fail).toBe(0);
		const { PDFDocument, PDFArray, PDFName, decodePDFRawStream, PDFRawStream } =
			await import('pdf-lib');
		const background = await PDFDocument.load(await readFile(join(directory, 'form.pdf')));
		const [page] = background.getPages();
		expect(page.node.get(PDFName.of('Annots'))).toBeInstanceOf(PDFArray);
		const contents = page.node.Contents()!;
		const drawn = (contents instanceof PDFArray ? contents.asArray() : [contents])
			.map((each) => background.context.lookup(each))
			.filter((each): each is PDFRawStream => each instanceof PDFRawStream)
			.map((each) => new TextDecoder().decode(decodePDFRawStream(each).decode()))
			.join('\n');
		expect(drawn.match(/ l\b/g)).toHaveLength(4 + 3);
	});

	it('tells a field its tooltip names apart by the words that differ', async () => {
		const { PDFDocument, PDFName, PDFString } = await import('pdf-lib');
		const document = await PDFDocument.create();
		const page = document.addPage([612, 792]);
		const form = document.getForm();
		const tips = [
			'1. BRANCH AT TIME OF INEQUITY OR IMPROPRIETY - Select for "ARMY."',
			'1. BRANCH AT TIME OF INEQUITY OR IMPROPRIETY - Select for "NAVY."',
			'3a. Home address:',
			'5b. DoD ID NUMBER'
		];
		tips.forEach((tip, at) => {
			const field = form.createTextField(`Text${at + 1}`);
			field.addToPage(page, { x: 72, y: 700 - 40 * at, width: 200, height: 20 });
			field.acroField.getWidgets()[0].dict.set(PDFName.of('TU'), PDFString.of(tip));
		});
		const file = join(await temp.dir(), 'tips.pdf');
		await writeFile(file, await document.save());
		const { quill } = await converted(file, 'tips');
		expect(Object.keys(quill.schema.main.fields)).toEqual([
			'branch_at_time_army',
			'branch_at_time_navy',
			'home_address',
			'dod_id_number'
		]);
	});

	it('names every field when none of its widgets prints', async () => {
		const { PDFDocument, PDFName, PDFNumber } = await import('pdf-lib');
		const document = await PDFDocument.create();
		const page = document.addPage([612, 792]);
		const field = document.getForm().createTextField('notes');
		field.addToPage(page, { x: 72, y: 700, width: 200, height: 20 });
		field.acroField.getWidgets()[0].dict.set(PDFName.of('F'), PDFNumber.of(32));
		const file = join(await temp.dir(), 'screen.pdf');
		await writeFile(file, await document.save());
		const failed = await adoptRefusal(file);
		expect(failed?.message).toContain('field notes does not print');
	});

	it('reads the PDF packages from the bundle quillmark carries, not from node_modules', async () => {
		const { requireModule, resolveFile } = (await import(script('pdf-modules'))) as {
			requireModule: (specifier: string) => Promise<unknown>;
			resolveFile: (specifier: string) => URL;
		};
		const carried = new URL('../dist/pdf/', import.meta.url);
		const { modules } = (await import(new URL('libs.js', carried).href)) as {
			modules: Record<string, unknown>;
		};
		for (const specifier of Object.keys(modules))
			expect(await requireModule(specifier)).toBe(modules[specifier]);
		expect(resolveFile('@fontsource/carlito/files/carlito-latin-700-italic.woff').href).toBe(
			new URL('carlito/carlito-latin-700-italic.woff', carried).href
		);
	});
});

interface Run {
	text: string;
	x: number;
	width: number;
	colour: number[];
	underline: boolean;
}
interface Line {
	baseline: number;
	rotate?: number;
	runs: Run[];
}
interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}
interface ReadField {
	kind: string;
	path: string[];
	rect: Box;
	value?: unknown;
	unnamed?: boolean;
}
interface ReadPage {
	fields: ReadField[];
	texts: Line[];
	strokes: { x1: number; y1: number; x2: number; y2: number; colour: number[] }[];
	fills: (Box & { colour: number[] })[];
	ellipses: Box[];
}

/** `form` as `adopt` reads it: each page's fields, text, rules and fills. */
async function readXfa(form: string) {
	const { readForm } = await import(script('form-read'));
	return (await readForm(form)) as { pages: ReadPage[]; dropped: string[] };
}

const textOf = (line: Line) => line.runs.map((run) => run.text).join('');
const lineWith = (page: ReadPage, text: string) =>
	page.texts.find((line) => textOf(line).includes(text))!;
const fieldAt = (page: ReadPage, name: string) =>
	page.fields.find((field) => field.path.at(-1) === name)!;
const inside = (box: Box, x: number, y: number) =>
	x >= box.x - 0.5 && x <= box.x + box.w + 0.5 && y >= box.y - 0.5 && y <= box.y + box.h + 0.5;

describe('an XFA background', () => {
	it('draws a box round each check box and a ring round each radio button', async () => {
		const [page] = (await readXfa(await xfaForm(true, XFA_SHEET))).pages;
		const box = fieldAt(page, 'agree').rect;
		const edges = page.strokes.filter(
			(stroke) => inside(box, stroke.x1, stroke.y1) && inside(box, stroke.x2, stroke.y2)
		);
		expect(edges.length).toBeGreaterThanOrEqual(4);
		for (const name of ['gold', 'silver']) {
			const { x, y, w, h } = fieldAt(page, name).rect;
			expect(
				page.ellipses.some(
					(ring) =>
						Math.abs(ring.x + ring.w / 2 - (x + w / 2)) < 0.01 &&
						Math.abs(ring.y + ring.h / 2 - (y + h / 2)) < 0.01
				)
			).toBe(true);
		}
	});

	it('fills a shaded draw under its text, set in the colour the draw gives it', async () => {
		const [page] = (await readXfa(await xfaForm(true, XFA_SHEET))).pages;
		const banner = lineWith(page, 'SECTION I');
		const [run] = banner.runs;
		const fill = page.fills.find((each) => inside(each, run.x, banner.baseline))!;
		expect(fill).toBeDefined();
		expect(run.colour).not.toEqual(fill.colour);
		expect(run.colour).not.toEqual(lineWith(page, 'Hanging').runs[0].colour);
	});

	it('flows a subform the viewer leaves unwrapped after the one before it', async () => {
		const { pages } = await readXfa(await xfaForm(true, XFA_SHEET));
		const [page] = pages;
		const after = lineWith(page, 'CONTINUED').baseline;
		const sheet = page.fields.filter((field) => field.path.includes('sheet'));
		for (const field of sheet) expect(after).toBeGreaterThan(field.rect.y + field.rect.h);
	});

	it('indents a hanging paragraph, underlines its span and leaves out a glyph no face has', async () => {
		const { pages, dropped } = await readXfa(await xfaForm(true, XFA_SHEET));
		const [page] = pages;
		const first = lineWith(page, 'Hanging');
		const second = page.texts[page.texts.indexOf(first) + 1];
		expect(second.runs[0].x).toBeGreaterThan(first.runs[0].x);
		const red = first.runs.find((run) => run.text.includes('red'))!;
		expect(red.colour).not.toEqual(first.runs[0].colour);
		expect(
			page.strokes.some(
				(stroke) =>
					stroke.y1 === stroke.y2 &&
					stroke.y1 > first.baseline &&
					stroke.x1 === red.x &&
					stroke.colour.join() === red.colour.join()
			)
		).toBe(true);
		expect(page.texts.some((line) => textOf(line).includes('✓'))).toBe(false);
		expect(dropped.some((line) => line.includes('✓') && line.includes('note'))).toBe(true);
	});

	it('carries the values a form ships with, and draws a read-only one as fixed text', async () => {
		const { pages, dropped } = await readXfa(await xfaForm(true, XFA_SHEET));
		const [page] = pages;
		expect(fieldAt(page, 'agree').value).toBe(true);
		expect(fieldAt(page, 'silver').value).toBe(true);
		expect(fieldAt(page, 'gold').value).toBeNull();
		expect(fieldAt(page, 'org').value).toBe('Department of the Air Force');
		expect(fieldAt(page, 'unit').value).toBe('BX');
		expect(page.fields.some((field) => field.path.at(-1) === 'formNo')).toBe(false);
		expect(lineWith(page, 'FORM-1234')).toBeDefined();
		expect(dropped.some((line) => line.includes('read-only') && line.includes('formNo'))).toBe(
			true
		);
		expect(page.fields.filter((field) => field.unnamed)).toHaveLength(1);
	});

	it('lists the field traits a quill cannot carry, and keeps a signature as its box', async () => {
		const { stdout, directory } = await converted(await xfaForm(true, XFA_SHEET), 'sheet');
		for (const [trait, name] of [
			['comb', 'ssn'],
			['required', 'born'],
			['date', 'born'],
			['multi-select', 'colours']
		])
			expect(stdout.split('\n').some((line) => line.includes(trait) && line.includes(name))).toBe(
				true
			);
		const spec = parse(await readFile(join(directory, 'Form.yaml'), 'utf8')) as {
			widgets?: { type: string }[];
		};
		expect(spec.widgets?.map((widget) => widget.type)).toContain('signature');
	});

	it('names a field whose box runs into the ink of the text above it', async () => {
		const { dropped } = await readXfa(await xfaForm(true, XFA_SHEET));
		expect(dropped.some((line) => line.includes('overlap') && line.includes('employee'))).toBe(
			true
		);
		expect(dropped.some((line) => line.includes('overlap') && line.includes('org'))).toBe(false);
	});

	it('turns a turned draw and embeds every face as renderers read it', async () => {
		const form = await xfaForm(true, XFA_SHEET);
		const [page] = (await readXfa(form)).pages;
		expect(lineWith(page, 'FORM ID 123').rotate).toBeTruthy();
		const { xfaLinesOf } = await import(script('xfa-layout'));
		expect(
			(xfaLinesOf(page) as { text: string }[]).some((line) => line.text.includes('FORM ID'))
		).toBe(false);
		const { directory } = await converted(form, 'sheet');
		const bytes = await readFile(join(directory, 'form.pdf'));
		const { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } = await import('pdf-lib');
		const pdf = await PDFDocument.load(bytes);
		const programs = pdf.context
			.enumerateIndirectObjects()
			.map(([, object]) => object)
			.filter(
				(object): object is import('pdf-lib').PDFRawStream =>
					object instanceof PDFRawStream &&
					object.dict.get(PDFName.of('Subtype')) === PDFName.of('CIDFontType0C')
			);
		expect(programs.length).toBeGreaterThan(0);
		for (const program of programs) {
			const offsetSize = decodePDFRawStream(program).decode()[3];
			expect(offsetSize).toBeGreaterThanOrEqual(1);
			expect(offsetSize).toBeLessThanOrEqual(4);
		}
		const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
		const document = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
		const { items } = await (await document.getPage(1)).getTextContent();
		await document.loadingTask.destroy();
		const stamp = items.find((item) => 'str' in item && item.str.includes('FORM ID'));
		expect(stamp && 'transform' in stamp && stamp.transform[1]).not.toBe(0);
	});
});
