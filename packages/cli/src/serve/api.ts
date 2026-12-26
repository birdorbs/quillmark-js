/**
 * The REST face: `/api` read off the operations table, and `/healthz`; and at `/api/mcp`, where
 * it is turned on, the MCP face over the same operations. The main process
 * answers `list_quills` and `get_quill` from the quills it loaded at start and never parses a
 * request's document; `validate_document` and `render_document` go to the pool. It holds what a
 * validate read for a person to open, at `/api/links/{id}`, which the app's page alone asks.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Engine, Quill } from '@quillmark/wasm';
import { MAX_ATTACHMENTS, RECYCLE_AFTER, RECYCLE_RSS_MB, type Limits } from '../app/config.js';
import type { AppRoutes } from './app.js';
import { loadCatalog, type Catalog } from './catalog.js';
import {
	OPERATIONS,
	openapi,
	operation,
	type Operation,
	type Sample,
	type Served,
	type Titled
} from './contract.js';
import { KeptDocuments } from './kept.js';
import { mcpAnswer } from './mcp.js';
import { fail, type Answer, type Attachments } from './operations.js';
import { Pool } from './pool.js';
import { violations } from './schema.js';

export interface ApiOptions {
	catalog: () => Catalog;
	engine: Engine;
	pool: Pool;
	limits: Limits;
	version: string;
	/** What the OpenAPI document calls the API. */
	site?: Titled;
	/** Whether a validate keeps the document it read and answers a link to it. */
	links: boolean;
	/** Whether `/api/mcp` answers. */
	mcp: boolean;
	/** Called before any `/api` request is read; an answer refuses it. */
	admit?: (req: IncomingMessage) => Answer | undefined;
	/** Headers every `/api` answer to `req` carries, such as CORS's. */
	headers?: (req: IncomingMessage) => Record<string, string>;
}

const JSON_TYPE = 'application/json; charset=utf-8';

function write(
	res: ServerResponse,
	answer: Answer,
	extra: Record<string, string>,
	head: boolean
): void {
	if (answer.bytes !== undefined) {
		res
			.writeHead(answer.status, {
				...extra,
				'content-type': answer.bytes.mimeType,
				'content-length': answer.bytes.data.length,
				...(answer.bytes.filename === undefined
					? {}
					: { 'content-disposition': `attachment; filename="${answer.bytes.filename}"` }),
				'cache-control': 'no-store',
				...answer.headers
			})
			.end(head ? undefined : Buffer.from(answer.bytes.data));
		return;
	}
	const body = JSON.stringify(answer.body);
	res
		.writeHead(answer.status, {
			...extra,
			'content-type': JSON_TYPE,
			'content-length': Buffer.byteLength(body),
			'cache-control': 'no-store',
			...(answer.status === 503 ? { 'retry-after': '1' } : {}),
			...answer.headers
		})
		.end(head ? undefined : body);
}

/** What a request carries, or the answer that refuses it: told apart by the key, since a body is
 *  the caller's and may be spelled as an answer is. */
type Read<T> = { value: T } | { refusal: Answer };

/** The largest requests held at once for each worker: one it renders and one behind it. */
const LARGEST_PER_WORKER = 2;

/** The body bytes the requests in hand hold together, from the first chunk read to the answer. */
interface Held {
	bytes: number;
	readonly limit: number;
}

/**
 * The body, refused past `limit` or past what `held` has left before it is all read. The refusal
 * closes the connection rather than the socket, so the client reads it before the rest of its
 * upload is dropped. `took` hears each chunk's length as `held` counts it.
 */
