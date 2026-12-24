/**
 * What the app does with typing it has had no time or no room to save (INVARIANTS §"The app keeps
 * what the reader edits"): a reload right behind a keystroke, a number still being typed, and a
 * document the browser refused, left for another.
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

/** A build, a browser start, a wasm load, and the steps below. */
const LOAD_MS = 120_000;

const TYPED = ' typed-then-reloaded';
const NUMBER = '7319';
const REFUSED = ' refused-then-left';

const PRELUDE = `
	const until = async (find) => {
		const deadline = Date.now() + 30000;
		for (;;) {
			const found = await find();
			if (found) return found;
			if (Date.now() > deadline) return null;
			await new Promise((wake) => setTimeout(wake, 50));
		}
	};
	const by = (id) => document.querySelector('[data-testid="' + id + '"]');
	const field = () =>
		[...(document.querySelector('.qm-pane')?.querySelectorAll('[contenteditable="true"]') ?? [])]
			.find((at) => at.textContent.trim() && !at.closest('[inert]'));
	const holds = (text) => document.querySelector('.qm-pane')?.textContent.includes(text) ?? false;
`;

const inPage = (body: string): string => `(async () => {
	${PRELUDE}
	await until(field);
	${body}
})()`;

/** Put the caret at the end of the first field a reader can reach. */
const AIM = inPage(`
	const at = field();
	at.focus();
	getSelection().selectAllChildren(at);
	getSelection().collapseToEnd();
	return document.activeElement === at;
`);

/** The first edit is kept and its save has landed. */
const KEPT = inPage(`
	const named = (await until(() => by('doc-name'))) !== null;
	await new Promise((wake) => setTimeout(wake, 1000));
	return named;
`);

/** Whether the page shows \`text\`, once it has had time to. */
const shows = (text: string): string =>
	inPage(`return (await until(() => holds(${JSON.stringify(text.trim())}))) !== null;`);

/** Open the form's sections until one holds a number, and select what it holds. */
const AIM_AT_A_NUMBER = inPage(`
	const number = () =>
		[...document.querySelectorAll('.qm-pane input[inputmode]')].find((at) => !at.closest('[inert]'));
	const shut = () => [...document.querySelectorAll('.qm-pane .qm-group-header[aria-expanded="false"]')];
	await until(() => number() || shut().length);
	for (const head of shut()) {
		if (number()) break;
		head.click();
		await new Promise((wake) => setTimeout(wake, 100));
	}
	number()?.focus();
	number()?.select();
	return number() !== undefined && document.activeElement === number();
`);

const SAVED_NUMBER = inPage(`
	const db = await new Promise((ok, no) => {
		const req = indexedDB.open('quillmark:' + location.pathname, 1);
		req.onsuccess = () => ok(req.result);
		req.onerror = () => no(req.error);
	});
	const all = await new Promise((ok, no) => {
		const req = db.transaction('documents').objectStore('documents').getAll();
		req.onsuccess = () => ok(req.result);
		req.onerror = () => no(req.error);
	});
	return all.some((doc) => doc.stored.includes(${JSON.stringify(NUMBER)}));
`);

/** Fail every save, as a full store does, until the page heals it. */
const BREAK = inPage(`
	const put = IDBObjectStore.prototype.put;
	IDBObjectStore.prototype.put = function (...args) {
		const req = put.apply(this, args);
		this.transaction.abort();
		return req;
	};
	window.healed = () => (IDBObjectStore.prototype.put = put);
	return true;
`);

const REFUSAL = inPage(`return (await until(() => by('unsaved'))) !== null;`);

/** Start a new document over the refused one, then open that one again from the drawer. */
const LEAVE_AND_RETURN = inPage(`
	const text = ${JSON.stringify(REFUSED.trim())};
	by('documents').click();
	(await until(() => by('drawer-new'))).click();
	await new Promise((wake) => requestAnimationFrame(wake));
	by('drawer-form')?.click();
	const left = (await until(() => field() && !holds(text))) !== null;
	const said = (await until(() => by('unsaved'))) !== null;
	by('documents').click();
	(await until(() => by('drawer-open'))).click();
	const back = (await until(() => holds(text) && by('unsaved'))) !== null;
	return { left, said, back };
`);

/** Room again, and an edit to save. */
const HEAL = inPage(`window.healed(); return true;`);
const SAVES_AGAIN = inPage(`return (await until(() => !by('unsaved'))) !== null;`);

const temp = scratch('quillmark-unsaved-');
let server: Server | undefined;

let kept: boolean;
let reloaded: boolean;
let aimed: boolean;
let number: boolean;
let refused: boolean;
let returned: { left: boolean; said: boolean; back: boolean };
let saved: boolean;
let after: boolean;

beforeAll(async () => {
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);

	const collection = await temp.collection();
	const site = join(await temp.dir(), 'site');
	await run(process.execPath, [BIN, 'build', '--out', site], { cwd: collection });
	server = createStaticServer([{ prefix: '', root: site }]);
	const url = `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}/`;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		await page.evaluate(AIM);
		await page.type(' first');
		kept = await page.evaluate<boolean>(KEPT);
		await page.evaluate(AIM);
		await page.type(TYPED);
		await page.reload();
		reloaded = await page.evaluate<boolean>(shows(TYPED));
		aimed = await page.evaluate<boolean>(AIM_AT_A_NUMBER);
		await page.type(NUMBER);
		await page.reload();
		number = await page.evaluate<boolean>(SAVED_NUMBER);
		await page.evaluate(BREAK);
		await page.evaluate(AIM);
		await page.type(REFUSED);
		refused = await page.evaluate<boolean>(REFUSAL);
		returned = await page.evaluate<typeof returned>(LEAVE_AND_RETURN);
		await page.evaluate(HEAL);
		await page.evaluate(AIM);
		await page.type(' again');
		saved = await page.evaluate<boolean>(SAVES_AGAIN);
		await page.reload();
		after = await page.evaluate<boolean>(shows(REFUSED));
	});
}, LOAD_MS);

afterAll(async () => {
	server?.close();
	await temp.cleanup();
});

describe('typing the app has not saved yet', () => {
	it('survives a reload right behind it', () => {
		expect(kept, 'the first edit is kept').toBe(true);
		expect(reloaded).toBe(true);
	});

	it('survives a reload while a number is still being typed', () => {
		expect(aimed, 'a number takes the caret').toBe(true);
		expect(number).toBe(true);
	});

	it('is held where the browser refuses it, past a switch to another document', () => {
		expect(refused, 'the head says so').toBe(true);
		expect(returned.left, 'another document is on screen').toBe(true);
		expect(returned.said, 'the head still says so').toBe(true);
		expect(returned.back, 'the drawer opens it as it was left').toBe(true);
	});

	it('is saved once there is room', () => {
		expect(saved).toBe(true);
		expect(after, 'a reload brings it back').toBe(true);
	});
});
