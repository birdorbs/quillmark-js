/**
 * The single file as a reader meets it (INVARIANTS §"The single file carries its files"): the
 * page `build --single-file` writes, opened from disk with no server, driven through an edit
 * and a reload in one browser profile.
 *
 * What it may assert is what TESTING.md §Assertions allows: presence against absence. The one
 * value it compares is the text it typed itself.
 *
 * It runs against `dist/`, so it needs the package built, both halves and the single client.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scratch } from './helpers/collection.js';
import { visit, type Page } from '../../../scripts/browser.mjs';
import { MARK } from '../src/app/out.js';

const run = promisify(execFile);

const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));

/** A build, a browser start, a wasm load from the page's own bytes, and the steps below. */
const LOAD_MS = 180_000;

/** What the test types, as nothing in an example reads. */
const TYPED = ' carried-in-the-file';

const PRELUDE = `
	const until = async (find) => {
		const deadline = Date.now() + 60000;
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

interface Seen {
	opened: boolean;
	renders: boolean;
	math: boolean;
	link: boolean;
	kept: boolean;
	holds: boolean;
}

const SEEN = `(async () => {
	${PRELUDE}
	const opened = (await until(field)) !== null;
	const renders = (await until(() => {
		const at = by('download-doc');
		return at !== null && !at.disabled;
	})) !== null;
	const math = await document.fonts.load('1em KaTeX_Main').then((f) => f.length > 0, () => false);
	return { opened, renders, math, link: by('copy-link') !== null, kept: by('doc-name') !== null, holds: holds() };
})()`;

const AIM = `(async () => {
	${PRELUDE}
	const at = await until(field);
	at.focus();
	getSelection().selectAllChildren(at);
	getSelection().collapseToEnd();
	return document.activeElement === at;
})()`;

/** The edit's first keep lands in the drawer, which names the document in the head. */
const KEPT = `(async () => {
	${PRELUDE}
	await until(() => by('doc-name'));
	await until(holds);
	return { opened: true, renders: true, math: true, link: by('copy-link') !== null, kept: by('doc-name') !== null, holds: holds() };
})()`;

const temp = scratch('quillmark-single-');

let written: string[];
let first: Seen;
let aimed: boolean;
let edited: Seen;
let reloaded: Seen;

beforeAll(async () => {
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);

	const collection = await temp.collection();
	const out = join(await temp.dir(), 'single');
	await run(process.execPath, [BIN, 'build', '--single-file', '--out', out], { cwd: collection });
	written = await readdir(out);
	const url = pathToFileURL(join(out, 'index.html')).href;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		first = await page.evaluate<Seen>(SEEN);
		aimed = await page.evaluate<boolean>(AIM);
		await page.type(TYPED);
		edited = await page.evaluate<Seen>(KEPT);
		await page.reload();
		reloaded = await page.evaluate<Seen>(SEEN);
	});
}, LOAD_MS);

afterAll(async () => {
	await temp.cleanup();
});

describe('the single file', () => {
	it('is one page, nothing beside it but the mark', () => {
		expect(written.sort()).toEqual([MARK, 'index.html'].sort());
	});

	it('opens from disk on its quills, and renders from the wasm and fonts it carries', () => {
		expect(first.opened, 'the form opens').toBe(true);
		expect(first.renders, 'the render build loads').toBe(true);
	});

	it('holds the faces its sheet names, which no `fetch` of its own answers', () => {
		expect(first.math).toBe(true);
	});

	it('offers no link, since a page on disk has no address to send', () => {
		expect(first.link).toBe(false);
	});

	it('keeps the edited document across a reload', () => {
		expect(aimed, 'a field takes the caret').toBe(true);
		expect(edited.kept, 'the edit is kept').toBe(true);
		expect(reloaded.kept).toBe(true);
		expect(reloaded.holds).toBe(true);
	});
});