function bodyOf(
	req: IncomingMessage,
	limit: number,
	held: Held,
	took: (bytes: number) => void
): Promise<Read<Buffer>> {
	const closing = (answer: Answer): Read<Buffer> => ({
		refusal: { ...answer, headers: { connection: 'close' } }
	});
	const tooLarge = () =>
		closing(
			fail(
				413,
				'request_too_large',
				`the request is over its ${limit}-byte limit`,
				'Send attachments as multipart file parts, or raise limits.request_bytes in app.yaml.'
			)
		);
	const said = Number(req.headers['content-length']);
	if (Number.isFinite(said) && said > limit) return Promise.resolve(tooLarge());
	return new Promise((done, failed) => {
		const chunks: Buffer[] = [];
		let size = 0;
		const onData = (chunk: Buffer) => {
			size += chunk.length;
			const full = held.bytes + chunk.length > held.limit;
			if (size <= limit && !full) {
				held.bytes += chunk.length;
				took(chunk.length);
				return void chunks.push(chunk);
			}
			req.off('data', onData);
			req.off('end', onEnd);
			req.pause();
			done(
				size > limit
					? tooLarge()
					: closing(
							fail(
								503,
								'busy',
								'the requests in hand hold all the memory the server gives them',
								'Retry after a moment.'
							)
						)
			);
		};
		const onEnd = () => done({ value: Buffer.concat(chunks) });
		req.on('data', onData);
		req.on('end', onEnd);
		req.on('error', failed);
	});
}

/** A query value as the number it spells, or as it stands, for the schema to refuse. */
const numeric = (value: string): number | string =>
	value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value;

/** A Markdown body's input: the body is the document, and the query carries the rest. */
function markdownInput(req: IncomingMessage, body: Buffer): Record<string, unknown> {
	const input: Record<string, unknown> = {};
	for (const [key, value] of new URL(req.url ?? '/', 'http://localhost').searchParams)
		input[key] =
			key === 'ppi'
				? numeric(value)
				: key === 'pages'
					? value.split(',').map(numeric)
					: key === 'strict'
						? value === 'true' || value
						: value;
	return { ...input, document: body.toString('utf8') };
}

/** A POST's input: JSON, a Markdown document with the rest in the query, or multipart with a
 *  `request` part and one file part per attachment key. */
async function inputOf(req: IncomingMessage, body: Buffer): Promise<Read<unknown>> {
	const refuse = (...why: Parameters<typeof fail>): Read<unknown> => ({ refusal: fail(...why) });
	const type = (req.headers['content-type'] ?? '').toLowerCase();
	if (type.startsWith('text/markdown')) return { value: markdownInput(req, body) };
	if (type.startsWith('multipart/form-data')) {
		let form: FormData;
		try {
			form = await new Request('http://localhost/', {
				method: 'POST',
				headers: { 'content-type': req.headers['content-type']! },
				body: new Uint8Array(body)
			}).formData();
		} catch {
			return refuse(400, 'bad_multipart', 'the multipart body does not parse');
		}
		const head = form.get('request');
		if (typeof head !== 'string')
			return refuse(
				400,
				'bad_multipart',
				'a multipart request carries its JSON in a `request` part'
			);
		let input: Record<string, unknown>;
		try {
			input = JSON.parse(head) as Record<string, unknown>;
		} catch {
			return refuse(
				400,
				'bad_json',
				'the `request` part is not JSON',
				'Put the request object, as JSON, in a form field named `request`.'
			);
		}
		const files: Record<string, Uint8Array> = {};
		for (const [key, value] of form.entries())
			if (key !== 'request' && typeof value !== 'string')
				files[key] = new Uint8Array(await value.arrayBuffer());
		return {
			value: Object.keys(files).length === 0 ? input : { ...input, attachments: files }
		};
	}
	if (type !== '' && !type.startsWith('application/json'))
		return refuse(
			415,
			'unsupported_type',
			'send application/json, text/markdown or multipart/form-data',
			'A Markdown body takes the rest of the request as query parameters: `?format=docx`.'
		);
	try {
		return { value: JSON.parse(body.toString('utf8')) as unknown };
	} catch {
		return refuse(
			400,
			'bad_json',
			'the body is not JSON',
			'Send one JSON object; `GET /api/openapi.json` describes each.'
		);
	}
}

