/**
 * `serve`'s REST face as a client reaches it: the built bin serving a copy of the reference
 * quills, asked over HTTP. Every answer is held to its operation's output schema, or to the
 * failure's, which is what keeps the OpenAPI document true.
 *
 * It runs against `dist/`, since the pool forks the compiled worker.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { get } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAILURE, OPERATIONS, operation } from '../src/serve/contract.js';
import { violations } from '../src/serve/schema.js';
import { scratch } from './helpers/collection.js';

const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));
/** A pack, a pool of render builds and the first render. */
const START_MS = 120_000;

const temp = scratch('quillmark-serve-api-');
const children: ChildProcess[] = [];
let api: URL;
let tight: URL;
let guarded: URL;

/** `serve` started in `cwd`, and the address it prints. */
function serving(cwd: string): Promise<URL> {
	const child = spawn(process.execPath, [BIN, 'serve', '-p', '0'], {
		cwd,
		stdio: ['ignore', 'pipe', 'pipe']
	});
	children.push(child);
	return new Promise<URL>((ok, no) => {
		let out = '';
		const timer = setTimeout(() => no(new Error(`no address in: ${out}`)), START_MS);
		child.stdout.on('data', (chunk: Buffer) => {
			out += chunk.toString();
			const match = /http:\/\/\S+/.exec(out);
			if (match) {
				clearTimeout(timer);
				ok(new URL(match[0]));
			}
		});
		child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
		child.on('exit', (code) => no(new Error(`exited ${code}: ${out}`)));
	});
}

/** The status of a GET to `path` asked by the name `host`, which fetch will not set. */
function statusFor(base: URL, path: string, host: string): Promise<number> {
	return new Promise((ok, no) =>
		get({ hostname: base.hostname, port: base.port, path, headers: { host } }, (res) => {
			res.resume();
			ok(res.statusCode!);
		}).on('error', no)
	);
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
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);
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
		'api: { cors_origins: [https://forms.example.org] }\nlimits: { workers: 1, requests_per_minute: 3 }\n'
	);
	[api, tight, guarded] = await Promise.all([serving(source), serving(small), serving(strict)]);
}, START_MS);

