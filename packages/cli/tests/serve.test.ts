/**
 * The static server, at the two points a general-purpose one gets wrong for this: the
 * content type `.wasm` must carry, and the paths that must not resolve. Both are why
 * this server is written rather than borrowed. Beside them, the two things its callers
 * add: roots composed under one prefix, and a deploy's cache rules for `preview`.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import {
	EVENTS_HEADER,
	EVENTS_PATH,
	EventStream,
	createStaticServer,
	LOCAL_HOSTS,
	fileFor,
	listen,
	type Mount,
	type ServeOptions
} from '../src/serve/static.js';
import { within } from '../src/quill/paths.js';
import { scratch } from './helpers/collection.js';

const temp = scratch('quillmark-serve-');
const servers: Server[] = [];

afterEach(async () => {
	for (const server of servers.splice(0)) {
		server.closeAllConnections();
		await new Promise((ok) => server.close(ok));
	}
	await temp.cleanup();
});

/** A client root and a quiver root, mounted the way `quillmark serve` mounts them. */
async function serveFixture(options?: ServeOptions): Promise<string> {
	const client = await temp.dir();
	const quiver = await temp.dir();
	await writeFile(join(client, 'index.html'), '<!doctype html>');
	await mkdir(join(client, 'assets'), { recursive: true });
	await writeFile(join(client, 'assets', 'wasm_bg.wasm'), Buffer.from([0, 0x61, 0x73, 0x6d]));
	await writeFile(join(client, 'assets', 'index.js'), '// client');
	await writeFile(join(quiver, 'quiver.json'), '{"format":1,"name":"q","quills":[]}');

	const mounts: Mount[] = [
		{ prefix: '/quiver', root: quiver },
		{ prefix: '', root: client }
	];
	const server = createStaticServer(mounts, options);
	servers.push(server);
	return `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}`;
}

describe('serving', () => {
	it('serves .wasm as application/wasm', async () => {
		// wasm-bindgen's web target instantiates by streaming, and
		// `WebAssembly.instantiateStreaming` refuses a response of any other type.
		const base = await serveFixture();
		const res = await fetch(`${base}/assets/wasm_bg.wasm`);
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('application/wasm');
	});

	it('serves the quiver mount ahead of the client', async () => {
		// The longest prefix wins, so `/quiver/…` reaches the pack rather than resolving
		// to a missing file under the client.
		const base = await serveFixture();
		const res = await fetch(`${base}/quiver/quiver.json`);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ format: 1 });
		// An author repacks under this server; an answer from a cache would be an answer
		// about the previous generation.
		expect(res.headers.get('cache-control')).toBe('no-store');
	});

	it('404s a missing asset rather than falling back to the page', async () => {
		// One screen, no router: a missing asset that answered with `index.html` would
		// surface as a parse error somewhere else entirely.
		const base = await serveFixture();
		expect((await fetch(`${base}/assets/nope.js`)).status).toBe(404);
	});

	it('refuses a method it does not serve', async () => {
		const base = await serveFixture();
		expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405);
	});
});

/** GET `/` of the server at `base`, asked for under `host`. */
function getAs(
	base: string,
	host: string
): Promise<{ status: number; body: string; headers: IncomingHttpHeaders }> {
	return new Promise((ok, no) => {
		const req = request(base, { headers: { host } }, (res) => {
			let body = '';
			res.setEncoding('utf8');
			res.on('data', (chunk: string) => (body += chunk));
			res.on('end', () => ok({ status: res.statusCode ?? 0, body, headers: res.headers }));
		});
		req.on('error', no);
		req.end();
	});
}

describe('the name a request asks by', () => {
	// A page on another site reaches a loopback port under a name of its own, by DNS, and
	// the browser then reads the answer as that site's.
	it('answers the loopback names and refuses any other, naming the flag that admits it', async () => {
		const base = await serveFixture();
		for (const name of LOCAL_HOSTS)
			expect((await getAs(base, `${name}:5174`)).status, name).toBe(200);

		const refused = await getAs(base, 'Dev.Example:5174');
		expect(refused.status).toBe(403);
		expect(refused.body).toContain('--allow-host dev.example');
		expect(refused.body).not.toContain('<!doctype html>');
	});

	it('answers a name it was given', async () => {
		const base = await serveFixture({ allowHosts: ['dev.example'] });
		expect((await getAs(base, 'dev.example')).status).toBe(200);
		expect((await getAs(base, 'other.example')).status).toBe(403);
	});

	it('says back no name that is not spelled as one', async () => {
		const base = await serveFixture();
		const refused = await getAs(base, '<script>');
		expect(refused.status).toBe(403);
		expect(refused.body).not.toContain('<script>');
	});
});

describe('the event stream', () => {
	it('names the stream on the page and pushes each event to it', async () => {
		const events = new EventStream();
		const base = await serveFixture({ events });
		const at = (await fetch(`${base}/`, { method: 'HEAD' })).headers.get(EVENTS_HEADER);
		expect(at).not.toBeNull();

		const res = await fetch(new URL(at!, `${base}/`));
		expect(res.headers.get('content-type')).toMatch(/^text\/event-stream/);
		const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
		// The opening comment arrives on connect, so the stream is attached before the send.
		await reader.read();
		events.send('repacked');
		let said = '';
		while (!said.includes('\n\n')) said += (await reader.read()).value ?? '';
		expect(said).toBe('event: repacked\ndata: repacked\n\n');
		await reader.cancel();
	});

	it('is absent from a server given none', async () => {
		// `preview`, which stands in for a static host: a client reading this page finds no
		// stream to ask for.
		const base = await serveFixture();
		expect((await fetch(`${base}/`, { method: 'HEAD' })).headers.get(EVENTS_HEADER)).toBeNull();
		expect((await fetch(`${base}${EVENTS_PATH}`)).status).toBe(404);
	});
});