/** The query keys that spell a key of `op`'s input, which only a Markdown body reads there. */
function strayQuery(req: IncomingMessage, op: Operation): Answer | undefined {
	if ((req.headers['content-type'] ?? '').toLowerCase().startsWith('text/markdown'))
		return undefined;
	const known = op.input.properties ?? {};
	const query = new URL(req.url ?? '/', 'http://localhost').searchParams;
	const stray = [...query.keys()].find((key) => Object.hasOwn(known, key));
	if (stray === undefined) return undefined;
	return fail(
		400,
		'invalid_request',
		`\`${stray}\` is in the query, which is read only beside a text/markdown body`,
		`Put \`${stray}\` in the JSON request.`
	);
}

/** How deep a request nests. The engine holds a document's value to 128 levels, so this is past
 *  any document it takes, and far short of where walking or serializing one overflows the stack. */
const MAX_DEPTH = 256;

/** Whether `input` nests past `MAX_DEPTH`, walked a level at a time rather than recursively. */
function tooDeep(input: unknown): boolean {
	let level = [input];
	for (let depth = 0; level.length > 0; depth++) {
		if (depth > MAX_DEPTH) return true;
		const next: unknown[] = [];
		for (const value of level)
			if (typeof value === 'object' && value !== null && !(value instanceof Uint8Array))
				for (const inner of Object.values(value)) next.push(inner);
		level = next;
	}
	return false;
}

/** The input held to its operation's schema, attachments' bytes aside. */
function refused(op: Operation, input: unknown): Answer | undefined {
	if (tooDeep(input))
		return fail(
			400,
			'invalid_request',
			`the request nests more than ${MAX_DEPTH} levels deep`,
			`GET /api/openapi.json describes ${op.name}.`
		);
	const attachments = (input as { attachments?: unknown } | null)?.attachments;
	const held =
		typeof attachments === 'object' && attachments !== null
			? {
					...(input as object),
					attachments: Object.fromEntries(
						Object.entries(attachments).map(([k, v]) => [k, v instanceof Uint8Array ? '' : v])
					)
				}
			: input;
	const wrong = violations(op.input, held);
	if (wrong.length === 0) return undefined;
	return fail(
		400,
		'invalid_request',
		`the request does not fit ${op.name}: ${wrong[0]}`,
		`GET /api/openapi.json describes ${op.name}.`
	);
}

/** The document limits, which the schema does not know. */
function overLimits(limits: Limits, input: Record<string, unknown>): Answer | undefined {
	const doc = input.document;
	const size =
		typeof doc === 'string'
			? Buffer.byteLength(doc)
			: doc === undefined
				? 0
				: Buffer.byteLength(JSON.stringify(doc));
	if (size > limits.document_bytes)
		return fail(
			413,
			'document_too_large',
			`the document is over its ${limits.document_bytes}-byte limit`,
			'Raise limits.document_bytes in app.yaml.'
		);
	const attachments = (input.attachments ?? {}) as Record<string, string | Uint8Array>;
	const keys = Object.keys(attachments);
	if (keys.length > MAX_ATTACHMENTS)
		return fail(
			413,
			'too_many_attachments',
			`${keys.length} attachments, over the limit of ${MAX_ATTACHMENTS}`,
			'Send only the attachments the document names.'
		);
	for (const key of keys) {
		const value = attachments[key]!;
		const bytes = typeof value === 'string' ? Math.floor((value.length * 3) / 4) : value.length;
		if (bytes > limits.attachment_bytes)
			return fail(
				413,
				'attachment_too_large',
				`attachment ${key} is over its ${limits.attachment_bytes}-byte limit`,
				'Raise limits.attachment_bytes in app.yaml.'
			);
	}
	if (typeof input.ppi === 'number' && input.ppi > limits.max_ppi)
		return fail(
			400,
			'ppi_too_high',
			`ppi ${input.ppi} is over this server's ${limits.max_ppi}`,
			`Ask for ${limits.max_ppi} or less, or raise limits.max_ppi in app.yaml.`
		);
	return undefined;
}

/** The formats a page is picked from; the rest render whole. */
const PAGED = new Set(['png', 'svg']);

