/** The app with `web.documents` off (INVARIANTS §"`web.documents: false` is an app that keeps
 *  nothing"). */

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const TYPED = ' held-by-the-tab';
const HOLDS = `holds(${JSON.stringify(TYPED)})`;

const SEEN = inPage(`
	await until(field);
	await pause(1000);
	return {
		drawer: by('documents') !== null,
		named: by('doc-name') !== null,
		file: by('save-file') !== null,
		link: by('copy-link') !== null,
		stored: (await indexedDB.databases()).length > 0,
		holds: ${HOLDS}
	};
`);

const AWAY_AND_BACK = inPage(`
	const choose = async (name) => {
		const before = pane();
		const select = by('pick-quill');
		select.value = name;
		select.dispatchEvent(new Event('change', { bubbles: true }));
		await until(() => pane() !== before && field());
	};
	const select = by('pick-quill');
	const first = select.value;
	await choose([...select.options].map((o) => o.value).find((name) => name !== first));
	const away = ${HOLDS};
	await choose(first);
	return { away, back: ${HOLDS} };
`);

it('holds an edit in the tab until a reload, and offers nothing that would keep it', async () => {
	const collection = await temp.collection();
	await writeFile(join(collection, 'app.yaml'), 'web: { documents: false }\n');
	const url = await serveApp(collection, '', ['--drafts']);

	await visit(url, WINDOW, async (page) => {
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		const bare = { drawer: false, named: false, file: false, link: true, stored: false };
		expect(await page.evaluate(SEEN)).toEqual({ ...bare, holds: true });
		expect(await page.evaluate(AWAY_AND_BACK)).toEqual({ away: false, back: true });
		await page.reload();
		expect(await page.evaluate(SEEN)).toEqual({ ...bare, holds: false });
	});
	await visit(url, { width: 390, height: 844 }, async (page) => {
		expect(
			await page.evaluate(
				inPage(`return (await until(() => by('show-preview'))).getAttribute('aria-checked');`)
			),
			'one pane leads with the page'
		).toBe('true');
	});
});