describe("a host's cache rules", () => {
	it('serves the bundle immutable and revalidates everything else', async () => {
		// The four rules a deploy's host owes it, two of which are headers: what `preview`
		// answers is what the host will.
		const base = await serveFixture({ caching: 'host' });
		const asset = await fetch(`${base}/assets/index.js`);
		expect(asset.headers.get('cache-control')).toContain('immutable');
		for (const path of ['/', '/quiver/quiver.json'])
			expect((await fetch(`${base}${path}`)).headers.get('cache-control')).toBe('no-cache');
	});
});

describe('the headers every answer carries', () => {
	it('forbids sniffing and keeps the address to the site, on a file, a miss and a refusal', async () => {
		const base = await serveFixture();
		const answers = [
			await fetch(`${base}/`),
			await fetch(`${base}/assets/missing.js`),
			await getAs(base, 'elsewhere.example')
		];
		expect(answers.map((r) => r.status)).toEqual([200, 404, 403]);
		for (const { headers } of answers) {
			const get = (key: string) => (headers instanceof Headers ? headers.get(key) : headers[key]);
			expect(get('x-content-type-options')).toBe('nosniff');
			expect(get('referrer-policy')).toBe('same-origin');
		}
	});
});

describe('compression', () => {
	it('answers the bundle in the coding the request admits, brotli first', async () => {
		// The engine is the bulk of a first visit, and a static host would compress it.
		const base = await serveFixture({ caching: 'host' });
		const plain = await (
			await fetch(`${base}/assets/index.js`, { headers: { 'accept-encoding': 'identity' } })
		).text();
		const get = (accept: string) =>
			new Promise<{ coding?: string; vary?: string; body: Buffer }>((ok, no) => {
				const req = request(
					`${base}/assets/index.js`,
					{ headers: { 'accept-encoding': accept } },
					(res) => {
						const chunks: Buffer[] = [];
						res.on('data', (chunk: Buffer) => chunks.push(chunk));
						res.on('end', () =>
							ok({
								coding: res.headers['content-encoding'],
								vary: res.headers.vary,
								body: Buffer.concat(chunks)
							})
						);
					}
				);
				req.on('error', no);
				req.end();
			});

		const br = await get('gzip, deflate, br');
		expect(br.coding).toBe('br');
		expect(br.vary).toBe('accept-encoding');
		expect(brotliDecompressSync(br.body).toString()).toBe(plain);

		const gz = await get('gzip');
		expect(gz.coding).toBe('gzip');
		expect(gunzipSync(gz.body).toString()).toBe(plain);

		const none = await get('br;q=0, gzip;q=0');
		expect(none.coding).toBeUndefined();
		expect(none.body.toString()).toBe(plain);
	});

	it('leaves everything outside the bundle as it is', async () => {
		// Only the hash-named bundle cannot change under its name, so only it is kept compressed.
		const base = await serveFixture({ caching: 'host' });
		for (const path of ['/', '/quiver/quiver.json']) {
			const res = await fetch(`${base}${path}`, { headers: { 'accept-encoding': 'br, gzip' } });
			expect(res.headers.get('content-encoding')).toBeNull();
		}
	});
});

describe('the escape refusal', () => {
	// Checked on the resolved path, so every spelling of the same escape collapses into
	// one answer rather than each needing to be anticipated.
	it('refuses paths that leave their mount', async () => {
		const client = await temp.dir();
		const quiver = await temp.dir();
		await writeFile(join(client, 'index.html'), '<!doctype html>');
		const mounts: Mount[] = [
			{ prefix: '/quiver', root: quiver },
			{ prefix: '', root: client }
		];

		for (const url of [
			'/../../../../etc/passwd',
			'/quiver/../../etc/passwd',
			'/%2e%2e%2f%2e%2e%2fetc%2fpasswd',
			'/quiver/%2e%2e/%2e%2e/etc/passwd',
			'/....//....//etc/passwd'
		])
			expect(fileFor(mounts, url), url).toBeNull();
	});

	it('refuses a malformed escape and a NUL', async () => {
		const client = await temp.dir();
		const mounts: Mount[] = [{ prefix: '', root: client }];
		expect(fileFor(mounts, '/%ZZ')).toBeNull();
		expect(fileFor(mounts, '/x%00.js')).toBeNull();
	});

	it('holds a path to its root by whole names, not by how it starts', () => {
		expect(within('/c/out', '/c/out')).toBe(true);
		expect(within('/c/out', '/c/quills/memo/1.0.0/Quill.yaml')).toBe(false);
		// A sibling whose name merely starts the same is outside it.
		expect(within('/c/out', '/c/outside/x')).toBe(false);
		// A name that merely starts with two dots is inside; the parent is not.
		expect(within('/c/out', '/c/out/..name')).toBe(true);
		expect(within('/c/out', '/c')).toBe(false);
	});

	it('a directory is not a file', async () => {
		const client = await temp.dir();
		await mkdir(join(client, 'assets'), { recursive: true });
		expect(fileFor([{ prefix: '', root: client }], '/assets')).toBeNull();
	});
});
