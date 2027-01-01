/** The page an app lays, from its `app.yaml` and the quills it serves. */

import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { siteName, type App } from './config.js';
import { rootOf, type Page, type Source } from './lay.js';
import { checkTheme } from './theme.js';

/** `app`'s page over `source`; `author` shows the author's controls whatever the file says. */
export async function pageOf(app: App, source: Source, cwd: string, author = false): Promise<Page> {
	let theme = '';
	if (app.web.theme !== undefined) {
		theme = await readFile(app.web.theme, 'utf8');
		checkTheme(theme, relative(cwd, app.web.theme) || app.web.theme);
	}
	return {
		...siteName(app, rootOf(source)),
		named: app.name !== undefined,
		authorControls: author || app.web.authorControls,
		save: app.web.save,
		links: app.web.links,
		examples: app.web.examples,
		theme
	};
}
