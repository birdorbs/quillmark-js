/**
 * The server `studio` and `serve` answer through. It composes its roots (the client and the
 * packed quiver) and reads them per request, so a repack needs no word to it; a loop's server
 * adds a stream that tells an open page one landed, and `serve` a route ahead of the files.
 *
 * Written rather than borrowed because `.wasm` must be served as `application/wasm` and a
 * path escaping its root must be refused.
 */

import { createReadStream, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { within } from '../quill/paths.js';

/**
 * What the roots hold: the client `vite build` emits and a packed quiver's `quiver.json`
 * and `.quill` bundles. Anything unlisted is `application/octet-stream`.
 *
 * `.wasm` is load-bearing: `WebAssembly.instantiateStreaming` refuses any other type.
 */
const TYPES: Record<string, string> = {
	'.css': 'text/css; charset=utf-8',
	'.html': 'text/html; charset=utf-8',
	'.gif': 'image/gif',
	'.ico': 'image/x-icon',
	'.jpeg': 'image/jpeg',
	'.jpg': 'image/jpeg',
	'.js': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.otf': 'font/otf',
	'.png': 'image/png',
	'.quill': 'application/vnd.quillmark.quill+zip',
	'.svg': 'image/svg+xml',
	'.ttf': 'font/ttf',
	'.wasm': 'application/wasm',
	'.webp': 'image/webp',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2'
};

/**
 * What a compressed answer shrinks. A `.quill` is a zip, and an image or a `woff2` is
 * compressed already.
 */
const COMPRESSIBLE = new Set(['.css', '.html', '.js', '.json', '.otf', '.svg', '.ttf', '.wasm']);

type Coding = 'br' | 'gzip';

const CODERS: Record<Coding, (bytes: Buffer) => Promise<Buffer>> = {
	// Quality 6 takes the 32 MB engine to 9.3 MB in under a second; 11 saves another few
	// percent at a minute of the first visitor's wait.
	br: (bytes) =>
		promisify(brotliCompress)(bytes, {
			params: {
				[constants.BROTLI_PARAM_QUALITY]: 6,
				[constants.BROTLI_PARAM_SIZE_HINT]: bytes.length
			}
		}),
	gzip: (bytes) => promisify(gzip)(bytes, { level: 6 })
};

/** The coding `accept-encoding` admits, brotli before gzip; none where it admits neither. */
export function codingFor(accept: string | undefined): Coding | undefined {
	const admitted = new Set(
		(accept ?? '')
			.toLowerCase()
			.split(',')
			.map((part) => part.trim().split(';'))
			.filter(([, q]) => q === undefined || Number(q.trim().replace(/^q=/, '')) > 0)
			.map(([token]) => token!.trim())
	);
	if (admitted.has('br')) return 'br';
	if (admitted.has('gzip')) return 'gzip';
	return undefined;
}

export interface Mount {
	/** URL prefix, leading slash and no trailing one. `''` is the root mount. */
	prefix: string;
	root: string;
}

/**
 * What a response says about caching. `none` is the loop: an author repacks under it, and a
 * cache would answer about the last generation. `host` is the four rules a deploy's host
 * owes it (INVARIANTS §"The deploy layout"), so a built deploy served locally caches as the host will.
 */
type Caching = 'none' | 'host';

export interface ServeOptions {
	caching?: Caching;
	/** Hostnames answered beside `LOCAL_HOSTS`: the name a forwarded port or a proxy reaches
	 *  the server by. */
	allowHosts?: string[];
	/** The loop's push channel, served at `EVENTS_PATH`. Absent, as under `preview`, the
	 *  server is the static host a deploy lands on and streams nothing. */
	events?: EventStream;
	/** Asked first after the name is checked; true when it answered the request. */
	route?: Route;
}

/** A handler answering ahead of the files, such as the REST API under `serve`. */
export type Route = (req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>;

/** The names a browser reaches a loopback server by. */
export const LOCAL_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '[::1]'];

/** The hostname of a `Host` header, lower-cased and without its port; `''` for none. */
/**
 * A health probe, answered whatever name it asks by: a platform probes the container by its
 * address, and the answer says how many render processes are ready and nothing else.
 */
const isProbe = (req: IncomingMessage): boolean =>
	req.method === 'GET' && (req.url ?? '').split('?')[0] === '/healthz';

function hostnameOf(host: string | undefined): string {
	const name = (host ?? '').trim().toLowerCase();
	return name.startsWith('[') ? name.slice(0, name.indexOf(']') + 1) : name.replace(/:\d*$/, '');
}

/** What a request under a name the server does not answer is told. Plain text, since the name
 *  is the requester's, and only where it is spelled as a hostname is it said back. */
function refusal(name: string): string {
	const said = /^[a-z0-9.-]+$/.test(name) ? name : '<name>';
	return [
		'This server answers only localhost.',
		`To reach it by this address, restart it with --allow-host ${said}`,
		''
	].join('\n');
}

/** Where a server with `events` streams them. Under neither the quiver mount nor any name
 *  a client build emits, so it shadows no file. */
export const EVENTS_PATH = '/.quillmark/events';
/**
 * The header naming `EVENTS_PATH`, relative, on every file a server with `events` serves.
 * A page reads it off a HEAD of itself and subscribes only where it is
 * present, so a deployed client asks a static host for no stream it would 404.
 */
export const EVENTS_HEADER = 'x-quillmark-events';

/**
 * Server-sent events to every page holding the stream open. An event carries its name and
 * nothing else: what changed is what the page reads back off the files.
 */
export class EventStream {
	readonly #open = new Set<ServerResponse>();

	/** Hold `res` open as a stream until its client goes. */
	attach(res: ServerResponse, headers: Record<string, string>): void {
		res.writeHead(200, {
			...headers,
			'content-type': 'text/event-stream; charset=utf-8',
			'cache-control': 'no-store'
		});
		// A comment, so the head and a first byte leave now rather than with the first event,
		// and `EventSource` opens on connect.
		res.write(': open\n\n');
		this.#open.add(res);
		res.on('close', () => this.#open.delete(res));
	}

	/** `EventSource` dispatches no event with an empty data buffer, so the name rides in
	 *  both fields. */
	send(event: string): void {
		for (const res of this.#open) res.write(`event: ${event}\ndata: ${event}\n\n`);
	}
}

/** A file a request may have, its length off the stat that found it, and the path it was
 *  asked for by. */
export interface Served {
	at: string;
	size: number;
	path: string;
}

/** What `host` caching answers for a path: the client's hash-named bundle forever, and
 *  everything else revalidated, `quiver/quiver.json` above all. */
function cacheFor(caching: Caching, path: string): string {
	if (caching === 'none') return 'no-store';
	return path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/** What each request resolves against, the mounts' order settled once. */
function fileResolver(mounts: Mount[]): (url: string) => Served | null {
	// Longest prefix first, so `/quiver/…` reaches the pack rather than the client.
	const ordered = [...mounts]
		.sort((a, b) => b.prefix.length - a.prefix.length)
		.map((m) => ({ prefix: m.prefix, root: resolve(m.root) }));

	return (url) => {
		let path: string;
		try {
			path = decodeURIComponent(new URL(url, 'http://localhost').pathname);
		} catch {
			return null;
		}
		if (path.includes('\0')) return null;

		for (const mount of ordered) {
			if (mount.prefix !== '' && path !== mount.prefix && !path.startsWith(`${mount.prefix}/`))
				continue;
			const rest = path.slice(mount.prefix.length).replace(/^\/+/, '');
			// Nothing falls back to `index.html`, so a missing asset is a 404.
			const at = resolve(mount.root, rest === '' ? 'index.html' : rest);

			// Checked on the resolved path, where every spelling of an escape collapses.
			if (!within(mount.root, at)) return null;

			// One stat: a second would read a tree a repack swaps, and the length would differ.
			let stats;
			try {
				stats = statSync(at);
			} catch {
				continue;
			}
			if (stats.isFile()) return { at, size: stats.size, path };
		}
		return null;
	};
}

/** The file a request names, or null when it names none it may have. */
export function fileFor(mounts: Mount[], url: string): string | null {
	return fileResolver(mounts)(url)?.at ?? null;
}

/** A server over `mounts`, caching as `caching` says. */
export function createStaticServer(
	mounts: Mount[],
	{ caching = 'none', allowHosts = [], events, route }: ServeOptions = {}
): Server {
	const resolveFile = fileResolver(mounts);
	// The bundle's names carry its hash, so a file under `/assets/` never changes under its
	// name and is compressed once per coding.
	const compressed = new Map<string, Promise<Buffer>>();
	const compressedOf = (at: string, coding: Coding): Promise<Buffer> => {
		const key = `${coding}\0${at}`;
		let done = compressed.get(key);
		if (done === undefined) {
			done = readFile(at).then(CODERS[coding]);
			done.catch(() => compressed.delete(key));
			compressed.set(key, done);
		}
		return done;
	};
	const answered = new Set([...LOCAL_HOSTS, ...allowHosts.map(hostnameOf)]);
	const shared: Record<string, string> = {
		...(events ? { [EVENTS_HEADER]: EVENTS_PATH.slice(1) } : {})
	};

	return createServer(async (req: IncomingMessage, res: ServerResponse) => {
		res.setHeader('x-content-type-options', 'nosniff');
		res.setHeader('referrer-policy', 'same-origin');
		// Before anything is read: a page on another site reaches a loopback port by a name of
		// its own, and the name it asked by is all that tells its request from the author's.
		const name = hostnameOf(req.headers.host);
		if (!answered.has(name) && !(route !== undefined && isProbe(req))) {
			console.log(`${req.method} ${req.url} 403 refused: asked by ${name}`);
			res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end(refusal(name));
			return;
		}

		if (route !== undefined) {
			let answered: boolean;
			try {
				answered = await route(req, res);
			} catch (err) {
				console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
				if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
				res.end();
				return;
			}
			if (answered) return;
		}

		if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.writeHead(405, { allow: 'GET, HEAD' }).end();
			return;
		}

		if (
			events &&
			req.method === 'GET' &&
			new URL(req.url ?? '/', 'http://localhost').pathname === EVENTS_PATH
		) {
			events.attach(res, shared);
			return;
		}

		const found = resolveFile(req.url ?? '/');
		if (found === null) {
			res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found\n');
			return;
		}

		const ext = extname(found.at).toLowerCase();
		const head = {
			'content-type': TYPES[ext] ?? 'application/octet-stream',
			'cache-control': cacheFor(caching, found.path),
			...shared
		};
		const shrinks = found.path.startsWith('/assets/') && COMPRESSIBLE.has(ext);
		const coding = shrinks ? codingFor(req.headers['accept-encoding']) : undefined;
		if (coding !== undefined) {
			let bytes: Buffer | undefined;
			try {
				bytes = await compressedOf(found.at, coding);
			} catch {
				bytes = undefined;
			}
			if (bytes !== undefined) {
				res.writeHead(200, {
					...head,
					'content-encoding': coding,
					'content-length': bytes.length,
					vary: 'accept-encoding'
				});
				res.end(req.method === 'HEAD' ? undefined : bytes);
				return;
			}
		}

		res.writeHead(200, {
			...head,
			'content-length': found.size,
			...(shrinks ? { vary: 'accept-encoding' } : {})
		});
		if (req.method === 'HEAD') {
			res.end();
			return;
		}

		const stream = createReadStream(found.at);
		// A repack can remove the file between the stat and the open. The head is written, so
		// the answer is a destroyed response: a short body must be distinguishable from a whole
		// one.
		stream.on('error', () => res.destroy());
		// `pipe` leaves the source paused on a closed destination, leaking the fd.
		res.on('close', () => stream.destroy());
		stream.pipe(res);
	});
}

/** Listen, and resolve with the port actually bound (`0` asks the OS for a free one). */
export function listen(server: Server, port: number, host: string): Promise<number> {
	return new Promise((ok, no) => {
		server.once('error', no);
		server.listen(port, host, () => {
			const address = server.address();
			ok(typeof address === 'object' && address !== null ? address.port : port);
		});
	});
}
