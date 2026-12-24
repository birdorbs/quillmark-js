/**
 * The app's drawer as a reader meets it (INVARIANTS §"The app keeps what the reader edits"):
 * a public build served and driven in one browser profile, through the first edit, a reload,
 * and a delete taken back.
 *
 * What it may assert is what TESTING.md §Assertions allows: presence against absence. The one
 * value it compares is the text it typed itself.
 *
 * It runs against `dist/`, so it needs the package built, both halves.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import { createStaticServer, listen } from '../src/serve/static.js';
import { scratch } from './helpers/collection.js';
import { visit, type Page } from '../../../scripts/browser.mjs';

const run = promisify(execFile);

const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));

/** Served below the root, as a project page is: the drawer's database is named by its base. */
const PREFIX = '/quillmark-js/app';

/** A build, a browser start, a wasm load, and the steps below. */
const LOAD_MS = 120_000;

/** What the test types, as nothing in an example reads. */
const TYPED = ' kept-by-the-drawer';

/** The helpers each step below opens with: a wait that answers null rather than hanging. */
const PRELUDE = `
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
`;

/** What the head and the pane say once a field is up: kept, and holding the typed text. */
interface Seen {
	mounted: boolean;
	kept: boolean;
	holds: boolean;
}

const SEEN = `(async () => {
	${PRELUDE}
	const mounted = (await until(field)) !== null;
	return { mounted, kept: by('doc-name') !== null, holds: holds() };
})()`;

/** Put the caret at the end of the first field a reader can reach. */
const AIM = `(async () => {
	${PRELUDE}
	const at = await until(field);
	at.focus();
	getSelection().selectAllChildren(at);
	getSelection().collapseToEnd();
	return document.activeElement === at;
})()`;

/** The head names the document once the first edit has kept it; autosave follows. */
const KEPT = `(async () => {
	${PRELUDE}
	const named = (await until(() => by('doc-name'))) !== null;
	await new Promise((wake) => setTimeout(wake, 1000));
	return { mounted: true, kept: named, holds: holds() };
})()`;

/** Open the drawer and count its documents, with whether one is marked as on screen. */
const LISTED = `(async () => {
	${PRELUDE}
	if (by('drawer') === null) by('documents').click();
	await until(() => by('drawer'));
	await new Promise((wake) => requestAnimationFrame(wake));
	const rows = document.querySelectorAll('[data-testid="drawer-open"]');
	return { rows: rows.length, current: [...rows].some((row) => row.getAttribute('aria-current') === 'true') };
})()`;

/** Delete the document from its ⋯ menu, as a hand does. */
const DELETE = `(async () => {
	${PRELUDE}
	by('drawer-more').focus();
	by('drawer-more').click();
	(await until(() => document.querySelector(':popover-open [data-testid="drawer-delete"]'))).click();
	const toast = (await until(() => by('undo-toast'))) !== null;
	await until(() => !by('doc-name'));
	await until(field);
	return {
		toast,
		rows: document.querySelectorAll('[data-testid="drawer-open"]').length,
		kept: by('doc-name') !== null,
		holds: holds(),
		focused: (await until(() => document.activeElement !== document.body)) !== null
	};
})()`;

/** Copy link's message, with Undo still offered beside it. */
const COPIED = `(async () => {
	${PRELUDE}
	Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
	by('copy-link').click();
	const said = (await until(() => by('toast'))) !== null;
	return { said, undo: by('undo') !== null };
})()`;

const UNDO = `(async () => {
	${PRELUDE}
	by('undo').focus();
	by('undo').click();
	await until(() => by('doc-name'));
	await until(holds);
	return {
		toast: by('undo-toast') !== null,
		rows: document.querySelectorAll('[data-testid="drawer-open"]').length,
		kept: by('doc-name') !== null,
		holds: holds(),
		focused: (await until(() => document.activeElement !== document.body)) !== null
	};
})()`;

/** Reopen the kept document from the drawer, after New put the example in its place. */
const REOPEN = `(async () => {
	${PRELUDE}
	by('drawer-new').click();
	await until(() => by('drawer-form') || !by('drawer'));
	by('drawer-form')?.click();
	await until(() => !by('doc-name'));
	await until(field);
	by('documents').click();
	(await until(() => by('drawer-open'))).focus();
	by('drawer-open').click();
	await until(() => by('doc-name'));
	return (await until(() => document.activeElement !== document.body)) !== null;
})()`;

/** Pick the document already on screen, which closes the drawer and opens nothing. */
const REPICK = `(async () => {
	${PRELUDE}
	if (by('drawer') === null) by('documents').click();
	(await until(() => document.querySelector('[data-testid="drawer-open"][aria-current="true"]'))).focus();
	document.activeElement.click();
	await until(() => !by('drawer'));
	return (await until(() => document.activeElement !== document.body)) !== null;
})()`;

