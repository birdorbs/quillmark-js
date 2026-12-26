/**
 * What the app does with the reader's document while another is opened over it (INVARIANTS
 * §"The app keeps what the reader edits").
 */

import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, SAVED, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

/** What the test types, before the failed link and after it. */
const FIRST = 'typed-before';
const SECOND = ' typed-after';
/** What the other tab saves in place of the first, as long as it, so no mark's range moves. */
const ELSEWHERE = 'saved-beyond';

/** Follow a link to a document no server holds. */
const FOLLOW = inPage(`
	location.hash = 'd=gone';
	const said = (await until(() => by('bad-link'))) !== null;
	return { said, holds: holds('${FIRST}') };
`);

/** Start a new document, then list the drawer over it. */
const LEAVE_AND_LIST = inPage(`
	by('documents').click();
	(await until(() => by('drawer-new'))).click();
	await new Promise((wake) => requestAnimationFrame(wake));
	by('drawer-form')?.click();
	await until(() => !kept() && field());
	by('documents').click();
	return (await until(() => by('drawer-open'))) !== null;
`);

/** Save the listed document as another tab would, then open it from the list. */
const OPEN_ONE_SAVED_SINCE = inPage(`
	const doc = await saved('${FIRST}');
	const stored = doc.stored.replaceAll('${FIRST}', '${ELSEWHERE}');
	await drawer('readwrite', (s) => s.put({ ...doc, stored }));
	by('drawer-open').click();
	return (await until(() => kept() && holds('${ELSEWHERE}'))) !== null;
`);

/** Put `beside` after the page's address, for a reload to boot on. */
const address = (beside: string): string =>
	inPage(`history.replaceState(null, '', location.pathname + '${beside}');`);

const BOOTED = inPage(`
	await until(() => field() && !by('phase'));
	return {
		kept: kept(),
		badLink: by('bad-link') !== null,
		missed: by('missed') !== null
	};
`);

it('keeps the document on screen, or in the drawer, whatever is opened over it', async () => {
	await visit(await serveApp(await temp.collection()), WINDOW, async (page) => {
		await page.evaluate(AIM);
		await page.type(` ${FIRST}`);
		expect(await page.evaluate(SAVED(FIRST)), 'the first edit is saved').toBe(true);

		expect(await page.evaluate(FOLLOW), 'a link that opens nothing is said, over it').toEqual({
			said: true,
			holds: true
		});
		await page.evaluate(AIM);
		await page.type(SECOND);
		expect(await page.evaluate(SAVED(SECOND)), 'which goes on saving').toBe(true);

		expect(await page.evaluate(LEAVE_AND_LIST), 'the drawer lists it').toBe(true);
		expect(
			await page.evaluate(OPEN_ONE_SAVED_SINCE),
			'it opens as another tab last saved it, not as the drawer listed it'
		).toBe(true);

		await page.evaluate(address('#d=gone'));
		await page.reload();
		expect(await page.evaluate(BOOTED), 'an expired link boots on it, and says so').toMatchObject({
			kept: true,
			badLink: true
		});
		await page.evaluate(address('?quill=nowhere'));
		await page.reload();
		expect(await page.evaluate(BOOTED), 'an address naming another form does not').toMatchObject({
			kept: false,
			missed: true
		});
	});
});
