#!/usr/bin/env node
/**
 * How far a render sits from its source, line by line. Lines pair by their text, so a line
 * the render wraps differently, drops or adds is named rather than shifting every pairing
 * after it. The offset every line shares is reported apart from what is left once it is
 * taken out: the first is one margin to move, the second is spacing to fix. Images pair by
 * page and nearest corner. A line that starts in place and ends elsewhere is listed and does
 * not fail: another producer's kerning moves an end by more than a point.
 *
 * Usage: node compare.mjs <source.pdf> <render.pdf> [--tolerance <pt>] [--json]
 * A pure XFA source is read from its template's layout, as `form-to-quill.mjs` draws it.
 *
 * Exits 0 inside the tolerance, 1 outside it, 2 when a file cannot be read.
 */

import { readPdf } from './pdf-lines.mjs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const at = args.indexOf('--tolerance');
const tolerance = at === -1 ? 1 : Number(args[at + 1]);
const paths = args.filter((arg, index) => !arg.startsWith('--') && (at === -1 || index !== at + 1));
if (paths.length !== 2 || !(tolerance >= 0)) {
	console.error('Usage: node compare.mjs <source.pdf> <render.pdf> [--tolerance <pt>] [--json]');
	process.exit(2);
}

let source, render;
try {
	[source, render] = await Promise.all(paths.map(readPdf));
} catch (error) {
	console.error(error.message);
	process.exit(2);
}

const round = (value) => Math.round(value * 100) / 100;
const flat = (pdf) =>
	pdf.pages.flatMap((page) => page.lines.map((line) => ({ ...line, page: page.number })));
const median = (values) => {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const candidates = flat(render);
const pairs = [];
const onlySource = [];
for (const line of flat(source)) {
	const same = candidates
		.filter((other) => other.text === line.text)
		.sort(
			(a, b) =>
				Math.abs(a.page - line.page) - Math.abs(b.page - line.page) ||
				Math.abs(a.y - line.y) - Math.abs(b.y - line.y)
		);
	if (same.length === 0) {
		onlySource.push(line);
		continue;
	}
	candidates.splice(candidates.indexOf(same[0]), 1);
	pairs.push({ source: line, render: same[0] });
}
const onlyRender = candidates;

const shift = {
	x: round(median(pairs.map((pair) => pair.render.x - pair.source.x))),
	y: round(median(pairs.map((pair) => pair.render.y - pair.source.y)))
};
const rows = pairs.map(({ source: from, render: to }) => ({
	text: from.text,
	page: from.page,
	renderPage: to.page,
	dx: round(to.x - from.x),
	dy: round(to.y - from.y),
	dsize: round(to.size - from.size),
	dwidth: round(to.right - to.x - (from.right - from.x)),
	font: from.font === to.font ? null : { source: from.font, render: to.font }
}));
const off = (row) =>
	row.page !== row.renderPage ||
	Math.abs(row.dx) > tolerance ||
	Math.abs(row.dy) > tolerance ||
	row.dsize !== 0;
const outside = rows.filter(off);
const wider = rows.filter((row) => !off(row) && Math.abs(row.dwidth) > tolerance);

const drawn = (pdf) =>
	pdf.pages.flatMap((page) => page.images.map((image) => ({ ...image, page: page.number })));
const renderImages = drawn(render);
const images = drawn(source).map((image) => {
	const nearest = renderImages
		.filter((other) => other.page === image.page)
		.sort(
			(a, b) => Math.hypot(a.x - image.x, a.y - image.y) - Math.hypot(b.x - image.x, b.y - image.y)
		)[0];
	if (!nearest) return { ...image, missing: true };
	renderImages.splice(renderImages.indexOf(nearest), 1);
	return {
		...image,
		dx: round(nearest.x - image.x),
		dy: round(nearest.y - image.y),
		dwidth: round(nearest.width - image.width),
		dheight: round(nearest.height - image.height)
	};
});
const imagesOff = images.filter(
	(image) =>
		image.missing ||
		[image.dx, image.dy, image.dwidth, image.dheight].some((d) => Math.abs(d) > tolerance)
);

const pageCount = { source: source.pages.length, render: render.pages.length };
const within =
	outside.length === 0 &&
	onlySource.length === 0 &&
	onlyRender.length === 0 &&
	imagesOff.length === 0 &&
	renderImages.length === 0 &&
	pageCount.source === pageCount.render;

if (json) {
	console.log(
		JSON.stringify(
			{
				within,
				tolerance,
				pageCount,
				shift,
				rows,
				onlySource,
				onlyRender,
				images,
				onlyRenderImages: renderImages
			},
			null,
			'\t'
		)
	);
	process.exit(within ? 0 : 1);
}

const clip = (text) => (text.length > 60 ? `${text.slice(0, 57)}...` : text);
const signed = (value) => (value > 0 ? `+${value}` : String(value));

console.log(`${pairs.length} lines paired by text; tolerance ${tolerance} pt.`);
if (pageCount.source !== pageCount.render)
	console.log(`Pages: source ${pageCount.source}, render ${pageCount.render}.`);
console.log(
	`Shared offset (median, render minus source): x ${signed(shift.x)} pt, y ${signed(shift.y)} pt.`
);

if (outside.length > 0) {
	console.log(
		`\n${outside.length} outside tolerance (render minus source; +x is right, +y is lower):`
	);
	console.log('  dx       dy       after the shared offset   text');
	for (const row of outside) {
		const rest = `${signed(round(row.dx - shift.x))}, ${signed(round(row.dy - shift.y))}`;
		const notes = [
			row.page !== row.renderPage ? `page ${row.page} -> ${row.renderPage}` : '',
			row.dsize !== 0 ? `size ${signed(row.dsize)} pt` : ''
		].filter(Boolean);
		console.log(
			`  ${signed(row.dx).padEnd(8)} ${signed(row.dy).padEnd(8)} ${rest.padEnd(25)} ${clip(row.text)}${notes.length ? `  [${notes.join('; ')}]` : ''}`
		);
	}
}

const fonts = new Map();
for (const row of rows)
	if (row.font)
		fonts.set(
			`${row.font.source} -> ${row.font.render}`,
			(fonts.get(`${row.font.source} -> ${row.font.render}`) ?? 0) + 1
		);
if (fonts.size > 0) {
	console.log('\nFonts that differ:');
	for (const [change, count] of fonts) console.log(`  ${change}  (${count} lines)`);
}

if (wider.length > 0) {
	console.log('\nSame start, different width (word spacing, tracking or a collapsed space):');
	for (const row of wider) console.log(`  ${signed(row.dwidth).padEnd(8)} ${clip(row.text)}`);
}

if (imagesOff.length > 0 || renderImages.length > 0) {
	console.log('\nImages (dx, dy, dwidth, dheight):');
	for (const image of imagesOff)
		console.log(
			`  p${image.page}  x ${image.x}  y ${image.y}  ${image.missing ? 'not in the render' : [image.dx, image.dy, image.dwidth, image.dheight].map(signed).join(', ')}`
		);
	for (const image of renderImages)
		console.log(`  p${image.page}  x ${image.x}  y ${image.y}  only in the render`);
}

const list = (title, lines) => {
	if (lines.length === 0) return;
	console.log(`\n${title}`);
	for (const line of lines)
		console.log(`  p${line.page}  x ${line.x}  y ${line.y}  ${clip(line.text)}`);
};
list('Only in the source (dropped, reworded or wrapped differently):', onlySource);
list('Only in the render:', onlyRender);

console.log(within ? '\nWithin tolerance.' : '\nOutside tolerance.');
process.exit(within ? 0 : 1);