/** A `pages` the engine would refuse or double, said in the request's own terms. */
function pagesRefused(input: Record<string, unknown>): Answer | undefined {
	const pages = input.pages as number[] | undefined;
	if (pages === undefined) return undefined;
	const format = (input.format as string | undefined) ?? 'pdf';
	const refuse = (message: string, hint: string) => fail(400, 'pages_invalid', message, hint);
	if (!PAGED.has(format))
		return refuse(`${format} renders the whole document`, 'Drop `pages`, or ask for png or svg.');
	if (pages.length === 0) return refuse('`pages` is empty', 'Name at least one page, from 0.');
	const twice = pages.find((page, i) => pages.indexOf(page) !== i);
	if (twice !== undefined)
		return refuse(`\`pages\` names page ${twice} twice`, 'Name each page once.');
	return undefined;
}

/** What `list_quills` answers, newest version of each name first. */
async function listed(engine: Engine, catalog: Catalog): Promise<Answer> {
	const quills = [];
	for (const name of catalog.quiver.quillNames()) {
		const versions = catalog.quiver
			.versionsOf(name)
			.filter((v) => catalog.quills.has(`${name}@${v}`));
		const newest = catalog.quills.get(`${name}@${versions[0]}`);
		if (newest === undefined) continue;
		const title = newest.schema.main.title;
		quills.push({
			name,
			...(title ? { title } : {}),
			versions,
			description: newest.metadata.description,
			backend: newest.backendId,
			formats: await engine.supportedFormats(newest)
		});
	}
	return { status: 200, body: { ok: true, quills } };
}

function both(quill: Quill, make: () => ReturnType<Quill['seedDocument']> | undefined) {
	const doc = make();
	if (doc === undefined) return undefined;
	try {
		return { markdown: doc.toMarkdown(), document: quill.toAuthoring(doc) };
	} finally {
		doc.free();
	}
}

async function described(engine: Engine, catalog: Catalog, asked: string): Promise<Answer> {
	const bad = violations(operation('get_quill').input, { quill: asked });
	if (bad.length > 0)
		return fail(
			400,
			'invalid_request',
			`${asked} is not a quill reference`,
			/^[a-z][a-z0-9_]*@\d+$/.test(asked)
				? `A major alone names no compatible series: write ${asked}.0, or the version \`GET /api/quills\` lists.`
				: 'A reference is `name`, `name@1.2` or `name@1.2.3`.'
		);
	let ref: string | undefined;
	try {
		ref = catalog.quiver.resolve(asked);
	} catch {
		ref = undefined;
	}
	const quill = ref === undefined ? undefined : catalog.quills.get(ref);
	if (ref === undefined || quill === undefined)
		return fail(
			404,
			'unknown_quill',
			`no quill ${asked} is served here`,
			'`list_quills`, at `GET /api/quills`, lists the quills served.'
		);
	const example = both(quill, () => quill.exampleDocument());
	return {
		status: 200,
		body: {
			ok: true,
			ref,
			...(quill.schema.main.title ? { title: quill.schema.main.title } : {}),
			description: quill.metadata.description,
			backend: quill.backendId,
			formats: await engine.supportedFormats(quill),
			schema: quill.authoringSchema,
			blank: both(quill, () => quill.seedDocument()),
			...(example === undefined ? {} : { example })
		}
	};
}

/** The first quill served and its example, or its blank form where it declares none. */
function sampleOf(catalog: Catalog): Sample | undefined {
	const [name] = catalog.quiver.quillNames();
	if (name === undefined) return undefined;
	const ref = `${name}@${catalog.quiver.versionsOf(name)[0]}`;
	const quill = catalog.quills.get(ref);
	if (quill === undefined) return undefined;
	const doc = both(quill, () => quill.exampleDocument() ?? quill.seedDocument());
	return doc === undefined ? undefined : { ref: name, markdown: doc.markdown };
}