/** Fail every save as a full store does, at the commit, until `HEAL`. */
const BREAK = `(() => {
	const put = IDBObjectStore.prototype.put;
	IDBObjectStore.prototype.put = function (...args) {
		const req = put.apply(this, args);
		req.addEventListener('success', () => this.transaction.abort());
		return req;
	};
	window.healed = () => (IDBObjectStore.prototype.put = put);
	return true;
})()`;

const HEAL = `(window.healed(), true)`;

/** Whether the head comes to say the document is not saved, or to stop saying it. */
const unsaved = (says: boolean): string => `(async () => {
	${PRELUDE}
	return (await until(() => (by('unsaved') !== null) === ${says})) !== null;
})()`;

interface Listed {
	rows: number;
	current: boolean;
}

interface Acted {
	toast: boolean;
	rows: number;
	kept: boolean;
	holds: boolean;
	/** Whether the focus stands on something, where the control pressed is gone. */
	focused: boolean;
}

const temp = scratch('quillmark-drawer-');
let server: Server;

let opened: Seen;
let aimed: boolean;
let edited: Seen;
let reloaded: Seen;
let listed: Listed;
let deleted: Acted;
let copied: { said: boolean; undo: boolean };
let undone: Acted;
let reopened: boolean;
let repicked: boolean;
let returned: Seen;
let refused: boolean;
let taken: boolean;

beforeAll(async () => {
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);

	const collection = await temp.collection();
	const site = join(await temp.dir(), 'site');
	await run(process.execPath, [BIN, 'build', '--out', site], { cwd: collection });
	server = createStaticServer([{ prefix: PREFIX, root: site }]);
	const url = `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}${PREFIX}/`;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		opened = await page.evaluate<Seen>(SEEN);
		aimed = await page.evaluate<boolean>(AIM);
		await page.type(TYPED);
		edited = await page.evaluate<Seen>(KEPT);
		await page.reload();
		reloaded = await page.evaluate<Seen>(SEEN);
		listed = await page.evaluate<Listed>(LISTED);
		deleted = await page.evaluate<Acted>(DELETE);
		copied = await page.evaluate<typeof copied>(COPIED);
		undone = await page.evaluate<Acted>(UNDO);
		reopened = await page.evaluate<boolean>(REOPEN);
		repicked = await page.evaluate<boolean>(REPICK);
		await page.reload();
		returned = await page.evaluate<Seen>(SEEN);
		await page.evaluate<boolean>(BREAK);
		await page.evaluate<boolean>(AIM);
		await page.type(TYPED);
		refused = await page.evaluate<boolean>(unsaved(true));
		await page.evaluate<boolean>(HEAL);
		await page.type(TYPED);
		taken = await page.evaluate<boolean>(unsaved(false));
	});
}, LOAD_MS);

afterAll(async () => {
	server?.close();
	await temp.cleanup();
});

describe("the app's drawer", () => {
	it('keeps nothing the reader only looked at', () => {
		expect(opened.mounted, 'the example mounts').toBe(true);
		expect(opened.kept, 'the head names no document before an edit').toBe(false);
	});

	it('keeps the document at its first edit', () => {
		expect(aimed, 'a field takes the caret').toBe(true);
		expect(edited.holds, 'the edit landed').toBe(true);
		expect(edited.kept, 'the head names the document').toBe(true);
	});

	it('brings the tab back to the document, as edited, on a reload', () => {
		expect(reloaded.kept).toBe(true);
		expect(reloaded.holds, 'autosave kept the edit').toBe(true);
		expect(listed.rows, 'the drawer lists it').toBeGreaterThan(0);
		expect(listed.current, 'the drawer marks it as on screen').toBe(true);
	});

	it('opens the example in place of a deleted document, and offers Undo', () => {
		expect(deleted.toast).toBe(true);
		expect(deleted.rows, 'the drawer lists nothing').toBe(0);
		expect(deleted.kept, 'the head names no document').toBe(false);
		expect(deleted.holds, 'the edit is off screen').toBe(false);
	});

	it('keeps Undo offered beside what Copy link says', () => {
		expect(copied.said).toBe(true);
		expect(copied.undo).toBe(true);
	});

	it('takes a delete back with Undo, and keeps it back across a reload', () => {
		expect(undone.toast, 'the toast goes').toBe(false);
		expect(undone.rows, 'the drawer lists it again').toBeGreaterThan(0);
		expect(undone.kept).toBe(true);
		expect(undone.holds).toBe(true);
		expect(returned.kept).toBe(true);
		expect(returned.holds).toBe(true);
	});

	it('keeps the focus on the page where a press takes its own control away', () => {
		expect(deleted.focused, 'after a delete').toBe(true);
		expect(undone.focused, 'after Undo').toBe(true);
		expect(reopened, 'after a document opens').toBe(true);
		expect(repicked, 'after the open document is picked').toBe(true);
	});

	it('says when the browser refuses a save, until one lands', () => {
		expect(refused).toBe(true);
		expect(taken).toBe(true);
	});
});
