/**
 * The author's page over `serve --watch` (INVARIANTS §"The app keeps what the reader edits"): the
 * example follows its template until an edit, and the edited document outlives a reload, a
 * template that does not load and a new version of it.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, SAVED, WINDOW, inPage, temp } from './helpers/app.js';
import { quillmark, serving, stopServers } from './helpers/bin.js';

const TYPED = ' kept-by-the-author';
const REVISED = 'Head office has asked again';

afterAll(stopServers);

const HOLDS = (text: string, kept: boolean): string =>
	inPage(
		`return (await until(() => field() && kept() === ${kept} && holds(${JSON.stringify(text)}))) !== null;`
	);
const AT = (version: string): string =>
	inPage(
		`return (await until(() => field() && by('pick-version')?.textContent === '${version}')) !== null;`
	);
/** Asked without `inPage`, which waits for the pane this has none of. */
const SHUT = `(async () => {
	for (const until = Date.now() + 30000; Date.now() < until; ) {
		if (document.querySelector('[data-testid="reason"]') && !document.querySelector('.qm-pane'))
			return true;
		await new Promise((wake) => setTimeout(wake, 50));
	}
	return false;
})()`;
const NEW = inPage(`
	by('documents').click();
	(await until(() => by('drawer-new'))).click();
	return true;
`);

it('keeps an edited document as its template changes, and an untouched one follows the example', async () => {
	const cwd = await temp.dir();
	await quillmark(['init', 'letter'], cwd);
	const yaml = join(cwd, 'letter', 'Quill.yaml');
	const first = await readFile(yaml, 'utf8');
	const revised = first.replace('Head office has asked', REVISED);
	const { url } = await serving(['serve', 'letter', '--watch'], cwd);
	await visit(url.href, WINDOW, async (page) => {
		expect(await page.evaluate(AIM)).toBe(true);
		await writeFile(yaml, revised);
		expect(await page.evaluate(HOLDS(REVISED, false)), 'the example follows').toBe(true);

		expect(await page.evaluate(AIM)).toBe(true);
		await page.type(TYPED);
		expect(await page.evaluate(SAVED(TYPED)), 'an edit is saved').toBe(true);
		await page.reload();
		expect(await page.evaluate(HOLDS(TYPED, true)), 'a reload returns it').toBe(true);

		await writeFile(yaml, revised.replace('type: date', 'type: nonsense'));
		expect(await page.evaluate(SHUT), 'a template that does not load says so').toBe(true);
		await page.reload();
		expect(await page.evaluate(SHUT)).toBe(true);
		await writeFile(yaml, revised.replace('version: 0.1.0', 'version: 0.2.0'));
		expect(await page.evaluate(AT('0.2.0'))).toBe(true);
		expect(await page.evaluate(HOLDS(TYPED, true)), 'it crosses to the new version').toBe(true);

		await page.evaluate(NEW);
		expect(await page.evaluate(HOLDS(REVISED, false)), 'New opens the example').toBe(true);
		await page.reload();
		expect(await page.evaluate(HOLDS(REVISED, false)), 'a reload stays on it').toBe(true);
	});
});
