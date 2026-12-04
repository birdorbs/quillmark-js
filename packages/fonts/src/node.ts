/**
 * The Node entry: `loadSuite` reading the files off disk, for a test, a server render or a
 * gate. The browser entry fetches the same files; neither imports the other.
 */

import { readFile } from 'node:fs/promises';
import { FILES } from './suite.js';

const MANIFEST = new URL('../manifest.json', import.meta.url);
const SUITE = new URL('../files/', import.meta.url);
const TYPST = new URL('../typst/', import.meta.url);
const TEXGYRE = new URL('../texgyre/', import.meta.url);

export { FAMILIES, LABELS } from './suite.js';

/** Every face in the suite, in the manifest's order, as the browser entry's `loadSuite`. */
export async function loadSuite(): Promise<Uint8Array[]> {
	return Promise.all(FILES.map(async (url) => new Uint8Array(await readFile(url))));
}

/** The families a bare Typst document sets text in, as files on disk. */
export interface TypstFonts {
	/** The release of `typst-assets` the faces under `typst/` are. */
	assets: string;
	/** Each family's files, and the licence text they travel with. */
	families: { name: string; files: URL[]; license: URL }[];
}

/** Typst's default text face, which the suite carries. */
const DEFAULT_FACE = 'Libertinus Serif';

/**
 * The families the Typst CLI embeds, for a tool that lays them inside a quill: the suite's
 * Libertinus Serif, and the rest whole out of `typst/`, which are no part of the suite. They
 * are Typst's files, but for New Computer Modern's text faces, which are TrueType builds a Word
 * file can embed.
 */
export async function typstFonts(): Promise<TypstFonts> {
	const { families, typst } = JSON.parse(await readFile(MANIFEST, 'utf8')) as {
		families: { name: string; licenseFile: string; faces: { file: string }[] }[];
		typst: {
			assets: string;
			licenses: string;
			families: { name: string; faces: { file: string }[] }[];
		};
	};
	const suite = families
		.filter(({ name }) => name === DEFAULT_FACE)
		.map(({ name, licenseFile, faces }) => ({
			name,
			files: faces.map(({ file }) => new URL(file, SUITE)),
			license: new URL(licenseFile, SUITE)
		}));
	const own = typst.families.map(({ name, faces }) => ({
		name,
		files: faces.map(({ file }) => new URL(file, TYPST)),
		license: new URL(typst.licenses, TYPST)
	}));
	return { assets: typst.assets, families: [...suite, ...own] };
}

/** Families a tool lays inside a quill, each with the licence text it travels with. */
export interface LaidFonts {
	families: { name: string; files: URL[]; license: URL }[];
}

/**
 * The TeX Gyre families Typst templates name and the Typst CLI lacks, Termes and Cursor,
 * whole and unmodified out of `texgyre/`, for a tool that lays them inside a quill. They are
 * no part of the suite.
 */
export async function texGyreFonts(): Promise<LaidFonts> {
	const { texgyre } = JSON.parse(await readFile(MANIFEST, 'utf8')) as {
		texgyre: { licenseFile: string; families: { name: string; faces: { file: string }[] }[] };
	};
	return {
		families: texgyre.families.map(({ name, faces }) => ({
			name,
			files: faces.map(({ file }) => new URL(file, TEXGYRE)),
			license: new URL(texgyre.licenseFile, TEXGYRE)
		}))
	};
}