/** The newest version of each quill served, with its schema and a document of it. */
function servedOf(catalog: Catalog): Served[] {
	const served: Served[] = [];
	for (const name of catalog.quiver.quillNames()) {
		const quill = catalog.quiver
			.versionsOf(name)
			.map((v) => catalog.quills.get(`${name}@${v}`))
			.find((q) => q !== undefined);
		if (quill === undefined) continue;
		const doc = both(quill, () => quill.exampleDocument() ?? quill.seedDocument());
		served.push({
			name,
			schema: quill.authoringSchema,
			...(doc === undefined ? {} : { document: doc.document })
		});
	}
	return served;
}

const first = (value: string | string[] | undefined): string | undefined =>
	(Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() || undefined;

/** A host name or address, with or without a port, and nothing a URL reads as more. */
const HOST = /^([a-z0-9._-]+|\[[0-9a-f:.]+\])(:\d+)?$/i;

/** The app's root as the caller reached it, a proxy's forwarded name and scheme first where
 *  each is one. */
function rootUrl(req: IncomingMessage): string {
	const said = first(req.headers['x-forwarded-proto'])?.toLowerCase();
	const proto =
		said === 'http' || said === 'https'
			? said
			: 'encrypted' in req.socket && req.socket.encrypted
				? 'https'
				: 'http';
	const forwarded = first(req.headers['x-forwarded-host']);
	const host =
		forwarded !== undefined && HOST.test(forwarded) ? forwarded : (req.headers.host ?? 'localhost');
	return `${proto}://${host}/`;
}

/** A link to a kept document, or the fragment alone. */
const LINK = /^\s*\S*#d=([\w-]+)\s*$/;

/** A link of an earlier release, which carried the document itself and which only the page opens. */
const CARRIED = /^\s*\S*#\S*\bdoc=\S*\s*$/;

/** Where the page asks for a kept document. */
const LINKS = '/api/links/';

const accepts = (req: IncomingMessage, type: string): boolean =>
	(req.headers.accept ?? '').toLowerCase().includes(type);

const closing = (): Answer =>
	fail(503, 'closing', 'the server is stopping', 'Retry after a moment.');

/** The route `serve` answers ahead of its files, true where it answered; and `drain`, which
 *  refuses new work and resolves once the requests in hand are answered, or `ms` has passed. */
export function apiRoute(options: ApiOptions) {
	const { pool, limits, engine } = options;
	const held: Held = { bytes: 0, limit: limits.request_bytes * pool.size * LARGEST_PER_WORKER };
	const posts = new Map(OPERATIONS.filter((o) => o.method === 'POST').map((o) => [o.path, o]));
	const inHand = new Set<ServerResponse>();
	const kept = new KeptDocuments();
	let draining = false;
	const drain = async (ms: number): Promise<void> => {
		draining = true;
		const end = performance.now() + ms;
		while (inHand.size > 0 && performance.now() < end)
			await new Promise((ok) => setTimeout(ok, 20));
	};
	const isGet = (path: string) =>
		path === '/api/openapi.json' || path === '/api/quills' || path.startsWith('/api/quills/');
	/** The answer to `op`, its input held to its schema and the limits first. */
	const performed = async (
		req: IncomingMessage,
		op: Operation,
		input: unknown,
		json: boolean,
		gone: AbortSignal
	): Promise<Answer> => {
		const wrong = refused(op, input);
		if (wrong !== undefined) return wrong;
		if (op.name === 'list_quills') return listed(engine, options.catalog());
		if (op.name === 'get_quill')
			return described(engine, options.catalog(), (input as { quill: string }).quill);
		const over =
			overLimits(limits, input as Record<string, unknown>) ??
			(op.name === 'render_document' ? pagesRefused(input as Record<string, unknown>) : undefined);
		if (over !== undefined) return over;
		const found = await resolved(input as Asked);
		if ('refusal' in found) return found.refusal;
		const { read, ...done } = await pool.run(op.name, found.value, json, gone);
		if (!options.links || read === undefined) return done;
		const id = await kept.keep({
			stored: read.stored,
			images: Object.fromEntries(
				Object.entries(read.images).map(([key, sent]) => {
					const bytes = found.value.attachments![sent]!;
					return [key, typeof bytes === 'string' ? Buffer.from(bytes, 'base64') : bytes];
				})
			)
		});
		return { ...done, body: { ...(done.body as object), url: `${rootUrl(req)}#d=${id}` } };
	};
	interface Asked {
		document: unknown;
		attachments?: Attachments;
	}
	/** `input` with the kept document its link names, under the images sent beside it. */
	const resolved = async (input: Asked): Promise<Read<Asked & { stored?: string }>> => {
		const { document, attachments } = input;
		if (typeof document !== 'string') return { value: input };
		const id = LINK.exec(document)?.[1];
		if (id === undefined && !CARRIED.test(document)) return { value: input };
		const doc = id === undefined ? undefined : await kept.get(id);
		if (doc === undefined)
			return {
				refusal: fail(
					404,
					'link_expired',
					'the link in `document` names no document this server holds',
					'A link lasts 24 hours, and until the server restarts. Send the document itself.'
				)
			};
		return {
			value: { ...input, stored: doc.stored, attachments: { ...doc.images, ...attachments } }
		};
	};
	const opened = async (id: string): Promise<Answer> => {
		const doc = await kept.get(id);
		if (doc === undefined) return fail(404, 'link_expired', 'this server holds no such document');
		const images = Object.entries(doc.images).map(([key, bytes]) => [
			key,
			Buffer.from(bytes).toString('base64')
		]);
		return {
			status: 200,
			body: { ok: true, stored: doc.stored, images: Object.fromEntries(images) }
		};
	};
	const tools = OPERATIONS.filter((o) => o.name !== 'render_document');
	const route = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
		const started = performance.now();
		const path = new URL(req.url ?? '/', 'http://localhost').pathname;
		const head = req.method === 'HEAD';
		const method = head ? 'GET' : req.method;
		const extra = path === '/healthz' ? {} : (options.headers?.(req) ?? {});
		const gone = new AbortController();
		res.on('close', () => gone.abort());
		let holds = 0;
		const answer = await (async (): Promise<Answer | undefined> => {
			if (path === '/healthz') {
				if (method !== 'GET') return notAllowed(path, 'GET, HEAD');
				const ready = draining ? 0 : pool.ready;
				return {
					status: ready > 0 ? 200 : 503,
					body: { ok: ready > 0, workers: { ready, size: pool.size } }
				};
			}
			if (path !== '/api' && !path.startsWith('/api/')) return undefined;
			const refusal = options.admit?.(req);
			if (refusal !== undefined) return refusal;
			if (method === 'OPTIONS') return { status: 204, body: undefined };
			if (isGet(path)) {
				if (method !== 'GET') return notAllowed(path, 'GET, HEAD');
				if (path === '/api/openapi.json') {
					const catalog = options.catalog();
					return {
						status: 200,
						body: openapi(options.version, options.site, sampleOf(catalog), servedOf(catalog))
					};
				}
				if (path === '/api/quills') return listed(engine, options.catalog());
				if (path === '/api/quills/')
					return fail(
						404,
						'not_found',
						'name a quill after /api/quills/',
						'`GET /api/quills` lists the quills served.'
					);
				let ref: string;
				try {
					ref = decodeURIComponent(path.slice('/api/quills/'.length));
				} catch {
					return fail(400, 'invalid_request', `${path} is not a well-formed address`);
				}
				return described(engine, options.catalog(), ref);
			}
			if (options.links && path.startsWith(LINKS)) {
				if (method !== 'GET') return notAllowed(LINKS, 'GET, HEAD');
				return opened(path.slice(LINKS.length));
			}
			const mcp = options.mcp && path === '/api/mcp';
			const op = posts.get(path);
			if (op === undefined && !mcp)
				return fail(
					404,
					'not_found',
					`no route ${req.method} ${path}`,
					'`GET /api/openapi.json` lists the routes.'
				);
			if (method !== 'POST') return notAllowed(path, 'POST');
			if (draining) return closing();
			inHand.add(res);
			res.once('close', () => inHand.delete(res));
			const stray = op === undefined ? undefined : strayQuery(req, op);
			if (stray !== undefined) return stray;
			const body = await bodyOf(req, limits.request_bytes, held, (bytes) => (holds += bytes));
			if ('refusal' in body) return body.refusal;
			if (op === undefined)
				return mcpAnswer(
					new Request('http://localhost/api/mcp', {
						method: 'POST',
						headers: Object.entries(req.headersDistinct).flatMap(([name, values]) =>
							(values ?? []).map((value): [string, string] => [name, value])
						),
						body: new Uint8Array(body.value),
						signal: gone.signal
					}),
					{
						name: options.site?.name ?? 'quillmark serve',
						version: options.version,
						tools,
						call: (tool, input) => performed(req, tool, input, true, gone.signal)
					}
				);
			const read = await inputOf(req, body.value);
			if ('refusal' in read) return read.refusal;
			return performed(req, op, read.value, accepts(req, 'application/json'), gone.signal);
		})().finally(() => (held.bytes -= holds));
		if (answer === undefined) return false;
		if (answer.status === 204) res.writeHead(204, extra).end();
		else write(res, answer, extra, head);
		// Whoever has a link's id can open its document.
		const said = path.startsWith(LINKS) ? LINKS : path;
		if (path !== '/healthz') logged(req, said, answer, started);
		return true;
	};
	return { route, drain };
}

