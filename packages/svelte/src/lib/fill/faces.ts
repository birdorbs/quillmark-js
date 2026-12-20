// The faces a form's values are drawn in, for the page to type in. The engine rasters a base-14
// face with these files' outlines, so text typed in them stands where the raster will draw it.
import type { WidgetFace } from '@quillmark/wasm';

/** Where each face's file is. */
export type FillFaces = Record<WidgetFace, string>;

/** The files the package ships, each a `new URL` literal so a bundler emits it as an asset. */
export const FILL_FACES: FillFaces = {
	helvetica: new URL('./faces/helvetica.woff2', import.meta.url).href,
	times: new URL('./faces/times.woff2', import.meta.url).href,
	courier: new URL('./faces/courier.woff2', import.meta.url).href
};

/**
 * The share of the em a line box gives above and below the baseline. The faces are registered
 * with both pinned, so a line of `leading` holds its baseline `(leading - size) / 2 + ASCENT *
 * size` under its top in every browser, whatever the file's own metrics say.
 */
export const ASCENT = 0.8;
const DESCENT = 1 - ASCENT;

/** The family a face is registered under. */
export const familyOf = (face: WidgetFace): string => `Quillmark Fill ${face}`;

const loads = new WeakMap<Document, Map<string, Promise<void>>>();

/**
 * Register `faces` on `doc`, each file once however many surfaces ask. Resolves when every one
 * has loaded or failed: a face that fails leaves its text in the browser's fallback, which reads
 * and types the same but stands a little off the raster.
 */
export function loadFaces(doc: Document, faces: FillFaces): Promise<void> {
	if (typeof FontFace === 'undefined') return Promise.resolve();
	let loaded = loads.get(doc);
	if (!loaded) loads.set(doc, (loaded = new Map()));
	const each = (Object.keys(faces) as WidgetFace[]).map((face) => {
		const key = `${face} ${faces[face]}`;
		let load = loaded.get(key);
		if (!load) {
			const font = new FontFace(familyOf(face), `url(${JSON.stringify(faces[face])})`, {
				ascentOverride: `${ASCENT * 100}%`,
				descentOverride: `${DESCENT * 100}%`,
				lineGapOverride: '0%'
			});
			load = font.load().then(
				() => void doc.fonts.add(font),
				() => undefined
			);
			loaded.set(key, load);
		}
		return load;
	});
	return Promise.all(each).then(() => undefined);
}
