/**
 * The two operations that read a request's document, `validate_document` and
 * `render_document`. They run in a child process alone (`worker.ts`), since the engine has no
 * time or memory budget and a trap poisons the instance (INVARIANTS §"The app").
 */

import type { AuthoringDocument, Diagnostic, Document, Engine, Quill } from '@quillmark/wasm';
import type { Quiver } from '@quillmark/quiver/node';
import type { Format } from './contract.js';

/** An answer: the HTTP status, and the body as JSON or the bytes of one artifact. */
export interface Answer {
	status: number;
	body: unknown;
	/** Set where the body is one artifact's bytes. */
	bytes?: { data: Uint8Array; mimeType: string; filename: string };
	/** Set where the engine trapped: the process that ran it is discarded. */
	trapped?: boolean;
	headers?: Record<string, string>;
}

export const fail = (
	status: number,
	code: string,
	message: string,
	hint?: string,
	diagnostics: Diagnostic[] = []
): Answer => ({
	status,
	body: {
		ok: false,
		error: { code: `serve::${code}`, message, ...(hint === undefined ? {} : { hint }) },
		diagnostics
	}
});

export interface ValidateInput {
	document: string | AuthoringDocument;
	quill?: string;
}

export interface RenderInput {
	document?: string | AuthoringDocument;
	quill?: string;
	format?: Format;
	today?: string;
	ppi?: number;
	title?: string;
	pages?: number[];
	blank?: boolean;
	/** By attachment key; base64 over JSON, bytes after multipart. */
	attachments?: Record<string, string | Uint8Array>;
}

export interface Context {
	engine: Engine;
	quiver: Quiver;
	isQuillmarkError(err: unknown): err is { diagnostics: Diagnostic[]; message: string };
	parse(markdown: string): Document;
}

const TRAP = 'runtime::backend_trapped';

/** The quill and document a request names. Throws an `Answer` where it names neither. */
async function opened(
	ctx: Context,
	input: { document?: string | AuthoringDocument; quill?: string; blank?: boolean },
	need: 'document' | 'any'
): Promise<{ quill: Quill; ref: string; doc: Document }> {
	let asked = input.quill;
	if (asked === undefined && typeof input.document === 'string') {
		const probe = ctx.parse(input.document);
		try {
			asked = probe.quillRef;
		} finally {
			probe.free();
		}
	}
	if (asked === undefined)
		throw fail(
			400,
			'quill_unnamed',
			'name the quill',
			need === 'document' || input.document !== undefined
				? 'An authoring document names no quill: pass `quill`.'
				: 'With no document, pass `quill` to render its example or its blank form.'
		);
	let ref: string;
	try {
		ref = ctx.quiver.resolve(asked);
	} catch {
		throw fail(
			404,
			'unknown_quill',
			`no quill ${asked} is served here`,
			'`GET /api/quills` lists the quills served.'
		);
	}
	const quill = await ctx.quiver.getQuill(ref);
	if (typeof input.document === 'string') {
		const doc = quill.parse(input.document);
		if (input.quill !== undefined) {
			const named = doc.quillRef;
			let theirs: string | undefined;
			try {
				theirs = ctx.quiver.resolve(named);
			} catch {
				theirs = undefined;
			}
			if (theirs !== ref) {
				doc.free();
				throw fail(
					400,
					'quill_mismatch',
					`the document names ${named}, and the request names ${input.quill}`,
					'Drop `quill`: a Markdown document names its own.'
				);
			}
		}
		return { quill, ref, doc };
	}
	if (input.document !== undefined) return { quill, ref, doc: quill.fromAuthoring(input.document) };
	const doc = input.blank
		? quill.seedDocument()
		: (quill.exampleDocument() ?? quill.seedDocument());
	return { quill, ref, doc };
}

const both = (quill: Quill, doc: Document) => ({
	markdown: doc.toMarkdown(),
	document: quill.toAuthoring(doc)
});

