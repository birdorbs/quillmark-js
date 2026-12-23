/**
 * The PDF packages the converter and the skill's PDF scripts read and write with, bundled into
 * `dist/pdf/libs.js` by `vite.pdf.config.ts`, so `adopt <form.pdf>` needs nothing installed
 * beside quillmark (`skill/scripts/pdf-modules.mjs` loads it). pdf.js runs on its main thread:
 * its worker is handed over as `globalThis.pdfjsWorker` rather than loaded by path.
 */

// pdf.js polyfills canvas classes from @napi-rs/canvas as it loads, and says so when it cannot;
// reading fields, text and XFA layout draws nothing, so the bundle leaves canvas out and holds
// those notes back while pdf.js loads.
import './quiet.mjs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import './loud.mjs';
import * as pdfLib from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

globalThis.pdfjsWorker = worker;

/** Each package by the specifier the scripts import it by. */
export const modules = {
	'pdfjs-dist/legacy/build/pdf.mjs': pdfjs,
	'pdf-lib': pdfLib,
	'@pdf-lib/fontkit': { default: fontkit }
};
