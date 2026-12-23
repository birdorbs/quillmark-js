/**
 * The app with `web.documents` off as a reader meets it (INVARIANTS §"`web.documents: false`
 * is an app that keeps nothing"): an edit, a pick to another form and back, and a reload.
 *
 * What it may assert is what TESTING.md §Assertions allows: presence against absence.
 *
 * It runs against `dist/`, so it needs the package built, both halves.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import { createStaticServer, listen } from '../src/serve/static.js';
import { scratch } from './helpers/collection.js';
import { visit, type Page } from '../../../scripts/browser.mjs';

const run = promisify(execFile);
const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));

/** A build, a browser start, a wasm load, and the steps below. */
const LOAD_MS = 120_000;

/** What the test types, as nothing in an example reads. */
const TYPED = ' held-by-the-tab';

const inPage = (body: string): string => `(async () => {
	const until = async (find) => {
		const deadline = Date.now() + 30000;
		for (;;) {
			const found = find();
			if (found) return found;
			if (Date.now() > deadline) return null;
			await new Promise((wake) => setTimeout(wake, 50));
		}
	};
	const by = (id) => document.querySelector('[data-testid="' + id + '"]');
	const field = () =>
		[...(document.querySelector('.qm-pane')?.querySelectorAll('[contenteditable="true"]') ?? [])]
			.find((at) => at.textContent.trim() && !at.closest('[inert]'));
	const holds = () => document.querySelector('.qm-pane')?.textContent.includes(${JSON.stringify(TYPED.trim())}) ?? false;
	const choose = async (name) => {
		const before = document.querySelector('.qm-pane');
		const select = by('pick-quill');
		select.value = name;
		select.dispatchEvent(new Event('change', { bubbles: true }));
		await until(() => document.querySelector('.qm-pane') !== before && field());
	};
	await until(field);
	${body}
})()`;

const AIM = inPage(`
	const at = field();
	at.focus();
	getSelection().selectAllChildren(at);
	getSelection().collapseToEnd();
	return document.activeElement === at;
`);

const SEEN = inPage(`
	await new Promise((wake) => setTimeout(wake, 1000));
	return {
		drawer: by('documents') !== null,
		named: by('doc-name') !== null,
		file: by('save-file') !== null,
		link: by('copy-link') !== null,
		stored: (await indexedDB.databases()).length > 0,
		holds: holds()
	};
`);

const AWAY_AND_BACK = inPage(`
	const select = by('pick-quill');
	const first = select.value;
	const other = [...select.options].map((o) => o.value).find((name) => name !== first);
	await choose(other);
	const away = holds();
	await choose(first);
	return { away, back: holds() };
`);

interface Seen {
	drawer: boolean;
	named: boolean;
	file: boolean;
	link: boolean;
	stored: boolean;
	holds: boolean;
}

const temp = scratch('quillmark-undocumented-');
let server: Server;
let aimed: boolean;
let edited: Seen;
let picked: { away: boolean; back: boolean };
let reloaded: Seen;
let leads: string;

beforeAll(async () => {
	const collection = await temp.collection();
	await writeFile(join(collection, 'app.yaml'), 'web: { documents: false }\n');
	const site = join(await temp.dir(), 'site');
	await run(process.execPath, [BIN, 'build', '--drafts', '--out', site], { cwd: collection });
	server = createStaticServer([{ prefix: '', root: site }]);
	const url = `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}/`;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		aimed = await page.evaluate<boolean>(AIM);
		await page.type(TYPED);
		edited = await page.evaluate<Seen>(SEEN);
		picked = await page.evaluate<{ away: boolean; back: boolean }>(AWAY_AND_BACK);
		await page.reload();
		reloaded = await page.evaluate<Seen>(SEEN);
	});
	await visit(url, { width: 390, height: 844 }, async (page: Page) => {
		leads = await page.evaluate<string>(
			inPage(`return by('show-preview').getAttribute('aria-checked');`)
		);
	});
}, LOAD_MS);

afterAll(async () => {
	server?.close();
	await temp.cleanup();
});

describe('the app with web.documents off', () => {
	it('keeps nothing in the browser and offers nothing that would', () => {
		expect(aimed, 'a field takes the caret').toBe(true);
		expect(edited.holds, 'the edit landed').toBe(true);
		expect(edited.stored, 'the browser holds no database').toBe(false);
		expect(edited.drawer).toBe(false);
		expect(edited.named).toBe(false);
		expect(edited.file).toBe(false);
		expect(edited.link, 'a link still carries the document').toBe(true);
	});

	it('holds an edit across a pick to another form and back, until a reload', () => {
		expect(picked.away, 'another form opens its own document').toBe(false);
		expect(picked.back).toBe(true);
		expect(reloaded.holds).toBe(false);
	});

	it('leads with the page where only one pane shows', () => {
		expect(leads).toBe('true');
	});
});
