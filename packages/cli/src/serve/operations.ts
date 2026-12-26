/**
 * The operations that read a request's document, `validate_document` and `render_document`. They
 * run in a child process alone (`worker.ts`), since the engine has no
 * time or memory budget and a trap poisons the instance (INVARIANTS §"The app").
 */

import type {
	AuthoringDocument,
	Diagnostic,
	Document,
	Engine,
	LiveSession,
	Quill
} from '@quillmark/wasm';
import type { Quiver } from '@quillmark/quiver/node';
import { createHash } from 'node:crypto';
import type { Format } from './contract.js';

/** An answer: the HTTP status, and the body as JSON or the bytes of one artifact. */
export interface Answer {
	status: number;
	body: unknown;
	/** Set where the body is one artifact's bytes. */
	bytes?: { data: Uint8Array; mimeType: string; filename?: string };
	/** Set where the engine trapped: the process that ran it is discarded. */
	trapped?: boolean;
	headers?: Record<string, string>;
	/** The document a validate read, for the main process to keep: as stored, and the key it names
	 *  each image by beside the attachment that image came as. */
	read?: { stored: string; images: Record<string, string> };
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

/** By attachment key; base64 over JSON, bytes after multipart. */
export type Attachments = Record<string, string | Uint8Array>;

export interface ValidateInput {
	/** Markdown, or the authoring form. */
	document: string | AuthoringDocument;
	/** The stored document a link in `document` named, which the main process found. */
	stored?: string;
	quill?: string;
	attachments?: Attachments;
}

export interface RenderInput {
	document: string | AuthoringDocument;
	stored?: string;
	quill?: string;
	format?: Format;
	today?: string;
	ppi?: number;
	title?: string;
	pages?: number[];
	strict?: boolean;
	attachments?: Attachments;
}

export interface Context {
	engine: Engine;
	quiver: Quiver;
	isQuillmarkError(err: unknown): err is { diagnostics: Diagnostic[]; message: string };
	parse(markdown: string): Document;
	fromStored(stored: string): Document;
}

const TRAP = 'runtime::backend_trapped';
const PAST_THE_END = 'backend::page_index_out_of_bounds';
const DECLINED = 'backend::declined_construct';

/** The quill a request names. Throws an `Answer` where it names none served. */
async function chosen(
	ctx: Context,
	{ document, stored, quill: named }: ValidateInput
): Promise<{ quill: Quill; ref: string }> {
	let asked = named;
	if (asked === undefined && typeof document === 'string') {
		const probe = stored === undefined ? ctx.parse(document) : ctx.fromStored(stored);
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
			'An authoring document names no quill: pass `quill`.'
		);
	let ref: string;
	try {
		ref = ctx.quiver.resolve(asked);
	} catch {
		throw fail(
			404,
			'unknown_quill',
			`no quill ${asked} is served here`,
			'`list_quills`, at `GET /api/quills`, lists the quills served.'
		);
	}
	return { quill: await ctx.quiver.getQuill(ref), ref };
}

/** The request's document under `quill`, and what reading it warned of. */
function parsed(
	ctx: Context,
	quill: Quill,
	ref: string,
	input: ValidateInput
): { doc: Document; read: Diagnostic[] } {
	if (typeof input.document !== 'string') {
		const doc = quill.fromAuthoring(input.document);
		return { doc, read: doc.warnings };
	}
	const { stored } = input;
	const doc = stored === undefined ? quill.parse(input.document) : ctx.fromStored(stored);
	try {
		if (input.quill !== undefined) {
			const named = doc.quillRef;
			let theirs: string | undefined;
			try {
				theirs = ctx.quiver.resolve(named);
			} catch {
				theirs = undefined;
			}
			if (theirs !== ref)
				throw fail(
					400,
					'quill_mismatch',
					`the document names ${named}, and the request names ${input.quill}`,
					'Drop `quill`: a Markdown document or a link names its own.'
				);
		}
		const conformed = stored === undefined ? [] : quill.conform(doc);
		return { doc, read: [...doc.warnings, ...conformed] };
	} catch (err) {
		doc.free();
		throw err;
	}
}

/** The bytes of the attachments the document names, or undefined where the request sends none. */
function attached(
	quill: Quill,
	doc: Document,
	attachments: Attachments | undefined
): Record<string, Uint8Array> | undefined {
	if (attachments === undefined) return undefined;
	const named = new Set(quill.references(doc));
	return Object.fromEntries(
		Object.entries(attachments)
			.filter(([key]) => named.has(key))
			.map(([key, value]) => [
				key,
				typeof value === 'string' ? new Uint8Array(Buffer.from(value, 'base64')) : value
			])
	);
}

/** The extension of an image the app draws, by its first bytes. */
function extensionOf(bytes: Uint8Array): 'png' | 'jpg' | undefined {
	if (Buffer.from(bytes.subarray(0, 4)).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
	if (Buffer.from(bytes.subarray(0, 3)).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
	return undefined;
}

/**
 * `doc` as the app opens it: each image sent with it named by a key of the shape the app's own
 * image store answers (`client/images.ts`), made from its bytes, since two documents may each
 * name a `logo.png`.
 */
function readOf(doc: Document, attachments: Attachments = {}): NonNullable<Answer['read']> {
	const renamed = new Map<string, string>();
	for (const [key, value] of Object.entries(attachments)) {
		const bytes = typeof value === 'string' ? Buffer.from(value, 'base64') : value;
		const extension = extensionOf(bytes);
		if (extension === undefined) continue;
		const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
		renamed.set(key, `images/${digest}.${extension}`);
	}
	const images: Record<string, string> = {};
	// An `image` field is stored as it was sent, `{ src }` or the key alone.
	function rename(this: { type?: unknown }, at: string, value: unknown): unknown {
		const names = at === 'src' || (at === 'value' && this.type === 'field');
		const key = names && typeof value === 'string' ? renamed.get(value) : undefined;
		if (key === undefined) return value;
		images[key] = value as string;
		return key;
	}
	return { stored: JSON.stringify(JSON.parse(doc.toStored()), rename), images };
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
	let read: Diagnostic[];
	try {
		({ doc, read } = parsed(ctx, quill, ref, input));
	} catch (err) {
		return verdict(err, ref);
	}
	let session: LiveSession | undefined;
	try {
		const held = quill.validate(doc);
		const document = both(quill, doc);
		const opens = readOf(doc, input.attachments);
		const said = (diagnostics: Diagnostic[], pages?: number): Answer => ({
			status: 200,
			body: {
				ok: !diagnostics.some((d) => d.severity === 'error'),
				ref,
				...(pages === undefined ? {} : { pages }),
				diagnostics,
				document
			},
			read: opens
		});
		if (held.some((d) => d.severity === 'error')) return said([...read, ...held]);
		// The compile says a declined construct again, with what it did in its place.
		const kept = held.filter((d) => d.code !== DECLINED);
		try {
			session = await ctx.engine.open(
				quill,
				doc,
				undefined,
				attached(quill, doc, input.attachments)
			);
			const { warnings } = session.render({ format: 'pdf' });
			return said([...read, ...kept, ...warnings], session.pageCount);
		} catch (err) {
			const answer = answerOf(ctx, err, 200);
			if (answer.status !== 200) return answer;
			const { diagnostics } = answer.body as { diagnostics: Diagnostic[] };
			return said([...read, ...kept, ...diagnostics]);
		}
	} catch (err) {
		return verdict(err, ref);
	} finally {
		session?.free();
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
		`${ref} finds ${counted(diagnostics)} in the document, and \`strict\` refuses them`,
		diagnostics.some((d) => d.severity === 'error')
			? 'Fix what the diagnostics name.'
			: 'Fix what the diagnostics name, or drop `strict` to take a document with warnings.',
		diagnostics
	);

export async function renderDocument(
	ctx: Context,
	input: RenderInput,
	{ json }: { json: boolean }
): Promise<Answer> {
	const format = input.format ?? 'pdf';
	let doc: Document | undefined;
	try {
		const { quill, ref } = await chosen(ctx, input);
		const opened = parsed(ctx, quill, ref, input);
		doc = opened.doc;
		if (input.strict) {
			const said = [...opened.read, ...quill.validate(doc)];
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
		const options = {
			format,
			...(input.ppi === undefined ? {} : { ppi: input.ppi }),
			...(input.title === undefined ? {} : { title: input.title }),
			...(input.pages === undefined ? {} : { pages: input.pages })
		};
		const result = await ctx.engine.render(
			quill,
			doc,
			options,
			input.today,
			attached(quill, doc, input.attachments)
		);
		const diagnostics = [...opened.read, ...result.warnings];
		// What Word cannot hold is the format's, and no change to the document mends it.
		const theirs = diagnostics.filter((d) => !d.code?.startsWith('docx::'));
		if (input.strict && theirs.length > 0) return strictly(ref, theirs);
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
