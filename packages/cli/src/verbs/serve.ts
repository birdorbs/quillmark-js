import { AppError, readApp, siteName } from '../app/config.js';
import { pageOf } from '../app/page.js';
import { draftsLeftOut, draftsNote, printedNote, rootOf, unreadNotes } from '../app/lay.js';
import { runApp } from '../serve/app.js';
import { restRoutes } from '../serve/api.js';
import { loadCatalog } from '../serve/catalog.js';
import { apiGuard, isLoopback } from '../serve/policy.js';
import { Usage } from '../quill/target.js';
import { formatter } from '../report.js';
import {
	allowHosts,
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

/**
 * The app over a set of quills: the web page that fills them in and renders in the browser,
 * and the HTTP API that validates and renders in child processes, from one server. The quills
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

	if (app.api.mcp && !app.api.enabled)
		throw new AppError(`${app.file}: api.mcp is served with the API, and api.enabled is false`);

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
	const left =
		source.kind === 'quills' && !drafts
			? await draftsLeftOut(source.root, 'serve', false, ', or --watch while you write a quill')
			: [];
	const running = runApp({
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
					links: app.api.mcp && app.web.enabled && !watch,
					mcp: app.api.mcp,
					...apiGuard({ corsOrigins: app.api.corsOrigins })
				});
			await loadCatalog(quiver, describe, !watch);
			return { route: () => false };
		}
	});
	const { port: bound, serving } = await running.catch((err: NodeJS.ErrnoException) => {
		if (err.code === 'EADDRINUSE') throw new Error(`port ${port} is in use: pass --port <n>`);
		throw err;
	});
	const url = `http://${loopback ? 'localhost' : (names[0] ?? host)}:${bound}/`;
	io.out(`serving ${url}`);
	io.out(`  ${serving}`);
	if (app.api.mcp) io.out(`  MCP at ${url}api/mcp`);
	if (source.kind === 'quills')
		for (const note of unreadNotes('serve', source.root, io.cwd)) io.err(printedNote(note));
	if (left.length > 0) io.err(printedNote(draftsNote('serve', left)));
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
	summary: 'Run the app: the web page and the HTTP API',
	help: [
		'quillmark serve: run the app over the quills, a web page that fills them in',
		'and an HTTP API that renders them.',
		'',
		'Usage: quillmark serve [<quills>] [options]',
		'',
		'  <quills>              A directory holding quills/, a quill, a .quill file,',
		"                        or a directory pack wrote. Default: app.yaml's",
		'                        quills, else the quill or quills/ folder you are in.',
		'',
		'Options:',
		`  -p, --port <n>        Default: PORT, else listen.port, else ${PORT}.`,
		`      --host <addr>     The address to bind. Default: ${HOST}, this machine only.`,
		'      --allow-host <h>  Also answer requests for <h>; repeat for more.',
		'  -w, --watch           Repack and reload the page on every save, with the',
		"                        author's controls: the loop while you write a quill.",
		'                        Documents you edit are kept, as without it.',
		'  -D, --drafts          Include versions below 0.1.0, as --watch does.',
		"      --config <file>   The app's app.yaml. Default: app.yaml here, if any.",
		'      --open            Open it in your browser.',
		'',
		'The API is under /api; GET /api/openapi.json describes it.',
		'',
		'Examples:',
		'  quillmark serve --watch --open',
		'  quillmark check && quillmark serve --open'
	].join('\n')
};