function notAllowed(path: string, allow: string): Answer {
	return {
		...fail(405, 'method_not_allowed', `${path} takes ${allow}`),
		headers: { allow }
	};
}

/** One stdout line per request: when, from where, method, path, status and time, and a
 *  refusal's code. */
function logged(req: IncomingMessage, path: string, answer: Answer, started: number): void {
	const said = (answer.body as { error?: { code: string } } | undefined)?.error?.code;
	const code = said === undefined ? '' : ` ${said}`;
	console.log(
		`${new Date().toISOString()} ${req.socket.remoteAddress ?? '-'} ${req.method} ${path} ${answer.status} ${Math.round(performance.now() - started)}ms${code}`
	);
}

export interface RestOptions {
	quiver: string;
	limits: Limits;
	version: string;
	site?: Titled;
	links: boolean;
	mcp: boolean;
	/** A quill's load failure as text, for the refusal that names it. */
	describe: (err: unknown) => string;
	/** `--watch`'s: children start on the first request, one of them, and a failed reload after a
	 *  repack keeps the quills last loaded rather than stopping. */
	author: boolean;
	admit?: ApiOptions['admit'];
	headers?: ApiOptions['headers'];
}

/** How long a stop waits for its last refusals to be written. */
const FLUSH_MS = 1000;

