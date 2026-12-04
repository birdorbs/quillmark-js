/**
 * `check`, the gate: one answer to "is this right?" for whatever it is given
 * (INVARIANTS §"The gate"). A quill alone loads, and its empty, blank and example documents
 * render through the wasm and fonts every deployed client renders through; a document is
 * held to its quill's schema.
 *
 * The only door onto the verdict: other runners spawn the bin rather than rebuild the loop.
 */

import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import type { Diagnostic, Document, Engine, Quill } from '@quillmark/wasm';
import { fieldless, plateOf } from './render.js';
import { said, unique } from './report.js';
import type { QuillAt } from './target.js';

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
	regions?: { unreachable: string[]; coarse: [string, string][] };
}

/** An error's own words, with its cause's indented beneath. */
export function message(err: unknown): string {
	if (!(err instanceof Error)) return String(err);
	return err.cause == null ? err.message : `${err.message}\n  ${message(err.cause)}`;
}

const EXAMPLE_MD = 'example.md';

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

/** The quill alone: it loads, its empty, blank and example documents render, and its
 *  example draws no diagnostic, a warning included, since every value in it is the
 *  author's. */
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
	const out = checked.diagnostics;
	out.push(...quill.warnings);
	if (quill.toTree().has(EXAMPLE_MD))
		out.push(
			said(
				'warning',
				'check::example_file_ignored',
				`the root \`${EXAMPLE_MD}\` is an ordinary file the quill does not read`,
				'The example is `example:` on fields and `body.example` on kinds in Quill.yaml.'
			)
		);

	// A quill declaring nothing to fill has one page to render, which its plate file names.
	const plate = fieldless(quill) ? await plateOf(quill, at.locate(), cwd) : undefined;
	const renders = async (label: string, doc: Document): Promise<Diagnostic[] | undefined> => {
		try {
			const result = await engine.render(quill, doc);
			if (result.artifacts.length === 0) {
				out.push(said('error', 'check::document_failed', `the ${label} document rendered nothing`));
				return undefined;
			}
			checked.covered.push(label);
			return result.warnings;
		} catch (err) {
			out.push(
				said(
					'error',
					'check::document_failed',
					plate === undefined
						? `the ${label} document does not render`
						: `${plate} does not compile`
				),
				...(await diagnosticsOf(err, 'check::document_failed'))
			);
			return undefined;
		} finally {
			doc.free();
		}
	};

	if (plate !== undefined) {
		const warnings = await renders('empty', quill.emptyDocument());
		if (warnings) {
			out.push(...warnings);
			checked.covered.push('blank');
		}
	} else
		for (const [label, doc] of [
			['empty', quill.emptyDocument()],
			['blank', quill.seedDocument()]
		] as const) {
			const warnings = await renders(label, doc);
			if (warnings) out.push(...warnings);
		}

	const example = quill.exampleDocument();
	if (example !== undefined) {
		const own = [...example.warnings, ...quill.validate(example)];
		const clean = !own.some((d) => d.severity === 'error');
		// An example already in error is not rendered: the render would repeat it.
		if (!clean) example.free();
		const rendered = (clean && (await renders('example', example))) || [];
		// A warning the blank raised too is the plate's, not the example's.
		const fresh = rendered.filter(
			(d) => !out.some((o) => o.message === d.message && o.code === d.code)
		);
		const drawn = [...own, ...fresh];
		if (drawn.length > 0)
			out.push(
				said(
					'error',
					'check::example_not_clean',
					`the example document carries ${drawn.length} diagnostic(s)`
				),
				...drawn.map((d) => ({ ...d, severity: 'error' as const }))
			);
	}
	checked.diagnostics = unique(out);
	return checked;
}

/** One document against its quill's schema; under `regions`, also rendered for its click
 *  coverage. A location in the document names its path. */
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
				const session = await engine.open(quill, doc);
				try {
					const coverage = session.coverage();
					checked.regions = {
						unreachable: coverage.filter((c) => c.coveredBy === undefined).map((c) => c.field),
						coarse: coverage
							.filter((c) => c.coveredBy !== undefined && c.coveredBy !== c.field)
							.map((c) => [c.field, c.coveredBy!])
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
