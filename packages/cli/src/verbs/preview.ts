import { existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { OUT } from '../quill/paths.js';
import { createStaticServer, listen } from '../serve/static.js';
import { enclosing } from '../quill/target.js';
import {
	portOf,
	allowHosts,
	openBrowser,
	type Args,
	type Io,
	type Outcome,
	type Verb,
	HOST,
	frontDoor
} from './grammar.js';

/** The live loop's port and a built deploy's beside it, so both can run at once. */
const PORTS = { preview: 4174 };

/** Where `build` lays its site with no `-o`, run from `cwd`: `out/dist/` in the lone quill it
 *  is in, `dist/` at the root of the `quills/` folder it is in, else `dist/` here. */
function defaultBuild(cwd: string): string {
	const found = enclosing(cwd);
	if (found?.holds === 'quill') return join(found.dir, OUT, 'dist');
	return join(found?.holds === 'quills' ? found.dir : cwd, 'dist');
}

/** A built deploy, served as a static host serves it: at the root, a missing path a 404, and
 *  the host's cache rules on every response (INVARIANTS §"The deploy layout"). */
async function preview(args: Args, io: Io): Promise<Outcome | undefined> {
	const port = portOf(args, PORTS.preview);
	const said = args.values.get('--out');
	const dir = said === undefined ? defaultBuild(io.cwd) : resolve(io.cwd, said);
	if (!existsSync(join(dir, 'index.html')))
		throw new Error(
			`${relative(io.cwd, dir) || '.'} holds no build: run \`npx quillmark build\` first`
		);
	const bound = await listen(
		createStaticServer([{ prefix: '', root: dir }], {
			caching: 'host',
			allowHosts: allowHosts(args)
		}),
		port,
		HOST
	);
	const url = frontDoor(bound);
	io.out(`quillmark preview: ${url}`);
	io.out(`  serving: ${dir}`);
	if (args.switches.has('--open')) openBrowser(url);
	return undefined;
}

export const previewVerb: Verb = {
	run: preview,
	spec: {
		values: ['--out', '--port'],
		repeated: ['--allow-host'],
		switches: ['--open'],
		words: 0
	},
	summary: ['preview', 'Serve that site locally, as a host will'],
	help: [
		'quillmark preview: serve a built site locally, as a static host will.',
		'',
		'Usage: quillmark preview [options]',
		'',
		'Options:',
		"  -o, --out <dir>       The build to serve. Default: build's own default.",
		'      --open            Open it in your browser.',
		`  -p, --port <n>        Default: ${PORTS.preview}.`,
		'      --allow-host <h>  Also answer requests for <h>; repeat for more.',
		'',
		'Examples:',
		'  quillmark build && quillmark preview --open'
	].join('\n')
};
