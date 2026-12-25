/**
 * `serve`'s REST face as a client reaches it: the built bin serving a copy of the reference
 * quills, asked over HTTP. Every answer is held to its operation's output schema, or to the
 * failure's, which is what keeps the OpenAPI document true.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { get, request } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { init } from '@quillmark/wasm';
import { decode } from '../client/doclink.js';
import { FAILURE, OPERATIONS, operation } from '../src/serve/contract.js';
import { violations } from '../src/serve/schema.js';
import { serving, stopServers } from './helpers/bin.js';
import { scratch } from './helpers/collection.js';

/** The quill's blank form, asked for by name. */
const EMPTY = { quill: 'showcase', document: { fields: {} } };

const temp = scratch('quillmark-serve-api-');
let api: URL;
let tight: URL;
let guarded: URL;

/** The status of a GET to `path` asked by the name `host`, which fetch will not set. */
function statusFor(base: URL, path: string, host: string): Promise<number> {
	return new Promise((ok, no) =>
		get({ hostname: base.hostname, port: base.port, path, headers: { host } }, (res) => {
			res.resume();
			ok(res.statusCode!);
		}).on('error', no)
	);
}

/** A POST whose body of `size` bytes is sent in chunks with no length, as a stream uploads. */
function chunked(
	base: URL,
	path: string,
	size: number
): Promise<{ status: number; connection?: string; code?: string }> {
	return new Promise((ok, no) => {
		const req = request(
			{
				hostname: base.hostname,
				port: base.port,
				path: `/${path}`,
				method: 'POST',
				headers: { 'content-type': 'application/json' }
			},
			(res) => {
				let text = '';
				res.on('data', (chunk: Buffer) => (text += chunk.toString()));
				res.on('end', () =>
					ok({
						status: res.statusCode!,
						connection: res.headers.connection,
						code: (JSON.parse(text) as { error: { code: string } }).error.code
					})
				);
			}
		);
		req.on('error', no);
		for (let sent = 0; sent < size; sent += 512) req.write('x'.repeat(512));
		req.end();
	});
}

/** The conformance file's quill with a body that holds images, under `quills/`. */
async function pictured(root: string): Promise<void> {
	const at = join(root, 'quills', 'pictured', '0.1.0');
	await mkdir(at, { recursive: true });
	await writeFile(
		join(at, 'Quill.yaml'),
		'quill:\n  name: pictured\n  version: 0.1.0\n  backend: typst\n  description: A body that holds images\ntypst:\n  plate_file: plate.typ\nschema:\n  main:\n    body:\n      description: Prose and pictures\n'
	);
	await writeFile(
		join(at, 'plate.typ'),
		'#import "@local/quillmark-helper:0.2.0" as qm\n#qm.data.at("$body")\n'
	);
}

beforeAll(async () => {
	const source = await temp.collection();
	await pictured(source);
	const small = await temp.collection();
	await writeFile(
		join(small, 'app.yaml'),
		'limits: { workers: 1, request_bytes: 2048, document_bytes: 512, max_ppi: 72, render_timeout_ms: 1 }\n'
	);
	const strict = await temp.collection();
	await writeFile(
		join(strict, 'app.yaml'),
		'api: { mcp: true, cors_origins: [https://forms.example.org] }\nlimits: { workers: 1 }\n'
	);
	const served = await Promise.all([source, small, strict].map((at) => serving(['serve'], at)));
	[api, tight, guarded] = served.map(({ url }) => url) as [URL, URL, URL];
});

afterAll(async () => {
	stopServers();
	await temp.cleanup();
});

const post = (base: URL, path: string, body: unknown, accept?: string) =>
	fetch(new URL(path, base), {
		method: 'POST',
		headers: { 'content-type': 'application/json', ...(accept ? { accept } : {}) },
		body: JSON.stringify(body)
	});

/** The JSON of `res`, held to `name`'s output schema where it is a 200, else to the failure's. */
async function held(res: Response, name: (typeof OPERATIONS)[number]['name']) {
	const body = (await res.json()) as Record<string, unknown>;
	const schema = res.status === 200 ? operation(name).output : FAILURE;
	expect(violations(schema, body), JSON.stringify(body).slice(0, 400)).toEqual([]);
	return body;
}

