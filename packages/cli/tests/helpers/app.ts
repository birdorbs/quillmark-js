/**
 * An app the bin laid, served and driven in a browser. What a page may be asked for is
 * TESTING.md §Assertions.
 */

import type { Server } from 'node:http';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { createStaticServer, listen } from '../../src/serve/static.js';
import { quillmark } from './bin.js';
import { scratch } from './collection.js';

export const temp = scratch('quillmark-app-');
const servers: Server[] = [];
afterAll(async () => {
	for (const server of servers) server.close();
	await temp.cleanup();
});

export const WINDOW = { width: 1280, height: 900 };

/** Where the app over `source` is served, built with `flags`, `prefix` below its origin. */
export async function serveApp(source: string, prefix = '', flags: string[] = []): Promise<string> {
	const site = join(await temp.dir(), 'site');
	await quillmark(['build', '--out', site, ...flags], source);
	const server = createStaticServer([{ prefix, root: site }]);
	servers.push(server);
	return `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}${prefix}/`;
}

/**
 * `body` as an expression a page answers once its panes are up, over what the tests share.
 * `until` answers null rather than hanging, and `field` is the first prose field a reader can
 * reach that holds something.
 */
export const inPage = (body: string): string => `(async () => {
	const until = async (find) => {
		const deadline = Date.now() + 30000;
		for (;;) {
			const found = await find();
			if (found) return found;
			if (Date.now() > deadline) return null;
			await new Promise((wake) => setTimeout(wake, 50));
		}
	};
	const pause = (ms) => new Promise((wake) => setTimeout(wake, ms));
	const by = (id) => document.querySelector('[data-testid="' + id + '"]');
	const kept = () => by('doc-name')?.hasAttribute('data-kept') ?? false;
	const pane = () => document.querySelector('.qm-pane');
	const field = () =>
		[...(pane()?.querySelectorAll('[contenteditable="true"]') ?? [])]
			.find((at) => at.textContent.trim() && !at.closest('[inert]'));
	const holds = (text) => pane()?.textContent.includes(text.trim()) ?? false;
	const drawer = async (mode, act) => {
		const db = await new Promise((ok, no) => {
			const req = indexedDB.open('quillmark:' + location.pathname, 1);
			req.onsuccess = () => ok(req.result);
			req.onerror = () => no(req.error);
		});
		return new Promise((ok, no) => {
			const tx = db.transaction('documents', mode);
			const req = act(tx.objectStore('documents'));
			tx.oncomplete = () => (db.close(), ok(req.result));
			tx.onerror = () => no(tx.error);
		});
	};
	const saved = async (text) =>
		(await drawer('readonly', (s) => s.getAll())).find((d) => d.stored.includes(text.trim()));
	await until(pane);
	${body}
})()`;

/** Put the caret at the end of the first field a reader can reach. */
export const AIM = inPage(`
	const at = await until(field);
	at.focus();
	getSelection().selectAllChildren(at);
	getSelection().collapseToEnd();
	return document.activeElement === at;
`);

/** Open the form's sections until one holds a number, and select what it holds. */
export const AIM_AT_A_NUMBER = inPage(`
	const number = () =>
		[...document.querySelectorAll('.qm-pane input[inputmode]')].find((at) => !at.closest('[inert]'));
	const shut = () => [...document.querySelectorAll('.qm-pane .qm-group-header[aria-expanded="false"]')];
	await until(() => number() || shut().length);
	for (const head of shut()) {
		if (number()) break;
		head.click();
		await pause(100);
	}
	number()?.focus();
	number()?.select();
	return number() !== undefined && document.activeElement === number();
`);

/** Whether the document's save has landed in the drawer with `text` in it. */
export const SAVED = (text: string): string =>
	inPage(`return (await until(() => saved(${JSON.stringify(text)}))) !== null;`);
