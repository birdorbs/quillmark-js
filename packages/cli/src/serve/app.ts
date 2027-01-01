/**
 * The server `serve` runs: the quills packed into a work directory of the run's own, the
 * stamped page laid beside them, and the client under both. Under `--watch` it repacks on
 * save and streams a word to the page when a repack lands (INVARIANTS §"The local loop").
 */

import { rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { message } from '../check.js';
import {
	assertClient,
	filled,
	isQuillDir,
	layPage,
	pack,
	rootOf,
	type Page,
	type Source
} from '../app/lay.js';
import { CLIENT } from '../quill/paths.js';
import { serialize, watchQuills } from '../watch.js';
import { EventStream, createStaticServer, listen, type Mount, type Route } from './static.js';

/** What the stream says after each repack lands. The page answers it by carrying the
 *  document across, as it does the dev server's signal. */
export const REPACKED = 'repacked';

export interface AppOptions {
	source: Source;
	drafts: boolean;
	/** The page, or undefined where the app serves no web page. */
	page: Page | undefined;
	host: string;
	port: number;
	allowHosts: string[];
	/** `--watch`: repack on save, and stream a word to the page when one lands. */
	watch: boolean;
	/** The served quiver's directory in, the routes answered ahead of the files out, minted
	 *  once the first pack has landed. */
	routes?: (quiver: string) => Promise<AppRoutes>;
}

export interface AppRoutes {
	route: Route;
	/** Called after each repack lands, before the page is told. */
	repacked?: () => Promise<void>;
	/** Resolves once the requests in hand are answered. */
	close?: () => Promise<void>;
}

export interface Running {
	port: number;
	server: Server;
	/** What the run serves, said in a line: where the quills are and whether they repack. */
	serving: string;
}

/** Pack, lay and listen; the process serves until a signal ends it. */
export async function runApp(options: AppOptions): Promise<Running> {
	const { source, drafts, page, watch } = options;
	if (page !== undefined) assertClient(CLIENT);
	// Its own directory per run, outside the source, so nothing in it is a source change and no
	// two runs share one (INVARIANTS §"The local loop").
	const work = await mkdtemp(join(tmpdir(), 'quillmark-app-'));
	process.on('exit', () => rmSync(work, { recursive: true, force: true }));
	const quiver = join(work, 'quiver');

	const repack = serialize(() => pack(source, quiver, drafts));
	// Before the server, so the first request finds a whole generation rather than an empty
	// directory.
	await repack();
	if (page !== undefined) await layPage(work, await filled(page, quiver));
	const routes = await options.routes?.(quiver);

	const mounts: Mount[] =
		page === undefined
			? []
			: [
					{ prefix: '/quiver', root: quiver },
					{ prefix: '', root: work },
					{ prefix: '', root: CLIENT }
				];
	const events = watch ? new EventStream() : undefined;
	const server = createStaticServer(mounts, {
		caching: watch ? 'none' : 'host',
		allowHosts: options.allowHosts,
		events,
		route: routes?.route
	});
	const port = await listen(server, options.port, options.host).catch(async (err: unknown) => {
		// The render processes hold this one open.
		await routes?.close?.();
		throw err;
	});

	const root = rootOf(source);
	const watched = watch && (source.kind === 'quills' || isQuillDir(source));
	const [quills, depth] = source.kind === 'quills' ? [join(root, 'quills'), 2] : [root, 0];
	const watcher = watched
		? watchQuills(quills, depth, () => {
				repack()
					.then(() => routes?.repacked?.())
					.then(
						() => {
							console.log('repacked');
							events?.send(REPACKED);
						},
						// A quill mid-edit is invalid as often as not (a half-written `Quill.yaml`). A
						// failed pack never reaches the swap, so the last good generation stays served
						// and the failure is a line rather than an exit.
						(err: unknown) => console.error(`pack failed: ${message(err)}`)
					);
			})
		: undefined;
	let stopping = false;
	for (const signal of ['SIGINT', 'SIGTERM'] as const)
		process.on(signal, () => {
			// A second signal does not wait for the renders the first let finish.
			if (stopping) process.exit(0);
			stopping = true;
			watcher?.close();
			void Promise.resolve(routes?.close?.()).finally(() => process.exit(0));
		});

	const serving =
		source.kind === 'quills'
			? `the quills in ${join(root, 'quills')}${watched ? ', repacked on save' : ''}`
			: source.kind === 'built'
				? `the packed quills in ${root}`
				: watched
					? `the quill at ${root}, repacked on save`
					: `${root}, as it is`;
	return { port, server, serving };
}
