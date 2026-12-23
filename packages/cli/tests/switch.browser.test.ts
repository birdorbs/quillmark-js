/**
 * What the app does with the reader's document while another is opened over it (INVARIANTS
 * §"The app keeps what the reader edits"): a link that does not open, or is damaged, leaves the
 * one on screen saving, or at boot is said over the reader's own, an address naming another form
 * leaves that one in the drawer, and a document another tab saved since the drawer listed it opens as saved.
 *
 * It runs against `dist/`, so it needs the package built, both halves.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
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

/** What the test types, before the failed link and after it. */
const FIRST = ' typed-before';
const SECOND = ' typed-after';
/** What the other tab saves in place of the first, as long as it, so no mark's range moves. */
const ELSEWHERE = 'saved-beyond';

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
	const db = await new Promise((ok, no) => {
		const req = indexedDB.open('quillmark:' + location.pathname, 1);
		req.onsuccess = () => ok(req.result);
		req.onerror = () => no(req.error);
	});
	const drawer = (mode, act) =>
		new Promise((ok, no) => {
			const tx = db.transaction('documents', mode);
			const req = act(tx.objectStore('documents'));
			tx.oncomplete = () => ok(req.result);
			tx.onerror = () => no(tx.error);
		});
	const saved = async (text) =>
		(await drawer('readonly', (s) => s.getAll())).find((d) => d.stored.includes(text));
`;

/** `body` once the panes are up, over the helpers. */
const inPage = (body: string): string => `(async () => {
	await new Promise((ok) => {
		const wait = () => document.querySelector('.qm-pane') ? ok() : setTimeout(wait, 50);
		wait();
	});
	${PRELUDE}
	${body}
})()`;

/** Put the caret at the end of the first field a reader can reach. */
const AIM = inPage(`
	const at = await until(field);
	at.focus();
	getSelection().selectAllChildren(at);
	getSelection().collapseToEnd();
	return document.activeElement === at;
`);

const SAVED = (text: string): string =>
	inPage(`return (await until(() => saved(${JSON.stringify(text.trim())}))) != null;`);

/** Follow a link to the document on screen with `from` in it read as `to`, and `beside` after
 *  its payload. */
const follow = (from: string, to: string, beside = ''): string =>
	inPage(`
	const doc = await saved(${JSON.stringify(FIRST.trim())});
	const stored = doc.stored.replaceAll(${JSON.stringify(from)}, ${JSON.stringify(to)});
	const packed = new Uint8Array(await new Response(
		new Blob([stored]).stream().pipeThrough(new CompressionStream('deflate-raw'))
	).arrayBuffer());
	const text = btoa(String.fromCharCode(...packed))
		.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
	location.hash = 'doc=1.' + text + ${JSON.stringify(beside)};
	const said = (await until(() => by('bad-link'))) !== null;
	return { moved: stored !== doc.stored, said, holds: holds(${JSON.stringify(FIRST.trim())}) };
`);

const FOLLOW_A_LINK_NOWHERE = follow('showcase@', 'nowhere@');

/** A link to other words than the ones its `id` is the digest of, as a typo in it makes. */
const FOLLOW_A_DAMAGED_LINK = follow(FIRST.trim(), ELSEWHERE, '&id=0');

/** Start a new document, then list the drawer over it. */
const LEAVE_AND_LIST = inPage(`
	by('documents').click();
	(await until(() => by('drawer-new'))).click();
	await new Promise((wake) => requestAnimationFrame(wake));
	by('drawer-form')?.click();
	await until(() => !by('doc-name') && field());
	by('documents').click();
	return (await until(() => by('drawer-open'))) !== null;
