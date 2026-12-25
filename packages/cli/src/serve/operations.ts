/**
 * The operations that read a request's document, `validate_document`, `render_document` and
 * `link_document`. They run in a child process alone (`worker.ts`), since the engine has no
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
import { deflateRawSync, inflateRawSync } from 'node:zlib';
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
	/** Markdown, a link the app opens, or the authoring form. */
	document: string | AuthoringDocument;
	quill?: string;
	attachments?: Attachments;
}

export interface LinkInput {
	document: string | AuthoringDocument;
	quill?: string;
	name?: string;
}

export interface RenderInput {
	document: string | AuthoringDocument;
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

/** A document as the app's link carries it: any address with a `#doc=` fragment, or the fragment. */
const LINKED = /^\s*\S*#(\S*\bdoc=\S*)\s*$/;

/** The most a link's document may unpack to, as in the app's `client/doclink.ts`. */
const MAX_LINKED_BYTES = 16 * 1024 * 1024;

/** The stored JSON a link carries, or undefined where `text` is Markdown. Throws an `Answer`
 *  where the link does not unpack to the document its `id` names. */
function linked(text: string): string | undefined {
	const hash = LINKED.exec(text)?.[1];
	if (hash === undefined) return undefined;
	const at = new URLSearchParams(hash);
	const payload = at.get('doc') ?? '';
	const id = at.get('id');
	try {
		if (!payload.startsWith(`${LINK_FORMAT}.`)) throw new Error('unknown link format');
		const stored = inflateRawSync(Buffer.from(payload.slice(LINK_FORMAT.length + 1), 'base64url'), {
			maxOutputLength: MAX_LINKED_BYTES
		}).toString('utf8');
		if (id !== null && id !== digest(stored)) throw new Error('another document');
		return stored;
	} catch {
		throw fail(
			400,
			'link_damaged',
			'the link in `document` is damaged, so it does not open',
			'Copy the whole link again, every character of it.'
		);
	}
}

/** The quill a request names. Throws an `Answer` where it names none served. */
async function chosen(
	ctx: Context,
	input: { document: string | AuthoringDocument; quill?: string }
): Promise<{ quill: Quill; ref: string }> {
	let asked = input.quill;
	if (asked === undefined && typeof input.document === 'string') {
		const stored = linked(input.document);
		const probe = stored === undefined ? ctx.parse(input.document) : ctx.fromStored(stored);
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
	input: { document: string | AuthoringDocument; quill?: string }
): { doc: Document; read: Diagnostic[] } {
	if (typeof input.document !== 'string') {
		const doc = quill.fromAuthoring(input.document);
		return { doc, read: doc.warnings };
	}
	const stored = linked(input.document);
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
		const said = (diagnostics: Diagnostic[], pages?: number): Answer => ({
			status: 200,
			body: {
				ok: !diagnostics.some((d) => d.severity === 'error'),
				ref,
				...(pages === undefined ? {} : { pages }),
				diagnostics,
				document
			}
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
		const opened = parsed(ctx, quill, ref, input);
		doc = opened.doc;
		return {
			status: 200,
			body: {
				ok: true,
				ref,
				fragment: linkFragment(doc.toStored(), input.name),
				diagnostics: [...opened.read, ...quill.validate(doc)]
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
