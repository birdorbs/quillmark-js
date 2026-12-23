/**
 * The packages the PDF scripts and `adopt <form.pdf>` read and write with: pdf.js, pdf-lib,
 * fontkit and Carlito, carried in `dist/pdf/`, built by `vite.pdf.config.ts`. A checkout that
 * has not built reads them from its own `node_modules`.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CARRIED = new URL('../../dist/pdf/', import.meta.url);
const carried = existsSync(fileURLToPath(new URL('libs.js', CARRIED)));
const CARLITO = '@fontsource/carlito/files/';

const missing = (error) =>
	error?.code === 'ERR_MODULE_NOT_FOUND' || error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED';

function notInstalled(specifier) {
	return new Error(
		`${specifier} is neither carried in dist/pdf/ nor installed: run \`npm run build\` in quillmark's package.`
	);
}

/** @param {string} specifier */
export async function requireModule(specifier) {
	if (carried) {
		const { modules } = await import(new URL('libs.js', CARRIED).href);
		if (modules[specifier]) return modules[specifier];
	}
	try {
		return await import(specifier);
	} catch (error) {
		if (!missing(error)) throw error;
		throw notInstalled(specifier);
	}
}

/** A file inside a package, as a URL: a Carlito face from `dist/pdf/carlito/` where it is carried. */
export function resolveFile(specifier) {
	if (carried && specifier.startsWith(CARLITO))
		return new URL(`carlito/${specifier.slice(CARLITO.length)}`, CARRIED);
	try {
		return new URL(import.meta.resolve(specifier));
	} catch (error) {
		if (!missing(error)) throw error;
		throw notInstalled(specifier);
	}
}

export const pdfjs = () => requireModule('pdfjs-dist/legacy/build/pdf.mjs');

/**
 * A PDF opened with its XFA read, or without it where pdf.js cannot parse the XFA, so the file
 * is read as drawn.
 * @returns {Promise<{ task: object, document: object }>} `task.destroy()` releases it.
 */
export async function openPdf(data, options = {}) {
	const { getDocument } = await pdfjs();
	const open = (enableXfa) =>
		getDocument({ data: data.slice(), verbosity: 0, ...options, enableXfa });
	const task = open(true);
	const document = await task.promise.catch(() => task.destroy().then(() => null));
	if (document) return { task, document };
	const plain = open(false);
	return { task: plain, document: await plain.promise };
}
