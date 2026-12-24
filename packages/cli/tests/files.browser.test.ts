/**
 * The app's document file as a reader meets it (INVARIANTS §"A file carries the document"): a
 * public build served and driven in one browser profile, through an edit, Download editable copy, a
 * print, a delete, the file dropped back on the page, a file that is no document, and a reload.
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

/** What the test types, as nothing in an example reads. */
const TYPED = ' carried-by-the-file';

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
	const drop = (content, name) => {
		const carried = new DataTransfer();
		carried.items.add(new File([content], name, { type: 'application/json' }));
		const at = document.querySelector('.paint');
		for (const type of ['dragover', 'drop'])
			at.dispatchEvent(new DragEvent(type, { dataTransfer: carried, bubbles: true, cancelable: true }));
	};
`;

interface Seen {
	kept: boolean;
	holds: boolean;
	refused: boolean;
}

const SEEN = `(async () => {
	${PRELUDE}
	await until(field);
	return { kept: by('doc-name') !== null, holds: holds(), refused: by('bad-file') !== null };
})()`;

const AIM = `(async () => {
	${PRELUDE}
	const at = await until(field);
	at.focus();
	getSelection().selectAllChildren(at);
	getSelection().collapseToEnd();
	return document.activeElement === at;
})()`;

/** Download editable copy, with the download caught on its way out: the file's text and its name. */
const SAVE = `(async () => {
	${PRELUDE}
	await until(() => by('doc-name'));
	let blob;
	let name;
	const mint = URL.createObjectURL;
	URL.createObjectURL = (made) => ((blob = made), mint.call(URL, made));
	const click = HTMLAnchorElement.prototype.click;
	HTMLAnchorElement.prototype.click = function () {
		name = this.download;
	};
	by('save-file').click();
	URL.createObjectURL = mint;
	HTMLAnchorElement.prototype.click = click;
	return { text: blob ? await blob.text() : '', name: name ?? '' };
})()`;

/** Print, each way out of the page stubbed: what reached one is the PDF, never the page. */
const PRINT = `(async () => {
	${PRELUDE}
	const sent = [];
	document.addEventListener('load', (event) => {
		const frame = event.target;
		if (frame instanceof HTMLIFrameElement) frame.contentWindow.print = () => sent.push(frame.src);
	}, true);
	window.open = (url) => (sent.push(url), window);
	window.print = () => sent.push('the page');
	(await until(() => by('print')?.disabled === false && by('print'))).click();
	await until(() => sent.length);
	const bytes = new Uint8Array(await (await fetch(sent[0])).arrayBuffer());
	return { times: sent.length, head: String.fromCharCode(...bytes.slice(0, 5)) };
})()`;

/** Print where the browser frames no PDF: whether the tab opened in the press, before the PDF was
 *  there, and what it was then sent to. */
const PRINT_TAB = `(async () => {
	${PRELUDE}
	Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false, configurable: true });
	const tab = { location: { href: '' }, close() {} };
	let opened = 0;
	window.open = () => (opened++, tab);
	by('print').click();
	const inPress = opened === 1 && !tab.location.href;
	await until(() => tab.location.href);
	const bytes = new Uint8Array(await (await fetch(tab.location.href)).arrayBuffer());
	return { inPress, times: opened, head: String.fromCharCode(...bytes.slice(0, 5)) };
})()`;

/** Print on a touch device whose press ran out while the PDF rendered, then the offered press. */
const PRINT_LATE = `(async () => {
	${PRELUDE}
	const match = window.matchMedia;
	window.matchMedia = (query) => query === '(pointer: coarse)' ? { matches: true } : match.call(window, query);
	navigator.canShare = () => true;
	const shared = [];
	navigator.share = async ({ files }) => {
		shared.push(files[0]);
		if (shared.length === 1) throw new DOMException('late', 'NotAllowedError');
	};
	by('print').click();
	const offer = await until(() => by('toast-act'));
	offer?.click();
	await until(() => shared.length > 1);
	return { times: shared.length, head: (await shared.at(-1).text()).slice(0, 5) };
})()`;

/** Delete the document from the drawer, as a hand does, leaving the example on screen. */
const DELETE = `(async () => {
	${PRELUDE}
	by('documents').click();
	(await until(() => by('drawer-more'))).click();
	(await until(() => document.querySelector(':popover-open [data-testid="drawer-delete"]'))).click();
	await until(() => !by('doc-name'));
	await until(field);
	return { kept: by('doc-name') !== null, holds: holds(), refused: false };
})()`;

const dropped = (file: Saved): string => `(async () => {
	${PRELUDE}
	drop(${JSON.stringify(file.text)}, ${JSON.stringify(file.name)});
	await until(() => by('doc-name'));
	await until(holds);
	return { kept: by('doc-name') !== null, holds: holds(), refused: by('bad-file') !== null };
})()`;

const NOT_A_DOCUMENT = `(async () => {
	${PRELUDE}
	drop('{}', 'not-a-document.json');
	await until(() => by('bad-file'));
	return { kept: by('doc-name') !== null, holds: holds(), refused: by('bad-file') !== null };
})()`;

interface Saved {
	text: string;
	name: string;
}

const temp = scratch('quillmark-files-');
let server: Server;

let aimed: boolean;
let saved: Saved;
let printed: { times: number; head: string };
let tabbed: { inPress: boolean; times: number; head: string };
let late: { times: number; head: string };
let deleted: Seen;
let opened: Seen;
let refused: Seen;
let reloaded: Seen;

beforeAll(async () => {
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);

	const collection = await temp.collection();
	const site = join(await temp.dir(), 'site');
	await run(process.execPath, [BIN, 'build', '--out', site], { cwd: collection });
	server = createStaticServer([{ prefix: '/files', root: site }]);
	const url = `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}/files/`;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		aimed = await page.evaluate<boolean>(AIM);
		await page.type(TYPED);
		saved = await page.evaluate<Saved>(SAVE);
		printed = await page.evaluate<typeof printed>(PRINT);
		tabbed = await page.evaluate<typeof tabbed>(PRINT_TAB);
		late = await page.evaluate<typeof late>(PRINT_LATE);
		deleted = await page.evaluate<Seen>(DELETE);
		opened = await page.evaluate<Seen>(dropped(saved));
		refused = await page.evaluate<Seen>(NOT_A_DOCUMENT);
		await page.reload();
		reloaded = await page.evaluate<Seen>(SEEN);
	});
}, LOAD_MS);

afterAll(async () => {
	server?.close();
	await temp.cleanup();
});

describe("the app's document file", () => {
	it('saves the edited document as a file', () => {
		expect(aimed, 'a field takes the caret').toBe(true);
		expect(saved.text, 'the file carries the edit').toContain(TYPED.trim());
		expect(saved.name, 'the file is named').not.toBe('');
	});

	it('prints the document as its PDF, once', () => {
		expect(printed.times).toBe(1);
		expect(printed.head).toBe('%PDF-');
	});

	it('opens the print tab in the press, and sends it the PDF', () => {
		expect(tabbed.inPress).toBe(true);
		expect(tabbed.times).toBe(1);
		expect(tabbed.head).toBe('%PDF-');
	});

	it('offers a fresh press where the share sheet came too late', () => {
		expect(late.times).toBe(2);
		expect(late.head).toBe('%PDF-');
	});

	it('opens the file dropped on the page, kept, once the drawer has lost it', () => {
		expect(deleted.holds, 'the edit is off screen').toBe(false);
		expect(opened.holds, 'the file brings the edit back').toBe(true);
		expect(opened.kept, 'the head names the document').toBe(true);
		expect(opened.refused).toBe(false);
	});

	it('refuses a file that is no document, and keeps the one on screen', () => {
		expect(refused.refused, 'the head says so').toBe(true);
		expect(refused.holds).toBe(true);
	});

	it('keeps the opened file without an edit, across a reload', () => {
		expect(reloaded.kept).toBe(true);
		expect(reloaded.holds).toBe(true);
	});
});
