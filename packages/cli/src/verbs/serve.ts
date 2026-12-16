import { join } from 'node:path';
import { fromDir, isDraft } from '@quillmark/quiver/node';
import { AppError, readApp, siteName } from '../app/config.js';
import { pageOf } from '../app/page.js';
import { rootOf } from '../app/lay.js';
import { runApp } from '../serve/app.js';
import { restRoutes } from '../serve/api.js';
import { loadCatalog, NoQuills } from '../serve/catalog.js';
import { apiGuard, isLoopback } from '../serve/policy.js';
import { Usage } from '../quill/target.js';
import {
	allowHosts,
	formatter,
	openBrowser,
	sourceOf,
	VERSION,
	type Args,
	type Io,
	type Outcome,
	type Verb
} from './grammar.js';

/** The app's port where no flag, `PORT` or `listen.port` names one. */
const PORT = 4175;
const HOST = '127.0.0.1';

/** The port: `--port`, then the `PORT` a hosting platform sets, then `listen.port`. */
function portFrom(args: Args, env: string | undefined, file: number | undefined): number {
	const [said, from] =
		args.values.get('--port') !== undefined
			? [args.values.get('--port')!, '--port']
			: env !== undefined && env !== ''
				? [env, 'PORT']
				: [String(file ?? PORT), 'listen.port'];
	const port = Number(said);
	if (!Number.isInteger(port) || port < 0 || port > 65535)
		throw new Usage(`${from} must be a port number, got "${said}"`);
	return port;
}

/** The refusal of a `quills/` folder that packed nothing, naming the drafts left out of it
 *  and the two ways to serve them; the refusal as it was where there are none. */
async function draftsLeftOut(err: NoQuills, root: string): Promise<Error> {
	const quiver = await fromDir(root);
	const drafts = quiver
		.quillNames()
		.reduce((n, name) => n + quiver.versionsOf(name).filter(isDraft).length, 0);
	if (drafts === 0) return err;
	const said =
		drafts === 1
			? 'the one version there is a draft, below 0.1.0, which serve leaves out. Pass --drafts to serve it'
			: `the ${drafts} versions there are drafts, below 0.1.0, which serve leaves out. Pass --drafts to serve them`;
	return new NoQuills(
		`${err.message} from ${join(root, 'quills')}: ${said}, or --watch while you write a quill.`
	);
}

/**
 * The app over a set of quills: the web page that fills them in and renders in the browser,
 * and the REST API that validates and renders in child processes, from one server. The quills
 * are packed once, without drafts unless asked, and every one is loaded before the server
 * listens. `--watch` is the author's loop over the same server: drafts packed, a repack on
 * every save, the author's controls on the page, one render process started on the first
 * request, and a quill that does not load shown rather than fatal (INVARIANTS §"The local
 * loop"). `app.yaml` configures it, and nothing needs one.
 */
async function serve(args: Args, io: Io): Promise<Outcome | undefined> {
	const app = await readApp(io.cwd, args.values.get('--config'));
	const source = await sourceOf('serve', args.words[0], io.cwd, { app: app.quills, built: true });
	const host = args.values.get('--host') ?? app.listen.host ?? HOST;
	const port = portFrom(args, process.env.PORT, app.listen.port);
	const names = [...app.allowHosts, ...allowHosts(args)];
	const loopback = isLoopback(host);
	if (!loopback && names.length === 0)
		throw new AppError(
			`serve on ${host} answers only the names it is told: list the names it is reached by under allow_hosts in app.yaml, or pass --allow-host`
		);
	if (!app.web.enabled && !app.api.enabled)
		throw new AppError(
			`${app.file}: web.enabled and api.enabled are both false, so nothing is served`
		);

	const watch = args.switches.has('--watch');
	const format = await formatter();
	const { isQuillmarkError } = await import('@quillmark/wasm');
	const describe = (err: unknown): string =>
		isQuillmarkError(err)
			? err.diagnostics.map((d) => format(d)).join('\n')
			: err instanceof Error
				? err.message
				: String(err);

	const drafts = watch || args.switches.has('--drafts') || app.drafts;
	const { port: bound, serving } = await runApp({
		source,
		drafts,
		page: app.web.enabled ? await pageOf(app, source, io.cwd, watch) : undefined,
		host,
		port,
		allowHosts: names,
		watch,
		routes: async (quiver) => {
			if (app.api.enabled)
				return restRoutes({
					quiver,
					limits: app.limits,
					version: VERSION,
					site: siteName(app, rootOf(source)),
					describe,
					author: watch,
					links: app.web.enabled && !watch,
					...apiGuard({ corsOrigins: app.api.corsOrigins })
				});
			await loadCatalog(quiver, describe, !watch);
			return { route: () => false };
		}
	}).catch(async (err: unknown) => {
		throw err instanceof NoQuills && source.kind === 'quills' && !drafts
			? await draftsLeftOut(err, source.root)
			: err;
	});
	const url = `http://${loopback ? 'localhost' : (names[0] ?? host)}:${bound}/`;
	io.out(`quillmark serve: ${url}`);
	io.out(`  ${serving}`);
	if (!loopback)
		io.err(
			`warning: serve has no authentication, and it is listening on ${host}: put it behind a proxy or a private network that decides who reaches it.`
		);
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

export const serveVerb: Verb = {
	run: serve,
	spec: {
		values: ['--port', '--host', '--config'],
		repeated: ['--allow-host'],
		switches: ['--open', '--drafts', '--watch'],
		words: 1
	},
	summary: ['serve', 'Run the app: the web page and the REST API over the quills'],
	help: [
		'quillmark serve: run the app over the quills, a web page that fills them in',
		'and a REST API that renders them, from this process. It needs no build.',
		'',
		'Usage: quillmark serve [<quills>] [options]',
		'',
		'  <quills>              A quills/ folder, a quill, a .quill file, or a',
		"                        directory pack wrote. Default: app.yaml's quills, else",
		'                        the quill or quills/ folder you are in.',
		'',
		'Options:',
		`  -p, --port <n>        Default: PORT, else listen.port, else ${PORT}.`,
		`      --host <addr>     The address to bind. Default: ${HOST}, this machine only.`,
		'      --allow-host <h>  Also answer requests for <h>; repeat for more.',
		'  -w, --watch           Repack and reload the page on every save, with drafts',
		"                        and the author's controls: the loop while you write a",
		'                        quill. A broken quill is shown, not fatal.',
		'  -D, --drafts          Include versions below 0.1.0.',
		"      --config <file>   The app's app.yaml. Default: app.yaml here, if any.",
		'      --open            Open it in your browser.',
		'',
		'Every quill is loaded before it listens, and one that does not load stops it.',
		'The API is under /api; GET /api/openapi.json describes it.',
		'There is no authentication: on any address but this machine, put it behind a',
		'proxy or a private network. Stop it with Ctrl-C.',
		'',
		'Examples:',
		'  quillmark serve --watch --open',
		'  quillmark check && quillmark serve --open'
	].join('\n')
};