afterAll(async () => {
	for (const child of children) child.kill('SIGTERM');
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

	it('validates a document, a verdict that fails still a 200, and echoes it canonical', async () => {
		const good = await post(api, 'api/validate', {
			document: '~~~\n$quill: showcase\n~~~\n'
		});
		expect(good.status).toBe(200);
		const verdict = (await held(good, 'validate_document')) as {
			ok: boolean;
			document: { markdown: string; document: unknown };
		};
		expect(verdict.ok).toBe(true);

		// The authoring form, which names no quill of its own.
		const again = await post(api, 'api/validate', {
			document: verdict.document.document,
			quill: 'showcase'
		});
		expect(((await held(again, 'validate_document')) as { ok: boolean }).ok).toBe(true);

		const unparsed = await post(api, 'api/validate', { document: '~~~\n$quill: showcase\n' });
		expect(unparsed.status).toBe(200);
		const refused = (await held(unparsed, 'validate_document')) as {
			ok: boolean;
			diagnostics: unknown[];
		};
		expect(refused.ok).toBe(false);
		expect(refused.diagnostics.length).toBeGreaterThan(0);
	});

	it('renders the example as the bytes of one file, and every page as JSON when asked', async () => {
		const pdf = await post(api, 'api/render', { quill: 'showcase' });
		expect(pdf.status).toBe(200);
		expect(pdf.headers.get('content-type')).toBe('application/pdf');
		expect(pdf.headers.get('content-disposition')).toMatch(/filename="showcase-.*\.pdf"/);
		expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe('%PDF-');

		const pages = await post(
			api,
			'api/render',
			{ quill: 'showcase', blank: true, format: 'svg' },
			'application/json'
		);
		const rendered = (await held(pages, 'render_document')) as {
			artifacts: { page?: number; bytes: string }[];
		};
		expect(rendered.artifacts.length).toBeGreaterThan(1);
		expect(rendered.artifacts.every((a) => a.page !== undefined && a.bytes !== '')).toBe(true);

		const many = await post(api, 'api/render', { quill: 'showcase', format: 'svg' });
		expect(many.status).toBe(400);
		expect(((await held(many, 'render_document')) as { error: { code: string } }).error.code).toBe(
			'serve::many_artifacts'
		);
		const one = await post(api, 'api/render', { quill: 'showcase', format: 'svg', pages: [0] });
		expect(one.headers.get('content-type')).toMatch(/svg/);
	}, 60_000);

	it('takes attachments as multipart file parts', async () => {
		const form = new FormData();
		form.set(
			'request',
			JSON.stringify({ document: '~~~\n$quill: pictured\n~~~\n\n![A photo](photo.png)\n' })
		);
		const asked = (with_: boolean) => {
			const body = new FormData();
			for (const [k, v] of form.entries()) body.set(k, v);
			if (with_) body.set('photo.png', new Blob(['text, not a PNG']), 'photo.png');
			return fetch(new URL('api/render', api), {
				method: 'POST',
				headers: { accept: 'application/json' },
				body
			});
		};
		const codes = async (res: Response) =>
			((await held(res, 'render_document')) as { diagnostics: { code: string }[] }).diagnostics.map(
				(d) => d.code
			);
		expect(await codes(await asked(true))).toContain('image::unsupported');
		expect(await codes(await asked(false))).toContain('image::missing');
	}, 60_000);

	it('refuses what does not fit, by status', async () => {
		for (const [body, status, code] of [
			[{ quill: 'nope' }, 404, 'serve::unknown_quill'],
			[{ quill: 'showcase', nonesuch: 1 }, 400, 'serve::invalid_request'],
			[{ quill: 'showcase', format: 'odt' }, 400, 'serve::invalid_request'],
			[{ document: { fields: {} } }, 400, 'serve::quill_unnamed'],
			[{ document: '~~~\n$quill: showcase\n' }, 422, 'serve::document_refused']
		] as const) {
			const res = await post(api, 'api/render', body);
			expect(res.status, JSON.stringify(body)).toBe(status);
			const failed = (await held(res, 'render_document')) as { error: { code: string } };
			expect(failed.error.code).toBe(code);
		}
		expect((await fetch(new URL('api/render', api))).status).toBe(405);
		expect((await fetch(new URL('api/nonesuch', api))).status).toBe(404);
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

	it('holds a request to the limits app.yaml sets', async () => {
		const big = await post(tight, 'api/render', { document: 'x'.repeat(4096) });
		expect(big.status).toBe(413);
		expect(((await held(big, 'render_document')) as { error: { code: string } }).error.code).toBe(
			'serve::request_too_large'
		);
		const long = await post(tight, 'api/render', { document: 'x'.repeat(1024) });
		expect(((await held(long, 'render_document')) as { error: { code: string } }).error.code).toBe(
			'serve::document_too_large'
		);
		const sharp = await post(tight, 'api/render', { quill: 'showcase', format: 'png', ppi: 300 });
		expect(sharp.status).toBe(400);
		// A 1 ms budget no render meets: the child is killed and replaced.
		const slow = await post(tight, 'api/render', { quill: 'showcase' });
		expect(slow.status).toBe(504);
		await held(slow, 'render_document');
	}, 60_000);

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
	});

	it('limits the requests one address makes a minute', async () => {
		const statuses: number[] = [];
		let last: Response | undefined;
		for (let i = 0; i < 4; i++) {
			last = await fetch(new URL('/api/quills', guarded));
			statuses.push(last.status);
		}
		expect(statuses).toEqual([200, 200, 200, 429]);
		expect(Number(last!.headers.get('retry-after'))).toBeGreaterThan(0);
		const body = (await last!.json()) as { error: { code: string } };
		expect(body.error.code).toBe('serve::rate_limited');
	});

	it('publishes the operations as OpenAPI, and its health', async () => {
		const doc = (await (await fetch(new URL('api/openapi.json', api))).json()) as {
			openapi: string;
			paths: Record<string, Record<string, { operationId: string }>>;
		};
		expect(doc.openapi).toBe('3.1.0');
		const ids = Object.values(doc.paths).flatMap((p) => Object.values(p).map((o) => o.operationId));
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
