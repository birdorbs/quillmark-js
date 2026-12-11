/**
 * The REST face: `/api` read off the operations table, and `/healthz`. The main process
 * answers `list_quills` and `get_quill` from the quills it loaded at start and never parses a
 * request's document; `validate_document` and `render_document` go to the pool.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Engine, Quill } from '@quillmark/wasm';
import { MAX_ATTACHMENTS, RECYCLE_AFTER, RECYCLE_RSS_MB, type Limits } from '../app/config.js';
import type { AppRoutes } from './app.js';
import { loadCatalog, type Catalog } from './catalog.js';
import { OPERATIONS, openapi, operation, type Operation } from './contract.js';
import { fail, type Answer } from './operations.js';
import { Pool } from './pool.js';
import { violations } from './schema.js';

export interface ApiOptions {
	catalog: () => Catalog;
	engine: Engine;
	pool: Pool;
	limits: Limits;
	version: string;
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
				'content-disposition': `attachment; filename="${answer.bytes.filename}"`,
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

/**
 * The body, refused past `limit` before it is all read. The refusal closes the connection rather
 * than the socket, so the client reads the 413 before the rest of its upload is dropped.
 */
function bodyOf(req: IncomingMessage, limit: number): Promise<Buffer | Answer> {
	const tooLarge = (): Answer => ({
		...fail(
			413,
			'request_too_large',
			`the request is over its ${limit}-byte limit`,
			'Send attachments as multipart file parts, or raise limits.request_bytes in app.yaml.'
		),
		headers: { connection: 'close' }
	});
	const said = Number(req.headers['content-length']);
	if (Number.isFinite(said) && said > limit) return Promise.resolve(tooLarge());
	return new Promise((done, failed) => {
		const chunks: Buffer[] = [];
		let size = 0;
		const onData = (chunk: Buffer) => {
			size += chunk.length;
			if (size <= limit) return void chunks.push(chunk);
			req.off('data', onData);
			req.off('end', onEnd);
			req.pause();
			done(tooLarge());
		};
		const onEnd = () => done(Buffer.concat(chunks));
		req.on('data', onData);
		req.on('end', onEnd);
		req.on('error', failed);
	});
}

/** A POST's input: JSON, or multipart with a `request` part and one file part per
 *  attachment key. */