const code = async (res: Response): Promise<string> =>
	((await held(res, 'render_document')) as { error: { code: string } }).error.code;

describe('serve /api', () => {
	it('lists the quills, drafts left out, each with its formats', async () => {
		const res = await fetch(new URL('api/quills', api));
		expect(res.status).toBe(200);
		const { quills } = (await held(res, 'list_quills')) as { quills: { name: string }[] };
		const names = quills.map((q) => q.name);
		expect(names).toContain('showcase');
		expect(names).not.toContain('usaf_memo');
	});

	it('describes one quill: its schema, its blank form and its example in both forms', async () => {
		const res = await fetch(new URL('api/quills/showcase', api));
		expect(res.status).toBe(200);
		const quill = (await held(res, 'get_quill')) as {
			ref: string;
			blank: { markdown: string };
			example?: unknown;
		};
		expect(quill.ref).toMatch(/^showcase@/);
		expect(quill.blank.markdown).toContain('$quill: showcase');
		expect(quill.example).toBeDefined();
		const missing = await fetch(new URL('api/quills/nope', api));
		expect(missing.status).toBe(404);
		await held(missing, 'get_quill');
	});

	it('validates a document, a verdict that fails still a 200', async () => {
		const good = await post(api, 'api/validate', {
			document: '~~~\n$quill: showcase\n~~~\n'
		});
		expect(good.status).toBe(200);
		const verdict = (await held(good, 'validate_document')) as {
			ok: boolean;
			pages: number;
		};
		expect(verdict.ok).toBe(true);
		expect(verdict.pages).toBeGreaterThan(0);

		const unparsed = await post(api, 'api/validate', { document: '~~~\n$quill: showcase\n' });
		expect(unparsed.status).toBe(200);
		const refused = (await held(unparsed, 'validate_document')) as {
			ok: boolean;
			diagnostics: unknown[];
		};
		expect(refused.ok).toBe(false);
		expect(refused.diagnostics.length).toBeGreaterThan(0);
	});

	it('renders a document as the bytes of one file, and every page as JSON when asked', async () => {
		const pdf = await post(api, 'api/render', { ...EMPTY });
		expect(pdf.status).toBe(200);
		expect(pdf.headers.get('content-type')).toBe('application/pdf');
		expect(pdf.headers.get('content-disposition')).toMatch(/filename="showcase-.*\.pdf"/);
		expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe('%PDF-');

		const pages = await post(api, 'api/render', { ...EMPTY, format: 'svg' }, 'application/json');
		const rendered = (await held(pages, 'render_document')) as {
			artifacts: { page?: number; bytes: string }[];
		};
		expect(rendered.artifacts.length).toBeGreaterThan(1);
		expect(rendered.artifacts.every((a) => a.page !== undefined && a.bytes !== '')).toBe(true);

		const one = await post(api, 'api/render', {
			...EMPTY,
			format: 'svg',
			pages: [0]
		});
		expect(one.headers.get('content-type')).toMatch(/svg/);
		const second = await post(
			api,
			'api/render',
			{ ...EMPTY, format: 'svg', pages: [1] },
			'application/json'
		);
		expect((await held(second, 'render_document')).artifacts).toMatchObject([{ page: 1 }]);
	});

	it('refuses a query key that only a Markdown body reads', async () => {
		const body = { quill: 'showcase', document: { fields: { nonesuch: 1 } } };
		const res = await post(api, 'api/render?strict=true', body);
		expect(res.status).toBe(400);
		expect(await code(res)).toBe('serve::invalid_request');
		expect((await post(api, 'api/render?trace=1', body)).status).toBe(200);
	});

	it('refuses a page selection in its own words, before the render where it can', async () => {
		for (const body of [
			{ ...EMPTY, format: 'svg', pages: [] },
			{ ...EMPTY, format: 'svg', pages: [9999] }
		]) {
			const res = await post(api, 'api/render', body);
			expect(res.status, JSON.stringify(body)).toBe(400);
			expect(await code(res)).toBe('serve::pages_invalid');
		}
	});

	it('takes a Markdown document as the body, with the rest in the query', async () => {
		const blank = (await (await fetch(new URL('api/quills/showcase', api))).json()) as {
			blank: { markdown: string };
		};
		const markdown = (path: string) =>
			fetch(new URL(path, api), {
				method: 'POST',
				headers: { 'content-type': 'text/markdown' },
				body: blank.blank.markdown
			});
		const svg = await markdown('api/render?format=svg&pages=0');
		expect(svg.status).toBe(200);
		expect(svg.headers.get('content-type')).toMatch(/svg/);
		const verdict = await markdown('api/validate');
		expect((await held(verdict, 'validate_document')).ref).toMatch(/^showcase@/);
	});

	it('makes a link the app opens the document from, at the address it was asked by', async () => {
		const document = '~~~\n$quill: showcase\nnonesuch: kept\n~~~\n\nFrom the API.\n';
		const res = await fetch(new URL('api/link', api), {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-forwarded-host': 'forms.example.org',
				'x-forwarded-proto': 'https'
			},
			body: JSON.stringify({ document, name: 'A draft' })
		});
		expect(res.status).toBe(200);
		const link = (await held(res, 'link_document')) as {
			url: string;
			fragment: string;
			diagnostics: { code?: string }[];
		};
		expect(link.url).toBe(`https://forms.example.org/${link.fragment}`);
		expect(link.diagnostics.map((d) => d.code)).toContain('validation::unknown_field');
		const hash = new URLSearchParams(link.fragment.slice(1));
		expect(hash.get('name')).toBe('A draft');
		const { Document } = await init();
		const opened = Document.fromStored(await decode(hash.get('doc')!, hash.get('id')!));
		const sent = Document.parse(document);
		try {
			expect(opened.toMarkdown()).toBe(sent.toMarkdown());
		} finally {
			opened.free();
			sent.free();
		}
	});

	it('takes a link wherever it takes a document, and refuses a damaged one', async () => {
		const markdown = '~~~\n$quill: showcase\n~~~\n\nFrom the API.\n';
		const { url } = (await held(
			await post(api, 'api/link', { document: markdown, name: 'A draft' }),
			'link_document'
		)) as { url: string };
		const both = (await held(
			await post(api, 'api/validate', { document: url }),
			'validate_document'
		)) as { document: { markdown: string } };
		expect(both.document.markdown).toContain('From the API.');
		expect((await post(api, 'api/render', { document: url })).status).toBe(200);

		const at = url.indexOf('doc=1.') + 12;
		const wrong = url.slice(0, at) + (url[at] === 'A' ? 'B' : 'A') + url.slice(at + 1);
		for (const document of [wrong, url.slice(0, at + 20)]) {
			const res = await post(api, 'api/validate', { document });
			expect(res.status).toBe(400);
			expect(await code(res)).toBe('serve::link_damaged');
		}
	});

	it('answers MCP where app.yaml turns it on: the operations but the render, by their own names', async () => {
		expect((await post(api, 'api/mcp', {})).status).toBe(404);
		for (const versionNegotiation of [{ mode: 'legacy' }, { mode: 'auto' }] as const) {
			const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation });
			await client.connect(new StreamableHTTPClientTransport(new URL('api/mcp', guarded)));
			const { tools } = await client.listTools();
			expect(tools.map(({ name, inputSchema }) => ({ name, inputSchema }))).toEqual(
				OPERATIONS.filter((o) => o.name !== 'render_document').map(({ name, input }) => ({
					name,
					inputSchema: input
				}))
			);
			const call = async (name: (typeof OPERATIONS)[number]['name'], args = {}) => {
				const { content, isError } = await client.callTool({ name, arguments: args });
				const [said] = content as { text: string }[];
				const body = JSON.parse(said!.text) as Record<string, unknown>;
				expect(violations(isError ? FAILURE : operation(name).output, body)).toEqual([]);
				return { body, isError };
			};
			await call('list_quills');
			await call('get_quill', { quill: 'showcase' });
			const { body: link } = await call('link_document', EMPTY);
			expect(new URL(link.url as string).origin).toBe(guarded.origin);
			const { body: verdict } = await call('validate_document', { document: link.url });
			expect(verdict.ok).toBe(true);
			expect((await call('validate_document', {})).isError).toBe(true);
			expect((await call('get_quill', { quill: 'nope' })).isError).toBe(true);
			await client.close();
		}
	});

	it('builds a link on no forwarded value that is not a host or a web scheme', async () => {
		for (const headers of [
			{ 'x-forwarded-proto': 'javascript' },
			{ 'x-forwarded-host': 'forms.example.org@elsewhere.example' },
			{ 'x-forwarded-host': 'elsewhere.example/x?' }
		] as Record<string, string>[]) {
			const res = await fetch(new URL('api/link', api), {
				method: 'POST',
				headers: { 'content-type': 'application/json', ...headers },
				body: JSON.stringify({ quill: 'showcase', document: { fields: {} } })
			});
			const { url } = (await held(res, 'link_document')) as { url: string };
			expect(new URL(url).origin, JSON.stringify(headers)).toBe(api.origin);
		}
	});

	it('refuses a document that draws a warning under strict, and passes it without', async () => {
		const document = '~~~\n$quill: showcase\nnonesuch: kept\n~~~\n';
		const loose = await post(api, 'api/render', { document });
		expect(loose.status).toBe(200);
		const strict = await post(api, 'api/render', { document, strict: true });
		expect(strict.status).toBe(422);
		const refused = (await held(strict, 'render_document')) as {
			error: { code: string };
			diagnostics: { code?: string }[];
		};
		expect(refused.error.code).toBe('serve::strict_refused');
		expect(refused.diagnostics.map((d) => d.code)).toContain('validation::unknown_field');
	});

	it('takes attachments as multipart file parts, and validates with them as it renders', async () => {
		const form = new FormData();
		form.set(
			'request',
			JSON.stringify({ document: '~~~\n$quill: pictured\n~~~\n\n![A photo](photo.png)\n' })
		);
		const asked = (path: string, with_: boolean) => {
			const body = new FormData();
			for (const [k, v] of form.entries()) body.set(k, v);
			if (with_) body.set('photo.png', new Blob(['text, not a PNG']), 'photo.png');
			return fetch(new URL(path, api), {
				method: 'POST',
				headers: { accept: 'application/json' },
				body
			});
		};
		for (const [path, op] of [
			['api/render', 'render_document'],
			['api/validate', 'validate_document']
		] as const) {
			const codes = async (with_: boolean) =>
				(
					(await held(await asked(path, with_), op)) as { diagnostics: { code: string }[] }
				).diagnostics.map((d) => d.code);
			expect(await codes(true), op).toContain('image::unsupported');
			expect(await codes(false), op).toContain('image::missing');
		}
	});

	it('refuses what does not fit, by status', async () => {
		for (const [body, status, said] of [
			[{ ...EMPTY, quill: 'nope' }, 404, 'serve::unknown_quill'],
			[{ quill: 'showcase' }, 400, 'serve::invalid_request'],
			[{ ...EMPTY, format: 'odt' }, 400, 'serve::invalid_request'],
			[{ document: { fields: {} } }, 400, 'serve::quill_unnamed'],
			[{ document: '~~~\n$quill: showcase\n' }, 422, 'serve::document_refused']
		] as const) {
			const res = await post(api, 'api/render', body);
			expect(res.status, JSON.stringify(body)).toBe(status);
			expect(await code(res)).toBe(said);
		}
		const wrong = await fetch(new URL('api/render', api));
		expect(wrong.status).toBe(405);
		expect(wrong.headers.get('allow')).toBe('POST');
		const malformed = await fetch(new URL('api/quills/%E0%A4%A', api));
		expect(malformed.status).toBe(400);
		expect(violations(FAILURE, await malformed.json())).toEqual([]);
		const form = await fetch(new URL('api/render', api), {
			method: 'POST',
			headers: { 'content-type': 'text/plain' },
			body: '{}'
		});
		expect(form.status).toBe(415);
	});

	it('refuses a request nested past any document, and answers on', async () => {
		const deep = `${'['.repeat(4000)}${']'.repeat(4000)}`;
		for (const body of [
			`{"quill":"showcase","document":{"fields":{"x":${deep}}}}`,
			`{"quill":"showcase","attachments":{"x":${deep}}}`,
			'{"quill":"showcase","attachments":null}',
			'{"quill":"showcase","attachments":{"x":[]}}'
		]) {
			const res = await fetch(new URL('api/render', api), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body
			});
			expect(res.status, body.slice(0, 60)).toBe(400);
			expect(await code(res)).toBe('serve::invalid_request');
		}
		expect((await post(api, 'api/render', { ...EMPTY })).status).toBe(200);
	});

	it('holds a request to the limits app.yaml sets', async () => {
		const big = await post(tight, 'api/render', { document: 'x'.repeat(4096) });
		expect(big.status).toBe(413);
		expect(await code(big)).toBe('serve::request_too_large');
		const long = await post(tight, 'api/render', { document: 'x'.repeat(1024) });
		expect(await code(long)).toBe('serve::document_too_large');
		expect(await chunked(tight, 'api/render', 4096)).toMatchObject({
			status: 413,
			connection: 'close',
			code: 'serve::request_too_large'
		});
		const sharp = await post(tight, 'api/render', { ...EMPTY, format: 'png', ppi: 300 });
		expect(sharp.status).toBe(400);
		// A 1 ms budget no render meets: the child is killed and replaced.
		const slow = await post(tight, 'api/render', { ...EMPTY });
		expect(slow.status).toBe(504);
		await held(slow, 'render_document');
	});

	it('reads a body spelled as an answer as the request it is', async () => {
		for (const body of [
			{ status: 200, body: 'mine' },
			{ status: 200, bytes: { mimeType: 'text/html', data: '<p>mine</p>', filename: 'a.html' } }
		])
			expect((await post(api, 'api/validate', body)).status).toBe(400);
	});

	it('refuses a body past what the requests in hand may hold, until one is let go', async () => {
		const holding = () => {
			const req = request(new URL('api/validate', tight), {
				method: 'POST',
				headers: { 'content-type': 'application/json' }
			});
			req.on('error', () => {});
			req.write('x'.repeat(2000));
			return req;
		};
		const holders = Array.from({ length: 2 }, holding);
		const status = async () =>
			(await post(tight, 'api/validate', { document: 'x'.repeat(400), nonesuch: 1 })).status;
		const until = async (wanted: number) => {
			let last;
			for (let i = 0; i < 100 && last !== wanted; i++) {
				last = await status();
				if (last !== wanted) await new Promise((ok) => setTimeout(ok, 20));
			}
			return last;
		};
		expect(await until(503)).toBe(503);
		for (const req of holders) req.destroy();
		expect(await until(400)).toBe(400);
	});

	it('answers pages from its own origin and the listed ones, and refuses the rest', async () => {
		const own = await fetch(new URL('/api/quills', api), { headers: { origin: api.origin } });
		expect(own.status).toBe(200);
		expect(own.headers.get('access-control-allow-origin')).toBeNull();

		const foreign = await fetch(new URL('/api/quills', api), {
			headers: { origin: 'https://elsewhere.example' }
		});
		expect(foreign.status).toBe(403);
		expect(violations(FAILURE, await foreign.json())).toEqual([]);

		const preflight = await fetch(new URL('/api/render', guarded), {
			method: 'OPTIONS',
			headers: { origin: 'https://forms.example.org', 'access-control-request-method': 'POST' }
		});
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get('access-control-allow-origin')).toBe('https://forms.example.org');
		expect(preflight.headers.get('access-control-allow-methods')).toContain('POST');
		expect(preflight.headers.get('access-control-expose-headers')).toContain(
			'x-quillmark-warnings'
		);
	});

	it('publishes the operations as OpenAPI, and its health', async () => {
		const doc = (await (await fetch(new URL('api/openapi.json', api))).json()) as {
			openapi: string;
			paths: Record<string, Record<string, { operationId: string }>>;
		};
		expect(doc.openapi).toBe('3.1.0');
		const ids = Object.values(doc.paths)
			.flatMap((p) => Object.values(p).map((o) => o.operationId))
			.filter((id) => id !== 'health');
		expect(ids.sort()).toEqual(OPERATIONS.map((o) => o.name).sort());
		const health = (await (await fetch(new URL('healthz', api))).json()) as {
			ok: boolean;
			workers: { ready: number };
		};
		expect(health.ok).toBe(true);
		expect(health.workers.ready).toBeGreaterThan(0);
		expect(await statusFor(api, '/healthz', '10.1.2.3')).toBe(200);
		expect(await statusFor(api, '/api/quills', '10.1.2.3')).toBe(403);
	});
});
