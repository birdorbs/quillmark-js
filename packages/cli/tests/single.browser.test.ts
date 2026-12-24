/**
 * The page `build --single-file` writes, opened from disk with no server (INVARIANTS §"The single
 * file carries its files").
 */

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { MARK } from '../src/app/out.js';
import { AIM, WINDOW, inPage, temp } from './helpers/app.js';
import { quillmark } from './helpers/bin.js';

const TYPED = ' carried-in-the-file';

/** `renders` is the render build loaded, and `math` a face the sheet names, which no `fetch` of
 *  the page's own answers. */
const SEEN = inPage(`
	const opened = (await until(field)) !== null;
	return {
		opened,
		renders: (await until(() => by('download-doc')?.disabled === false)) !== null,
		math: await document.fonts.load('1em KaTeX_Main').then((f) => f.length > 0, () => false),
		link: by('copy-link') !== null,
		kept: by('doc-name') !== null,
		holds: holds(${JSON.stringify(TYPED)})
	};
`);

it('opens from disk on what it carries, and keeps an edit across a reload', async () => {
	const out = join(await temp.dir(), 'single');
	await quillmark(['build', '--single-file', '--out', out], await temp.collection());
	expect((await readdir(out)).sort()).toEqual([MARK, 'index.html'].sort());

	await visit(pathToFileURL(join(out, 'index.html')).href, WINDOW, async (page) => {
		// A page on disk has no address to send, so it offers no link.
		const opened = { opened: true, renders: true, math: true, link: false };
		expect(await page.evaluate(SEEN)).toEqual({ ...opened, kept: false, holds: false });
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		expect(
			await page.evaluate(inPage(`return (await until(() => by('doc-name'))) !== null;`))
		).toBe(true);
		await page.reload();
		expect(await page.evaluate(SEEN)).toEqual({ ...opened, kept: true, holds: true });
	});
});
