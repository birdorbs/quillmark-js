/**
 * The packages the PDF scripts read and write with, which quillmark does not carry: installed
 * beside it, and named by one install line when one is missing.
 */

export const INSTALL =
	'npm install --no-save pdfjs-dist@6 pdf-lib@1 @pdf-lib/fontkit@1 @fontsource/carlito@5';

const missing = (error) =>
	error?.code === 'ERR_MODULE_NOT_FOUND' || error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED';

function notInstalled(name) {
	return new Error(
		`${name} is not installed. Run \`${INSTALL}\` in the directory whose node_modules holds quillmark.`
	);
}

/** @param {string} specifier */
export async function requireModule(specifier) {
	try {
		return await import(specifier);
	} catch (error) {
		if (!missing(error)) throw error;
		throw notInstalled(
			specifier
				.split('/')
				.slice(0, specifier.startsWith('@') ? 2 : 1)
				.join('/')
		);
	}
}

/** A file inside an installed package, as a URL. */
export function resolveFile(specifier) {
	try {
		return new URL(import.meta.resolve(specifier));
	} catch (error) {
		if (!missing(error)) throw error;
		throw notInstalled(
			specifier
				.split('/')
				.slice(0, specifier.startsWith('@') ? 2 : 1)
				.join('/')
		);
	}
}

export const pdfjs = () => requireModule('pdfjs-dist/legacy/build/pdf.mjs');
