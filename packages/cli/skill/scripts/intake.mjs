#!/usr/bin/env node
/**
 * What a source PDF asks of a plate: its page size, the fonts it sets and how much text each
 * carries, the margins its text keeps, and every line and image with its position. A pure XFA
 * form is refused, and a PDF with fillable fields is measured with a note, each naming the
 * command that converts a form: a form is never a plate.
 *
 * Usage: node intake.mjs <source.pdf> [--json]
 */

import { readPdf } from './pdf-lines.mjs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const [path] = args.filter((arg) => !arg.startsWith('--'));
if (!path) {
	console.error('Usage: node intake.mjs <source.pdf> [--json]');
	process.exit(2);
}

let pdf;
try {
	pdf = await readPdf(path, { layout: false });
} catch (error) {
	console.error(error.message);
	process.exit(2);
}

const convert = `node form-to-quill.mjs ${path} quills/<name>`;
if (pdf.form === 'xfa') {
	console.error(
		`${path} is a pure XFA form: its quill fills the form's own fields, not a plate measured from it. Run \`${convert}\` beside this script.`
	);
	process.exit(2);
}
if (pdf.fields)
	console.error(
		`${path} has ${pdf.fields} fillable field${pdf.fields === 1 ? '' : 's'}. If it is a form someone fills in, its quill fills those fields: run \`${convert}\` beside this script instead.`
	);

if (json) {
	console.log(JSON.stringify(pdf, null, '\t'));
	process.exit(0);
}

const inches = (points) => `${(points / 72).toFixed(2)}in`;

const fonts = new Map();
for (const page of pdf.pages)
	for (const line of page.lines) {
		const key = `${line.font} ${line.size}pt`;
		fonts.set(key, (fonts.get(key) ?? 0) + line.text.length);
	}
console.log('Fonts, by characters set:');
for (const [key, count] of [...fonts].sort((a, b) => b[1] - a[1]))
	console.log(`  ${key}  ${count}`);

for (const page of pdf.pages) {
	console.log(`\nPage ${page.number}: ${page.width} x ${page.height} pt`);
	if (page.lines.length > 0) {
		const left = Math.min(...page.lines.map((line) => line.x));
		const right = page.width - Math.max(...page.lines.map((line) => line.right));
		const first = page.lines[0].y;
		const last = page.height - page.lines.at(-1).y;
		console.log(
			`  text reaches: left ${inches(left)}, right ${inches(right)}, first baseline ${inches(first)} from the top, last baseline ${inches(last)} from the bottom`
		);
	}
	for (const image of page.images)
		console.log(
			`  image  x ${image.x}  y ${image.y}  ${image.width} x ${image.height} pt  (${inches(image.width)} wide)`
		);
	console.log('  x       baseline  step    size   font  text');
	let previous;
	for (const line of page.lines) {
		const step = previous === undefined ? '' : (line.y - previous).toFixed(2);
		previous = line.y;
		console.log(
			`  ${String(line.x).padEnd(7)} ${String(line.y).padEnd(9)} ${step.padEnd(7)} ${String(line.size).padEnd(6)} ${line.font}  ${line.text}`
		);
	}
}
