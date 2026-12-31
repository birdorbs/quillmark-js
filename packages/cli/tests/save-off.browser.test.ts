/** The app with `web.save` off (INVARIANTS §"`web.save: false` is an app that keeps
 *  nothing"). */

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const TYPED = ' held-by-the-tab';
const HOLDS = `holds(${JSON.stringify(TYPED)})`;

/** What tells a visitor the page will not keep their work: the head, and the browser's own
 *  question before it unloads. */
const WARNS = `{
	said: by('loose') !== null,
	asks: !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
}`;

const SEEN = inPage(`
	await until(field);
	await pause(1000);
	return {
		drawer: by('documents') !== null,
		named: kept(),
		file: by('save-file') !== null,
		stored: (await indexedDB.databases()).length > 0,
		holds: ${HOLDS},
		...${WARNS}
	};
`);

/** Download the document, and see whether the head and the browser still warn. */
const DOWNLOAD = inPage(`
	(await until(() => by('download-doc')?.disabled === false && by('download-doc'))).click();
	await until(() => !by('loose'));
	return ${WARNS};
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

it('holds an edit in the tab until a reload, warns until it is downloaded, and offers nothing that would keep it', async () => {
	const collection = await temp.collection();
	await writeFile(join(collection, 'app.yaml'), 'web: { save: false }\n');
	const url = await serveApp(collection, '', ['--drafts']);

	await visit(url, WINDOW, async (page) => {
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		const bare = { drawer: false, named: false, file: false, stored: false };
		const quiet = { said: false, asks: false };
		expect(await page.evaluate(SEEN)).toEqual({ ...bare, holds: true, said: true, asks: true });
		expect(await page.evaluate(AWAY_AND_BACK)).toEqual({ away: false, back: true });
		expect(await page.evaluate(DOWNLOAD)).toEqual(quiet);
		await page.reload();
		expect(await page.evaluate(SEEN)).toEqual({ ...bare, ...quiet, holds: false });
	});
});
