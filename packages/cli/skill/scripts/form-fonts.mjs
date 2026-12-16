/**
 * The open faces a form's background is set in: each typeface a form names, mapped to the face
 * in `@quillmark/fonts` with its metrics, or to Carlito for Calibri. A typeface with no match is
 * set in Arimo and named, so a caption that runs longer or shorter has a reason beside it.
 */

import { readFile } from 'node:fs/promises';
import { requireModule, resolveFile } from './pdf-modules.mjs';

const SUITE = {
	arial: 'Arimo',
	helvetica: 'Arimo',
	arimo: 'Arimo',
	liberationsans: 'Arimo',
	timesnewroman: 'TeXGyreTermes',
	times: 'TeXGyreTermes',
	timesroman: 'TeXGyreTermes',
	couriernew: 'Cousine',
	courier: 'Cousine',
	cambria: 'Caladea',
	georgia: 'Gelasio'
};
const CARLITO = new Set(['calibri', 'carlito']);
const FALLBACK = 'Arimo';

const key = (typeface) =>
	(typeface ?? '')
		.replace(/["']/g, '')
		.replace(/-PdfJS-XFA$/, '')
		.replace(/[,(].*$/, '')
		.replace(/(bold|italic|regular|mt|ps)+$/i, '')
		.replace(/[\s_-]/g, '')
		.toLowerCase();

/** The family a typeface is set in, and whether that is a stand-in the form did not name. */
export function familyFor(typeface) {
	const name = key(typeface);
	if (CARLITO.has(name)) return { family: 'Carlito', substitute: name !== 'carlito' };
	if (SUITE[name]) return { family: SUITE[name], substitute: name !== SUITE[name].toLowerCase() };
	return { family: FALLBACK, substitute: true, unknown: true };
}

async function suiteFile(family, bold, italic) {
	const manifestUrl = resolveFile('@quillmark/fonts/manifest.json');
	const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
	const entry = manifest.families.find((each) => each.name === family);
	const faces = entry.faces;
	const weight = bold ? 700 : 400;
	const style = italic ? 'italic' : 'normal';
	const face =
		faces.find((each) => each.weight === weight && each.style === style) ??
		faces.find((each) => each.weight === weight) ??
		faces[0];
	return readFile(new URL(`files/${face.file}`, manifestUrl));
}

async function carlitoFile(bold, italic) {
	const name = `carlito-latin-${bold ? 700 : 400}-${italic ? 'italic' : 'normal'}.woff`;
	return readFile(resolveFile(`@fontsource/carlito/files/${name}`));
}

/**
 * Faces loaded once each: `get(typeface, bold, italic)` answers the face's bytes, its fontkit
 * metrics, and the family it is.
 */
export async function fontBook() {
	const fontkit = (await requireModule('@pdf-lib/fontkit')).default;
	const cache = new Map();
	const substituted = new Map();
	return {
		substituted,
		async get(typeface, bold = false, italic = false) {
			const { family, substitute } = familyFor(typeface);
			const named = (typeface ?? '')
				.replace(/["']/g, '')
				.replace(/-PdfJS-XFA$/, '')
				.trim();
			if (substitute && named)
				substituted.set(
					/^PdfJS-Fallback/.test(named) ? 'a typeface the form does not list' : named,
					family
				);
			const id = `${family}/${bold}/${italic}`;
			if (!cache.has(id)) {
				const bytes =
					family === 'Carlito'
						? await carlitoFile(bold, italic)
						: await suiteFile(family, bold, italic);
				const face = fontkit.create(bytes);
				cache.set(id, { id, family, bytes, face, woff: family === 'Carlito' });
			}
			return cache.get(id);
		}
	};
}

/** A run's advance in points: its glyphs' own advances, unkerned, as pdf-lib draws them. */
export const widthOf = (font, text, size) =>
	(font.face.layout(text).glyphs.reduce((sum, glyph) => sum + glyph.advanceWidth, 0) /
		font.face.unitsPerEm) *
	size;

/** Ascent and descent in points, descent negative, as the face's own vertical metrics give them. */
export const verticalOf = (font, size) => ({
	ascent: (font.face.ascent / font.face.unitsPerEm) * size,
	descent: (font.face.descent / font.face.unitsPerEm) * size,
	gap: (font.face.lineGap / font.face.unitsPerEm) * size
});
