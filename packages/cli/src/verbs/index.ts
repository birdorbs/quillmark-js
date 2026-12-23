/** Every verb by its spelling, and the top-level help's grouping of them. */

import { adoptVerb } from './adopt.js';
import { buildVerb } from './build.js';
import { checkVerb } from './check.js';
import { docsVerb } from './docs.js';
import type { Verb } from './grammar.js';
import { initVerb } from './init.js';
import { packVerb } from './pack.js';
import { renderVerb } from './render.js';
import { schemaVerb } from './schema.js';
import { serveVerb } from './serve.js';

export const VERBS: Record<string, Verb> = {
	init: initVerb,
	adopt: adoptVerb,
	render: renderVerb,
	check: checkVerb,
	serve: serveVerb,
	pack: packVerb,
	build: buildVerb,
	schema: schemaVerb,
	docs: docsVerb
};

/** The top-level help's groups: making a quill, proving it, running an app over quills, and
 *  handing them off to something else that runs them. */
export const GROUPS: [string, string[]][] = [
	['Make a quill', ['init', 'adopt']],
	['Prove it', ['check', 'render']],
	['Run an app', ['serve']],
	['Hand it off', ['pack', 'build']],
	['Reference', ['schema', 'docs']]
];

/** Verbs that are gone, each with the line naming its replacement. */
export const VERB_GONE: Record<string, string> = {
	preview:
		'quillmark preview is `npx quillmark serve`, which serves the app as a host will and needs no build',
	studio:
		'quillmark studio is `npx quillmark serve --watch`, which repacks and reloads on every save'
};

/** The word a Typst author reaches for first, with the verbs that do it. */
export const VERB_HABIT: Record<string, string> = {
	compile:
		'`npx quillmark render` renders a quill; `npx quillmark adopt main.typ` makes a Typst project one'
};

/** Verbs that print one JSON object under `--json`; the servers print addresses and run on. */
export const JSON_VERBS = new Set(['init', 'adopt', 'check', 'render', 'build', 'pack']);
