/**
 * The operations that read a request's document, `validate_document`, `render_document` and
 * `link_document`. They run in a child process alone (`worker.ts`), since the engine has no
 * time or memory budget and a trap poisons the instance (INVARIANTS §"The app").
 */

import type { AuthoringDocument, Diagnostic, Document, Engine, Quill } from '@quillmark/wasm';
import type { Quiver } from '@quillmark/quiver/node';
import { deflateRawSync } from 'node:zlib';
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
	strict?: boolean;
}

export interface LinkInput {
	document: string | AuthoringDocument;
	quill?: string;
	name?: string;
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
	example?: boolean;
	strict?: boolean;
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
const PAST_THE_END = 'backend::page_index_out_of_bounds';

/** The quill a request names. Throws an `Answer` where it names none served. */
async function chosen(
	ctx: Context,
	input: { document?: string | AuthoringDocument; quill?: string }
): Promise<{ quill: Quill; ref: string }> {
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
			input.document !== undefined
				? 'An authoring document names no quill: pass `quill`.'
				: 'Pass `quill` to render its example or its blank form.'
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
	return { quill: await ctx.quiver.getQuill(ref), ref };
}

/** The request's document under `quill`, or the blank form or example it asks for in its place. */
function parsed(
	ctx: Context,
	quill: Quill,
	ref: string,
	input: { document?: string | AuthoringDocument; quill?: string; blank?: boolean }
): Document {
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
		return doc;
	}
	if (input.document !== undefined) return quill.fromAuthoring(input.document);
	return input.blank ? quill.seedDocument() : (quill.exampleDocument() ?? quill.seedDocument());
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
		if (err.diagnostics.some((d) => d.code === PAST_THE_END))
			return fail(
				400,
				'pages_invalid',
				'`pages` names a page past the end of the document',
				'Pages count from 0; the diagnostic says how many there are.',
				err.diagnostics
			);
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
	// The verdict is data: a document that does not parse is a document that is not ok.
	const verdict = (err: unknown, ref?: string): Answer => {
		const answer = answerOf(ctx, err, 200);
		if (answer.status !== 200) return answer;
		const { diagnostics } = answer.body as { diagnostics: Diagnostic[] };
		return { status: 200, body: { ok: false, ...(ref === undefined ? {} : { ref }), diagnostics } };
	};
	let quill: Quill;
	let ref: string;
	try {
		({ quill, ref } = await chosen(ctx, input));
	} catch (err) {
		return verdict(err);
	}
	let doc: Document;
	try {
		doc = parsed(ctx, quill, ref, input);
	} catch (err) {
		return verdict(err, ref);
	}
	try {
		const diagnostics = [...doc.warnings, ...quill.validate(doc)];
		return {
			status: 200,
			body: {
				ok: input.strict
					? diagnostics.length === 0
					: !diagnostics.some((d) => d.severity === 'error'),
				ref,
				diagnostics,
				document: both(quill, doc)
			}
		};
	} finally {
		doc.free();
	}
}

/** On a render answered as one file's bytes, how many warnings the JSON form would list. */
export const WARNINGS_HEADER = 'x-quillmark-warnings';

const EXTENSIONS: Record<Format, string> = { pdf: 'pdf', docx: 'docx', png: 'png', svg: 'svg' };

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');

/** `2 errors and 1 warning`: `diagnostics` counted by severity, the empty counts left out. */
function counted(diagnostics: Diagnostic[]): string {
	const errors = diagnostics.filter((d) => d.severity === 'error').length;
	const others = diagnostics.length - errors;
	return [
		[errors, 'error'],
		[others, 'warning']
	]
		.filter(([n]) => n !== 0)
		.map(([n, word]) => `${n} ${word}${n === 1 ? '' : 's'}`)
		.join(' and ');
}

const strictly = (ref: string, diagnostics: Diagnostic[]): Answer =>
	fail(
		422,
		'strict_refused',
		`${ref} finds ${counted(diagnostics)} in the document, and \`strict\` refuses any diagnostic`,
		diagnostics.some((d) => d.severity === 'error')
			? 'Fix what the diagnostics name.'
			: 'Fix what the diagnostics name, or drop `strict` to take a document with warnings.',
		diagnostics
	);

/** The version of the `#doc=` payload the app's `client/doclink.ts` decodes. */
const LINK_FORMAT = '1';

/** `digest` in the app's `client/doclink.ts`, which refuses a link whose `id` is not its
 *  document's. */
function digest(text: string): string {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 2654435761);
		h2 = Math.imul(h2 ^ c, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** The app's `#doc=` fragment for a stored document: deflate-raw, base64url, behind its format,
 *  with the document's digest beside. */
export function linkFragment(stored: string, name?: string): string {
	const payload = `${LINK_FORMAT}.${deflateRawSync(Buffer.from(stored, 'utf8')).toString('base64url')}`;
	const hash = new URLSearchParams({ doc: payload, id: digest(stored) });
	if (name?.trim()) hash.set('name', name.trim());
	return `#${hash.toString()}`;
}

/** A document as the fragment the app opens it from, with what holding it to its quill says. */
export async function linkDocument(ctx: Context, input: LinkInput): Promise<Answer> {
	let doc: Document | undefined;
	try {
		const { quill, ref } = await chosen(ctx, input);
		doc = parsed(ctx, quill, ref, input);
		return {
			status: 200,
			body: {
				ok: true,
				ref,
				fragment: linkFragment(doc.toStored(), input.name),
				diagnostics: [...doc.warnings, ...quill.validate(doc)]
			}
		};
	} catch (err) {
		return answerOf(ctx, err, 422);
	} finally {
		doc?.free();
	}
}

export async function renderDocument(
	ctx: Context,
	input: RenderInput,
	{ json }: { json: boolean }
): Promise<Answer> {
	const format = input.format ?? 'pdf';
	let doc: Document | undefined;
	try {
		const { quill, ref } = await chosen(ctx, input);
		doc = parsed(ctx, quill, ref, input);
		if (input.strict) {
			const said = [...doc.warnings, ...quill.validate(doc)];
			if (said.length > 0) return strictly(ref, said);
		}
		const supported = await ctx.engine.supportedFormats(quill);
		if (!supported.includes(format))
			return fail(
				400,
				'format_unsupported',
				`${ref} does not write ${format}`,
				`It writes ${supported.join(', ')}.`
			);
		const named = new Set(input.attachments === undefined ? [] : quill.references(doc));
		const attachments =
			input.attachments === undefined
				? undefined
				: Object.fromEntries(
						Object.entries(input.attachments)
							.filter(([key]) => named.has(key))
							.map(([key, value]) => [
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
		if (input.strict && diagnostics.length > 0) return strictly(ref, diagnostics);
		const paged = format === 'png' || format === 'svg';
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
				headers: { [WARNINGS_HEADER]: String(diagnostics.length) },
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
		doc?.free();
	}
}
