import { readApp } from '../app/config.js';
import { pageOf } from '../app/page.js';
import { restRoutes } from '../serve/api.js';
import { runApp } from '../serve/app.js';
import { apiGuard } from '../serve/policy.js';
import {
	HOST,
	QUILL_OR_FOLDER,
	allowHosts,
	frontDoor,
	openBrowser,
	portOf,
	sourceOf,
	VERSION,
	type Args,
	type Io,
	type Outcome,
	type Verb
} from './grammar.js';

/** The live loop's port. */
const PORT = 5174;

/**
 * The local loop: the app's server with the author's preset. It packs the drafts, being the
 * author looking at their own quills, repacks when a directory's source changes, and shows the
 * author's controls; a `.quill` is packed once and served as it is (INVARIANTS §"The local
 * loop"). Of `app.yaml` it reads the name, the quills and the theme.
 */
async function studio(args: Args, io: Io): Promise<Outcome | undefined> {
	const app = await readApp(io.cwd, args.values.get('--config'));
	const source = await sourceOf('studio', args.words[0], io.cwd, { app: app.quills });
	const { port, serving } = await runApp({
		source,
		drafts: true,
		page: await pageOf(app, source, io.cwd, true),
		host: HOST,
		port: portOf(args, PORT),
		allowHosts: allowHosts(args),
		watch: true,
		routes: async (quiver) =>
			restRoutes({
				quiver,
				limits: app.limits,
				version: VERSION,
				describe: (err) => (err instanceof Error ? err.message : String(err)),
				author: true,
				links: false,
				...apiGuard({ corsOrigins: app.api.corsOrigins, perMinute: 0 })
			})
	});
	const url = frontDoor(port);
	io.out(`quillmark studio: ${url}`);
	io.out(`  ${serving}`);
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

export const studioVerb: Verb = {
	run: studio,
	spec: {
		values: ['--port', '--config'],
		repeated: ['--allow-host'],
		switches: ['--open'],
		words: 1
	},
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
		`  -p, --port <n>        Default: ${PORT}.`,
		'      --allow-host <h>  Also answer requests for <h>, such as a forwarded',
		"                        port's host name; repeat for more. Default: localhost",
		'                        only.',
		"      --config <file>   The app's app.yaml. Default: app.yaml here, if any;",
		'                        studio reads its name, quills and theme.',
		'',
		'Versions below 0.1.0 are included, and a .quill file is served as it is.',
		'Stop it with Ctrl-C.',
		'',
		'Examples:',
		'  quillmark studio --open'
	].join('\n')
};
