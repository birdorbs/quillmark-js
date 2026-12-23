/**
 * `check`, the gate: one answer to "is this right?" for whatever it is given.
 * A quill alone is the engine's own check, run through the wasm and
 * fonts every deployed client renders through; a document is held to its quill's schema.
 *
 * The only door onto the verdict: other runners spawn the bin rather than rebuild the loop.
 */

import { readFile } from 'node:fs/promises';
import { dirname, relative } from 'node:path';
import type { Diagnostic, Document, Engine, Quill } from '@quillmark/wasm';
import { fieldless, plateOf, readAttachments } from './render.js';
import { said, unique } from './report.js';
import type { QuillAt } from './quill/target.js';

/** What one quill or document drew, and what it covered. */
export interface Checked {
	/** The quill's label or the document's path. */
	what: string;
	/** The quill's directory or `.quill` file, whose files the diagnostics' locations are
	 *  relative to. */
	quill?: string;
	/** The documents rendered, for a quill: `empty`, `blank`, `example`. */
	covered: string[];
	diagnostics: Diagnostic[];
	/** For a document under `--regions`: the filled fields no click reaches, and those only
	 *  an enclosing field's region reaches. */
	regions?: { unreachable: string[]; coarse: { field: string; coveredBy: string }[] };
}

/** An error's own words, with its cause's indented beneath. */
export function message(err: unknown): string {
	if (!(err instanceof Error)) return String(err);
	return err.cause == null ? err.message : `${err.message}\n  ${message(err.cause)}`;
}

/** Where a quill is on disk, where it says. */
function whereIs(at: QuillAt): string | undefined {
	try {
		return at.locate();
	} catch {
		return undefined;
	}
}

export const failed = (c: Checked, strict: boolean): boolean =>
	c.diagnostics.some((d) => d.severity === 'error' || strict);

/** The diagnostics a failure carries, or the failure as one. */
async function diagnosticsOf(err: unknown, code: string): Promise<Diagnostic[]> {
	const { isQuillmarkError } = await import('@quillmark/wasm');
	if (isQuillmarkError(err)) return err.diagnostics;
	return [said('error', code, message(err))];
}

/** The quill alone, as the engine checks it (`Engine.check`): it loads, its empty, blank and
 *  example documents render, and its example draws no diagnostic, a warning included. A quill
 *  declaring nothing to fill has one page, which its plate file names. */
export async function checkQuill(
	engine: Engine,
	at: QuillAt,
	cwd = process.cwd()
): Promise<Checked> {
	const checked: Checked = { what: at.label, quill: whereIs(at), covered: [], diagnostics: [] };
	let quill: Quill;
	try {
		quill = await at.load();
	} catch (err) {
		checked.diagnostics.push(...(await diagnosticsOf(err, 'check::quill_unreadable')));
		return checked;
	}
	// A quill checked where it stands has no path worth printing; its name and version do.
	if (at.here) checked.what = `${quill.metadata.name}@${quill.metadata.version}`;
	const { covered, diagnostics } = await engine.check(quill);
	const plate = fieldless(quill) ? await plateOf(quill, at.locate(), cwd) : undefined;
	checked.covered = covered;
	checked.diagnostics = unique(
		plate === undefined
			? diagnostics
			: diagnostics.map((d) =>
					d.code === 'check::document_failed' &&
					/^the \w+ document does not render$/.test(d.message)
						? { ...d, message: `${plate} does not compile` }
						: d
				)
	);
	return checked;
}

/** One document against its quill's schema; under `regions`, also rendered for its click
 *  coverage, with the images beside it. A location in the document names its path. */
export async function checkDocument(
	engine: Engine,
	at: QuillAt,
	path: string,
	cwd: string,
	regions: boolean
): Promise<Checked> {
	const file = relative(cwd, path) || path;
	const checked: Checked = { what: file, quill: whereIs(at), covered: [], diagnostics: [] };
	const out = checked.diagnostics;
	let markdown: string;
	try {
		markdown = await readFile(path, 'utf8');
	} catch (err) {
		out.push(
			said('error', 'check::unreadable_document', `the document could not be read: ${message(err)}`)
		);
		return checked;
	}
	let quill: Quill;
	let doc: Document;
	try {
		quill = await at.load();
		doc = quill.parse(markdown);
	} catch (err) {
		out.push(...(await diagnosticsOf(err, 'check::document_unreadable')));
		checked.diagnostics = relocate(out, file);
		return checked;
	}
	try {
		out.push(...doc.warnings, ...quill.validate(doc));
		if (regions && !out.some((d) => d.severity === 'error')) {
			try {
				const images = await readAttachments(dirname(path), quill.references(doc));
				const session = await engine.open(quill, doc, undefined, images);
				try {
					const coverage = session.coverage();
					checked.regions = {
						unreachable: coverage.filter((c) => c.coveredBy === undefined).map((c) => c.field),
						coarse: coverage
							.filter((c) => c.coveredBy !== undefined && c.coveredBy !== c.field)
							.map((c) => ({ field: c.field, coveredBy: c.coveredBy! }))
					};
					out.push(...session.warnings);
				} finally {
					session.free();
				}
			} catch (err) {
				out.push(...(await diagnosticsOf(err, 'check::document_failed')));
			}
		}
	} finally {
		doc.free();
	}
	checked.diagnostics = relocate(unique(out), file);
	return checked;
}

/** The engine's name for a parsed document's source, which a check names by its path. */
const DOCUMENT_FILE = 'input.md';

/** `diagnostics` with each location in the parsed document naming `file`. */
export const relocate = (diagnostics: Diagnostic[], file: string): Diagnostic[] =>
	diagnostics.map((d) =>
		d.location?.file === DOCUMENT_FILE ? { ...d, location: { ...d.location, file } } : d
	);
