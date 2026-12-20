/**
 * The app's pictures as a reader meets them (INVARIANTS §"A picture stays in the browser that
 * added it"): a public build of a quill with an `image` field, served and driven in one browser
 * profile, through a picture chosen, a reload, and a file that is no picture.
 *
 * What it may assert is what TESTING.md §Assertions allows: presence against absence.
 *
 * It runs against `dist/`, so it needs the package built, both halves.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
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

const LOAD_MS = 120_000;

const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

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
	const picker = () => document.querySelector('.qm-pane .qm-image-file');
	const drawn = () => document.querySelector('.qm-pane .qm-image-frame img[src^="blob:"]');
	const choose = (file) => {
		const at = picker();
		const list = new DataTransfer();
		list.items.add(file);
		at.files = list.files;
		at.dispatchEvent(new Event('change', { bubbles: true }));
	};
`;

interface Seen {
	picker: boolean;
	drawn: boolean;
	kept: boolean;
}

const OPENED = `(async () => {
	${PRELUDE}
	return { picker: (await until(picker)) !== null, drawn: drawn() !== null, kept: by('doc-name') !== null };
})()`;

const CHOSEN = `(async () => {
	${PRELUDE}
	await until(picker);
	const bytes = Uint8Array.from(atob(${JSON.stringify(PNG_BASE64)}), (c) => c.charCodeAt(0));
	choose(new File([bytes], 'photo.png', { type: 'image/png' }));
	const shown = (await until(drawn)) !== null;
	const named = (await until(() => by('doc-name'))) !== null;
	await new Promise((wake) => setTimeout(wake, 1000));
	return { picker: true, drawn: shown, kept: named };
})()`;

const RELOADED = `(async () => {
	${PRELUDE}
	return { picker: (await until(picker)) !== null, drawn: (await until(drawn)) !== null, kept: by('doc-name') !== null };
})()`;

const REFUSED = `(async () => {
	${PRELUDE}
	await until(picker);
	choose(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'photo.png', { type: 'image/png' }));
	return { said: (await until(() => by('bad-image'))) !== null, drawn: drawn() !== null };
})()`;

const temp = scratch('quillmark-images-');
let server: Server;

let opened: Seen;
let chosen: Seen;
let reloaded: Seen;
let refused: { said: boolean; drawn: boolean };

beforeAll(async () => {
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);

	const quill = await temp.dir();
	await writeFile(
		join(quill, 'Quill.yaml'),
		'quill:\n  name: pictured\n  version: 0.1.0\n  backend: typst\n  description: A photo\ntypst:\n  plate_file: main.typ\nschema:\n  main:\n    fields:\n      photo:\n        type: image\n'
	);
	await writeFile(
		join(quill, 'main.typ'),
		'#import "@local/quillmark-helper:0.2.0" as qm\n#qm.image(qm.data, "photo", decorative: true)\n'
	);
	const site = join(await temp.dir(), 'site');
	await run(process.execPath, [BIN, 'build', '--out', site], { cwd: quill });
	server = createStaticServer([{ prefix: '', root: site }]);
	const url = `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}/`;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		opened = await page.evaluate<Seen>(OPENED);
		chosen = await page.evaluate<Seen>(CHOSEN);
		await page.reload();
		reloaded = await page.evaluate<Seen>(RELOADED);
		refused = await page.evaluate<{ said: boolean; drawn: boolean }>(REFUSED);
	});
}, LOAD_MS);

afterAll(async () => {
	server?.close();
	await temp.cleanup();
});

describe("the app's pictures", () => {
	it('offers a picker on an image field', () => {
		expect(opened.picker).toBe(true);
		expect(opened.drawn, 'no picture before one is chosen').toBe(false);
	});

	it('draws a chosen picture and keeps the document', () => {
		expect(chosen.drawn).toBe(true);
		expect(chosen.kept, 'the head names the document').toBe(true);
	});

	it('draws the picture again after a reload', () => {
		expect(reloaded.kept).toBe(true);
		expect(reloaded.drawn).toBe(true);
	});

	it('refuses a file that is no PNG or JPEG, and says so', () => {
		expect(refused.said).toBe(true);
		expect(refused.drawn, 'the picture already there stays').toBe(true);
	});
});