`);

/** Save the listed document as another tab would, then open it from the list. */
const OPEN_ONE_SAVED_SINCE = inPage(`
	const doc = await saved(${JSON.stringify(FIRST.trim())});
	const stored = doc.stored.replaceAll(${JSON.stringify(FIRST.trim())}, ${JSON.stringify(ELSEWHERE)});
	await drawer('readwrite', (s) => s.put({ ...doc, stored }));
	by('drawer-open').click();
	return (await until(() => by('doc-name') && holds(${JSON.stringify(ELSEWHERE)}))) !== null;
`);

/** Put `beside` after the page's address, for a reload to boot on. */
const address = (beside: string): string =>
	inPage(
		`history.replaceState(null, '', location.pathname + ${JSON.stringify(beside)}); return true;`
	);

const BOOTED = inPage(`
	await until(() => field() && !by('phase'));
	return {
		kept: by('doc-name') !== null,
		badLink: by('bad-link') !== null,
		missed: by('missed') !== null
	};
`);

interface Booted {
	kept: boolean;
	badLink: boolean;
	missed: boolean;
}

interface Followed {
	moved: boolean;
	said: boolean;
	holds: boolean;
}

const temp = scratch('quillmark-switch-');
let server: Server | undefined;

let first: boolean;
let followed: Followed;
let second: boolean;
let damaged: Followed;
let listed: boolean;
let elsewhere: boolean;
let onDamaged: Booted;
let onAnother: Booted;

beforeAll(async () => {
	const collection = await temp.collection();
	const site = join(await temp.dir(), 'site');
	await run(process.execPath, [BIN, 'build', '--out', site], { cwd: collection });
	server = createStaticServer([{ prefix: '', root: site }]);
	const url = `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}/`;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		await page.evaluate(AIM);
		await page.type(FIRST);
		first = await page.evaluate<boolean>(SAVED(FIRST));
		followed = await page.evaluate<Followed>(FOLLOW_A_LINK_NOWHERE);
		await page.evaluate(AIM);
		await page.type(SECOND);
		second = await page.evaluate<boolean>(SAVED(SECOND));
		damaged = await page.evaluate<Followed>(FOLLOW_A_DAMAGED_LINK);
		listed = await page.evaluate<boolean>(LEAVE_AND_LIST);
		elsewhere = await page.evaluate<boolean>(OPEN_ONE_SAVED_SINCE);
		await page.evaluate(address('#doc=1.damaged&id=0'));
		await page.reload();
		onDamaged = await page.evaluate<Booted>(BOOTED);
		await page.evaluate(address('?quill=nowhere'));
		await page.reload();
		onAnother = await page.evaluate<Booted>(BOOTED);
	});
}, LOAD_MS);

afterAll(async () => {
	server?.close();
	await temp.cleanup();
});

describe('opening over a kept document', () => {
	it('keeps the document on screen saving where a link does not open', () => {
		expect(first, 'the first edit is saved').toBe(true);
		expect(followed.moved, 'the link names another form').toBe(true);
		expect(followed.said, 'the head says the link did not open').toBe(true);
		expect(followed.holds, 'the document stays on screen').toBe(true);
		expect(second, 'an edit after it is saved').toBe(true);
	});

	it('opens nothing from a link that does not carry the document it names', () => {
		expect(damaged.moved, 'the link carries other words').toBe(true);
		expect(damaged.said, 'the head says the link did not open').toBe(true);
		expect(damaged.holds, 'the document stays on screen').toBe(true);
	});

	it('says a link was damaged over the document that boots in its place', () => {
		expect(onDamaged.kept, 'the reader’s document opens').toBe(true);
		expect(onDamaged.badLink, 'the head says the link did not open').toBe(true);
	});

	it('does not answer an address naming another form with this tab’s document', () => {
		expect(onAnother.kept).toBe(false);
		expect(onAnother.missed, 'the head says the form is not served').toBe(true);
	});

	it('opens a document as another tab last saved it, not as the drawer listed it', () => {
		expect(listed, 'the drawer lists it').toBe(true);
		expect(elsewhere, 'the other tab’s words are on screen').toBe(true);
	});
});