/** A throw as an answer: one already shaped, a trap, the engine's refusal, or a fault. */
function answerOf(ctx: Context, err: unknown, refused: number): Answer {
	if (typeof err === 'object' && err !== null && 'status' in err && 'body' in err)
		return err as Answer;
	if (ctx.isQuillmarkError(err)) {
		if (err.diagnostics.some((d) => d.code === TRAP))
			return {
				...fail(
					500,
					'engine_trapped',
					'the render engine failed on this document',
					undefined,
					err.diagnostics
				),
				trapped: true
			};
		return fail(refused, 'document_refused', err.message, undefined, err.diagnostics);
	}
	if (err instanceof RangeError || (err as Error)?.name === 'RuntimeError')
		return {
			...fail(500, 'engine_trapped', 'the render engine failed on this document'),
			trapped: true
		};
	return fail(500, 'failed', err instanceof Error ? err.message : String(err));
}

export async function validateDocument(ctx: Context, input: ValidateInput): Promise<Answer> {
	let opened_: Awaited<ReturnType<typeof opened>>;
	try {
		opened_ = await opened(ctx, input, 'document');
	} catch (err) {
		const answer = answerOf(ctx, err, 200);
		if (answer.status !== 200) return answer;
		// The verdict is data: a document that does not parse is a document that is not ok.
		return {
			status: 200,
			body: { ok: false, diagnostics: (answer.body as { diagnostics: Diagnostic[] }).diagnostics }
		};
	}
	const { quill, ref, doc } = opened_;
	try {
		const diagnostics = [...doc.warnings, ...quill.validate(doc)];
		return {
			status: 200,
			body: {
				ok: !diagnostics.some((d) => d.severity === 'error'),
				ref,
				diagnostics,
				document: both(quill, doc)
			}
		};
	} finally {
		doc.free();
	}
}

const EXTENSIONS: Record<Format, string> = { pdf: 'pdf', docx: 'docx', png: 'png', svg: 'svg' };

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');

export async function renderDocument(
	ctx: Context,
	input: RenderInput,
	{ json }: { json: boolean }
): Promise<Answer> {
	const format = input.format ?? 'pdf';
	let state: Awaited<ReturnType<typeof opened>> | undefined;
	try {
		state = await opened(ctx, input, 'any');
		const { quill, ref, doc } = state;
		const supported = await ctx.engine.supportedFormats(quill);
		if (!supported.includes(format))
			return fail(
				400,
				'format_unsupported',
				`${ref} does not write ${format}`,
				`It writes ${supported.join(', ')}.`
			);
		const attachments =
			input.attachments === undefined
				? undefined
				: Object.fromEntries(
						Object.entries(input.attachments).map(([key, value]) => [
							key,
							typeof value === 'string' ? new Uint8Array(Buffer.from(value, 'base64')) : value
						])
					);
		const options = {
			format,
			...(input.ppi === undefined ? {} : { ppi: input.ppi }),
			...(input.title === undefined ? {} : { title: input.title }),
			...(input.pages === undefined ? {} : { pages: input.pages })
		};
		const result = await ctx.engine.render(quill, doc, options, input.today, attachments);
		const diagnostics = [...doc.warnings, ...result.warnings];
		const paged = result.artifacts.length > 1;
		if (!json) {
			if (result.artifacts.length !== 1)
				return fail(
					400,
					'many_artifacts',
					`${ref} renders ${result.artifacts.length} ${format} pages, and one file was asked for`,
					'Pass `pages` with one page, or ask for `application/json` to take every page.'
				);
			const [artifact] = result.artifacts;
			return {
				status: 200,
				body: undefined,
				bytes: {
					data: artifact!.bytes,
					mimeType: artifact!.mimeType,
					filename: `${ref.replace('@', '-')}.${EXTENSIONS[format]}`
				}
			};
		}
		return {
			status: 200,
			body: {
				ok: true,
				ref,
				format,
				diagnostics,
				artifacts: result.artifacts.map((a, i) => ({
					...(paged ? { page: input.pages?.[i] ?? i } : {}),
					mimeType: a.mimeType,
					size: a.bytes.length,
					bytes: base64(a.bytes)
				}))
			}
		};
	} catch (err) {
		return answerOf(ctx, err, 422);
	} finally {
		state?.doc.free();
	}
}
