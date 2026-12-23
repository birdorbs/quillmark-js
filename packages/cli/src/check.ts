/**
 * `check`, the gate: one answer to "is this right?" for whatever it is given.
 * A quill alone is the engine's own check, run through the wasm and
 * fonts every deployed client renders through; a document is held to its quill's schema.
 *
 * The only door onto the verdict: other runners spawn the bin rather than rebuild the loop.
 */

import { dirname, relative } from 'node:path';
import type { Diagnostic, Document, Engine, Quill } from '@quillmark/wasm';
import { fieldless, plateOf, readAttachments, withAdoptHints } from './render.js';
import { said, unique } from './report.js';
import { readNamedText } from './quill/paths.js';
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

const DOCUMENT_FAILS = /^the (\w+) document does not render$/;

/** A quill's `diagnostics` as a person reads them: documents that fail for one set of causes
 *  named together over it. The engine reports a cause under the first document it fails alone, so
 *  a document reported with no cause of its own shares the others'. */
export function alike(diagnostics: Diagnostic[]): Diagnostic[] {
	const failing = diagnostics.flatMap((d, i) => {
		const name =
			d.code === 'check::document_failed' ? DOCUMENT_FAILS.exec(d.message)?.[1] : undefined;
		return name === undefined ? [] : [{ i, name }];
	});
	const heads = failing.map(({ i }) => i);
	const caused = heads.filter((i) => i + 1 < diagnostics.length && !heads.includes(i + 1));
	if (failing.length < 2 || caused.length !== 1 || caused[0] !== heads[0]) return diagnostics;
	const names = failing.map(({ name }) => name);
	const said = `the ${names.slice(0, -1).join(', ')} and ${names.at(-1)} documents do not render`;
	return diagnostics.flatMap((d, i) =>
		i === heads[0] ? [{ ...d, message: said }] : heads.includes(i) ? [] : [d]
	);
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
	const { covered, diagnostics: raw } = await engine.check(quill);
	const diagnostics = await withAdoptHints(raw, at.locate(), cwd);
	const plate = fieldless(quill) ? await plateOf(quill, at.locate(), cwd) : undefined;
	checked.covered = covered;
	checked.diagnostics = unique(
		plate === undefined
			? diagnostics
			: diagnostics.map((d) =>
					d.code === 'check::document_failed' && DOCUMENT_FAILS.test(d.message)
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
		markdown = await readNamedText(path, file);
	} catch (err) {
		out.push(said('error', 'check::unreadable_document', message(err)));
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
	const hinted = checked.quill === undefined ? out : await withAdoptHints(out, checked.quill, cwd);
	checked.diagnostics = relocate(unique(hinted), file);
	return checked;
}

/** The engine's name for a parsed document's source, which a check names by its path. */
const DOCUMENT_FILE = 'input.md';

/** `diagnostics` with each location in the parsed document naming `file`. */
export const relocate = (diagnostics: Diagnostic[], file: string): Diagnostic[] =>
	diagnostics.map((d) =>
		d.location?.file === DOCUMENT_FILE ? { ...d, location: { ...d.location, file } } : d
	);