/** The REST face over the quiver at `quiver`, every quill loaded first. */
export async function restRoutes(options: RestOptions): Promise<AppRoutes> {
	const { Engine } = await import('@quillmark/wasm');
	let catalog = await loadCatalog(options.quiver, options.describe, !options.author);
	const pool = new Pool({
		quiver: options.quiver,
		workers: options.author ? 1 : options.limits.workers,
		queue: options.author ? 2 : options.limits.queue,
		timeoutMs: options.limits.render_timeout_ms,
		recycleAfter: RECYCLE_AFTER,
		recycleRssMb: RECYCLE_RSS_MB,
		lazy: options.author
	});
	if (!options.author)
		await pool.whenReady().catch(async (err: unknown) => {
			await pool.close();
			throw err;
		});
	const { route, drain } = apiRoute({
		catalog: () => catalog,
		engine: new Engine(),
		pool,
		limits: options.limits,
		version: options.version,
		site: options.site,
		links: options.links,
		mcp: options.mcp,
		admit: options.admit,
		headers: options.headers
	});
	return {
		route,
		repacked: async () => {
			catalog = await loadCatalog(options.quiver, options.describe, !options.author);
			pool.recycle();
		},
		close: async () => {
			await drain(options.limits.render_timeout_ms);
			await pool.close();
			// What the pool refused as it closed is still being written.
			await drain(FLUSH_MS);
		}
	};
}
