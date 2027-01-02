/** The app with `web.save` off (INVARIANTS §"`web.save: false` is an app that keeps
 *  nothing"). */

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const TYPED = ' held-by-the-tab';
const HOLDS = `holds(${JSON.stringify(TYPED)})`;

/** Whether the browser asks before the page unloads. */
const ASKS = `!window.dispatchEvent(new Event('beforeunload', { cancelable: true }))`;

const SEEN = inPage(`
	await until(field);
	await pause(1000);
	return {
		drawer: by('documents') !== null,
		named: kept(),
		file: by('save-file') !== null,
		stored: (await indexedDB.databases()).length > 0,
		holds: ${HOLDS},
		asks: ${ASKS}
	};
`);

/** Download the document, and see whether the browser still asks. */
const DOWNLOAD = inPage(`
	(await until(() => by('download-doc')?.disabled === false && by('download-doc'))).click();
	return (await until(() => !${ASKS})) === null;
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

it('holds an edit in the tab until a reload, asks before leaving until it is downloaded, and offers nothing that would keep it', async () => {
	const collection = await temp.collection();
	await writeFile(join(collection, 'app.yaml'), 'web: { save: false }\n');
	const url = await serveApp(collection, '', ['--drafts']);

	await visit(url, WINDOW, async (page) => {
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		const bare = { drawer: false, named: false, file: false, stored: false };
		expect(await page.evaluate(SEEN)).toEqual({ ...bare, holds: true, asks: true });
		expect(await page.evaluate(AWAY_AND_BACK)).toEqual({ away: false, back: true });
		expect(await page.evaluate(DOWNLOAD), 'the browser asks after a download').toBe(false);
		await page.reload();
		expect(await page.evaluate(SEEN)).toEqual({ ...bare, holds: false, asks: false });
	});
});

it("opens a quill on the deployer's example, picked or reloaded", async () => {
	const collection = await temp.collection();
	const ours = 'Ours to open on.';
	await writeFile(join(collection, 'ours.md'), `~~~yaml\n$quill: showcase\n~~~\n\n${ours}\n`);
	await writeFile(
		join(collection, 'app.yaml'),
		'web: { save: false, examples: { showcase: ours.md } }\n'
	);
	const url = await serveApp(collection, '', ['--drafts']);

	await visit(url, WINDOW, async (page) => {
		const OPENS = inPage(`return (await until(() => holds(${JSON.stringify(ours)}))) !== null;`);
		expect(await page.evaluate(OPENS)).toBe(true);
		expect(await page.evaluate(AWAY_AND_BACK)).toEqual({ away: false, back: false });
		expect(await page.evaluate(OPENS)).toBe(true);
		await page.reload();
		expect(await page.evaluate(OPENS)).toBe(true);
	});
});
