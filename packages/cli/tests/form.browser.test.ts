/**
 * A PDF form in the app (INVARIANTS §"A PDF form opens as every other quill does"): the editor
 * stands beside the page, what is typed into a field prints on it, and no box on the page takes
 * typing.
 *
 * It runs against `dist/`, so it needs the package built, both halves.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import { createStaticServer, listen } from '../src/serve/static.js';
import { scratch } from './helpers/collection.js';
import { visit, type Page } from '../../../scripts/browser.mjs';

const run = promisify(execFile);
const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));
const FORM = fileURLToPath(new URL('../../harness/showcase/sample_form', import.meta.url));

/** A build, a browser start, a wasm load, and the steps below. */
const LOAD_MS = 120_000;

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
	const sheet = () => document.querySelector('.qm-preview canvas');
	const inked = () => {
		const at = sheet();
		if (!at?.width) return false;
		const { data } = at.getContext('2d').getImageData(0, 0, at.width, at.height);
		return data.some((v, i) => i % 4 === 0 && v < 128 && data[i + 3] > 0);
	};
`;

/** Put the caret in the form's first field, and keep the page as it was drawn before it. */
const AIM = `(async () => {
	${PRELUDE}
	const at = await until(() => document.querySelector('.qm-editor [contenteditable="true"]'));
	const drawn = await until(inked);
	window.before = drawn && sheet().toDataURL();
	at?.focus();
	return {
		editor: at !== null && document.activeElement === at,
		page: drawn !== null,
		boxes: document.querySelector('.qm-preview').querySelectorAll('input, button.qm-fill-stop').length
	};
})()`;

const PRINTED = `(async () => {
	${PRELUDE}
	return (await until(() => sheet().toDataURL() !== window.before)) !== null;
})()`;

const temp = scratch('quillmark-form-');
let server: Server | undefined;

let opened: { editor: boolean; page: boolean; boxes: number };
let printed: boolean;

beforeAll(async () => {
	const root = await temp.dir();
	await cp(FORM, join(root, 'quills', 'sample_form'), { recursive: true });
	const site = join(root, 'site');
	await run(process.execPath, [BIN, 'build', '--out', site], { cwd: root });
	server = createStaticServer([{ prefix: '', root: site }]);
	const url = `http://127.0.0.1:${await listen(server, 0, '127.0.0.1')}/`;

	await visit(url, { width: 1280, height: 900 }, async (page: Page) => {
		opened = await page.evaluate(AIM);
		await page.type('Ada Lovelace');
		printed = await page.evaluate<boolean>(PRINTED);
	});
}, LOAD_MS);

afterAll(async () => {
	server?.close();
	await temp.cleanup();
});

describe('a PDF form in the app', () => {
	it('opens in the editor beside its page, with no box on the page to type in', () => {
		expect(opened).toEqual({ editor: true, page: true, boxes: 0 });
	});

	it('prints on the page what is typed in the editor', () => {
		expect(printed).toBe(true);
	});
});