async function inputOf(req: IncomingMessage, body: Buffer): Promise<unknown | Answer> {
	const type = (req.headers['content-type'] ?? '').toLowerCase();
	if (type.startsWith('multipart/form-data')) {
		let form: FormData;
		try {
			form = await new Request('http://localhost/', {
				method: 'POST',
				headers: { 'content-type': req.headers['content-type']! },
				body: new Uint8Array(body)
			}).formData();
		} catch {
			return fail(400, 'bad_multipart', 'the multipart body does not parse');
		}
		const head = form.get('request');
		if (typeof head !== 'string')
			return fail(400, 'bad_multipart', 'a multipart request carries its JSON in a `request` part');
		let input: Record<string, unknown>;
		try {
			input = JSON.parse(head) as Record<string, unknown>;
		} catch {
			return fail(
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
		return Object.keys(files).length === 0 ? input : { ...input, attachments: files };
	}
	if (type !== '' && !type.startsWith('application/json'))
		return fail(415, 'unsupported_type', 'send application/json or multipart/form-data');
	try {
		return JSON.parse(body.toString('utf8')) as unknown;
	} catch {
		return fail(
			400,
			'bad_json',
			'the body is not JSON',
			'Send one JSON object; `GET /api/openapi.json` describes each.'
		);
	}
}

const isAnswer = (value: unknown): value is Answer =>
	typeof value === 'object' &&
	value !== null &&
	'status' in value &&
	('body' in value || 'bytes' in value);

/** The input held to its operation's schema, attachments' bytes aside. */
function refused(op: Operation, input: unknown): Answer | undefined {
	const held =
		typeof input === 'object' && input !== null && 'attachments' in input
			? {
					...input,
					attachments: Object.fromEntries(
						Object.entries((input as { attachments: Record<string, unknown> }).attachments).map(
							([k, v]) => [k, typeof v === 'string' ? v : '']
						)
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

/** What `list_quills` answers, newest version of each name first. */
async function listed(engine: Engine, catalog: Catalog): Promise<Answer> {
	const quills = [];
	for (const name of catalog.quiver.quillNames()) {
		const versions = catalog.quiver
			.versionsOf(name)
			.filter((v) => catalog.quills.has(`${name}@${v}`));
		const newest = catalog.quills.get(`${name}@${versions[0]}`);
		if (newest === undefined) continue;
		quills.push({
			name,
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
			'A reference is `name`, `name@1.2` or `name@1.2.3`.'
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
			'`GET /api/quills` lists the quills served.'
		);
	const example = both(quill, () => quill.exampleDocument());
	return {
		status: 200,
		body: {
			ok: true,
			ref,
			description: quill.metadata.description,
			backend: quill.backendId,
			formats: await engine.supportedFormats(quill),
			schema: quill.authoringSchema,
			blank: both(quill, () => quill.seedDocument()),
			...(example === undefined ? {} : { example })
		}
	};
}

const accepts = (req: IncomingMessage, type: string): boolean =>
	(req.headers.accept ?? '').toLowerCase().includes(type);

/** The route `serve` answers ahead of its files: true where it answered. */
export function apiRoute(options: ApiOptions) {
	const { pool, limits, engine } = options;
	const posts = new Map(OPERATIONS.filter((o) => o.method === 'POST').map((o) => [o.path, o]));
	const isGet = (path: string) =>
		path === '/api/openapi.json' || path === '/api/quills' || path.startsWith('/api/quills/');
	return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
		const started = performance.now();
		const path = new URL(req.url ?? '/', 'http://localhost').pathname;
		const head = req.method === 'HEAD';
		const method = head ? 'GET' : req.method;
		const extra = path === '/healthz' ? {} : (options.headers?.(req) ?? {});
		const answer = await (async (): Promise<Answer | undefined> => {
			if (path === '/healthz') {
				if (method !== 'GET') return notAllowed(path, 'GET, HEAD');
				const ready = pool.ready;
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
				if (path === '/api/openapi.json') return { status: 200, body: openapi(options.version) };
				if (path === '/api/quills') return listed(engine, options.catalog());
				let ref: string;
				try {
					ref = decodeURIComponent(path.slice('/api/quills/'.length));
				} catch {
					return fail(400, 'invalid_request', `${path} is not a well-formed address`);
				}
				return described(engine, options.catalog(), ref);
			}
			const op = posts.get(path);
			if (op === undefined)
				return fail(
					404,
					'not_found',
					`no route ${req.method} ${path}`,
					'`GET /api/openapi.json` lists the routes.'
				);
			if (method !== 'POST') return notAllowed(path, 'POST');
			const body = await bodyOf(req, limits.request_bytes);
			if (isAnswer(body)) return body;
			const input = await inputOf(req, body);
			if (isAnswer(input)) return input;
			const wrong = refused(op, input);
			if (wrong !== undefined) return wrong;
			const over = overLimits(limits, input as Record<string, unknown>);
			if (over !== undefined) return over;
			return pool.run(
				op.name as 'validate_document' | 'render_document',
				input,
				accepts(req, 'application/json')
			);
		})();
		if (answer === undefined) return false;
		if (answer.status === 204) res.writeHead(204, extra).end();
		else write(res, answer, extra, head);
		if (path !== '/healthz') logged(req, path, answer, started);
		return true;
	};
}

function notAllowed(path: string, allow: string): Answer {
	return {
		...fail(405, 'method_not_allowed', `${path} takes ${allow}`),
		headers: { allow }
	};
}

/** One stdout line per request: method, path, status and time, and a refusal's code. */
function logged(req: IncomingMessage, path: string, answer: Answer, started: number): void {
	const code =
		answer.status >= 400 ? ` ${(answer.body as { error?: { code: string } })?.error?.code}` : '';
	console.log(
		`${req.method} ${path} ${answer.status} ${Math.round(performance.now() - started)}ms${code}`
	);
}

export interface RestOptions {
	quiver: string;
	limits: Limits;
	version: string;
	/** A quill's load failure as text, for the refusal that names it. */
	describe: (err: unknown) => string;
	/** Studio's: children start on the first request, one of them, and a failed reload after a
	 *  repack keeps the quills last loaded rather than stopping. */
	author: boolean;
	admit?: ApiOptions['admit'];
	headers?: ApiOptions['headers'];
}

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
	if (!options.author) await pool.whenReady();
	return {
		route: apiRoute({
			catalog: () => catalog,
			engine: new Engine(),
			pool,
			limits: options.limits,
			version: options.version,
			admit: options.admit,
			headers: options.headers
		}),
		repacked: async () => {
			catalog = await loadCatalog(options.quiver, options.describe, !options.author);
			pool.recycle();
		},
		close: () => pool.close()
	};
}
