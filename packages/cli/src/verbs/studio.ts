import { rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { message } from '../check.js';
import { assertClient, isQuillDir, pack, rootOf, siteOf, writeSite } from '../app/lay.js';
import { STUDIO } from '../quill/paths.js';
import { EventStream, createStaticServer, listen, type Mount } from '../serve/static.js';
import { serialize, watchCollection } from '../watch.js';
import {
	portOf,
	allowHosts,
	openBrowser,
	sourceOf,
	type Args,
	type Io,
	type Outcome,
	type Verb,
	QUILL_OR_FOLDER,
	HOST,
	frontDoor
} from './grammar.js';

/** What the loop's stream says after each repack lands. Studio answers it with the carry
 *  it answers the dev server's signal with (INVARIANTS §"The document survives the quill"). */
const REPACKED = 'repacked';
/** The live loop's port. */
const PORTS = { studio: 5174 };

/**
 * The local loop: pack the target into a served tree, serve studio over it, and repack when
 * a directory's source changes; a `.quill` is packed once and served as it is. It always
 * packs the drafts, being the author looking at their own quills (INVARIANTS §"The local
 * loop").
 */
async function studio(args: Args, io: Io): Promise<Outcome | undefined> {
	const source = await sourceOf('studio', args.words[0], io.cwd);
	const port = portOf(args, PORTS.studio);
	assertClient(STUDIO);
	// Its own directory per run, outside the source, so nothing in it is a source change
	// and no two runs share one (INVARIANTS §"The local loop").
	const work = await mkdtemp(join(tmpdir(), 'quillmark-studio-'));
	const cleanup = () => rmSync(work, { recursive: true, force: true });
	process.on('exit', cleanup);
	const out = join(work, 'quiver');

	const repack = serialize(() => pack(source, out, true));
	// Before the server, so the first request finds a whole generation rather than an empty
	// directory.
	await repack();
	await writeSite(work, await siteOf(source));

	const mounts: Mount[] = [
		{ prefix: '/quiver', root: out },
		{ prefix: '', root: work },
		{ prefix: '', root: STUDIO }
	];
	const events = new EventStream();
	const bound = await listen(
		createStaticServer(mounts, { events, allowHosts: allowHosts(args) }),
		port,
		HOST
	);

	const root = rootOf(source);
	const watched = source.kind === 'quills' || isQuillDir(source);
	const watcher = watched
		? watchCollection(root, [join(root, 'dist')], () => {
				repack().then(
					() => {
						console.log('repacked');
						events.send(REPACKED);
					},
					// A quill mid-edit is invalid as often as not (a half-written `Quill.yaml`). A
					// failed pack never reaches the swap, so the last good generation stays served
					// and the failure is a line rather than an exit.
					(err: unknown) => console.error(`pack failed: ${message(err)}`)
				);
			})
		: undefined;
	for (const signal of ['SIGINT', 'SIGTERM'] as const)
		process.on(signal, () => {
			watcher?.close();
			process.exit(0);
		});

	const url = frontDoor(bound);
	io.out(`quillmark studio: ${url}`);
	io.out(
		source.kind === 'quills'
			? `  the quills in ${join(root, 'quills')}, repacked on save`
			: watched
				? `  the quill at ${root}, repacked on save`
				: `  ${root}, as it is`
	);
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

export const studioVerb: Verb = {
	run: studio,
	spec: { values: ['--port'], repeated: ['--allow-host'], switches: ['--open'], words: 1 },
	summary: ['studio', 'Open the quill in the browser, reloading on every save'],
	help: [
		'quillmark studio: open the quill in the browser, reloading on every save.',
		'',
		'Usage: quillmark studio [<quill>] [options]',
		'',
		...QUILL_OR_FOLDER,
		'',
		'Options:',
		'      --open            Open it in your browser.',
		`  -p, --port <n>        Default: ${PORTS.studio}.`,
		'      --allow-host <h>  Also answer requests for <h>, such as a forwarded',
		"                        port's host name; repeat for more. Default: localhost",
		'                        only.',
		'',
		'Versions below 0.1.0 are included, and a .quill file is served as it is.',
		'Stop it with Ctrl-C.',
		'',
		'Examples:',
		'  quillmark studio --open'
	].join('\n')
};
