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

/** Follow a link to the document on screen with `from` in it read as `to`, and `beside` after
 *  its payload. */
const follow = (from: string, to: string, beside = ''): string =>
	inPage(`
	const doc = await saved('${FIRST}');
	const stored = doc.stored.replaceAll('${from}', '${to}');
	const packed = new Uint8Array(await new Response(
		new Blob([stored]).stream().pipeThrough(new CompressionStream('deflate-raw'))
	).arrayBuffer());
	const text = btoa(String.fromCharCode(...packed))
		.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
	location.hash = 'doc=1.' + text + '${beside}';
	const said = (await until(() => by('bad-link'))) !== null;
	return { moved: stored !== doc.stored, said, holds: holds('${FIRST}') };
`);

/** Start a new document, then list the drawer over it. */
const LEAVE_AND_LIST = inPage(`
	by('documents').click();
	(await until(() => by('drawer-new'))).click();
	await new Promise((wake) => requestAnimationFrame(wake));
	by('drawer-form')?.click();
	await until(() => !by('doc-name') && field());
	by('documents').click();
	return (await until(() => by('drawer-open'))) !== null;
`);

/** Save the listed document as another tab would, then open it from the list. */
const OPEN_ONE_SAVED_SINCE = inPage(`
	const doc = await saved('${FIRST}');
	const stored = doc.stored.replaceAll('${FIRST}', '${ELSEWHERE}');
	await drawer('readwrite', (s) => s.put({ ...doc, stored }));
	by('drawer-open').click();
	return (await until(() => by('doc-name') && holds('${ELSEWHERE}'))) !== null;
`);

/** Put `beside` after the page's address, for a reload to boot on. */
const address = (beside: string): string =>
	inPage(`history.replaceState(null, '', location.pathname + '${beside}');`);

const BOOTED = inPage(`
	await until(() => field() && !by('phase'));
	return {
		kept: by('doc-name') !== null,
		badLink: by('bad-link') !== null,
		missed: by('missed') !== null
	};
`);

it('keeps the document on screen, or in the drawer, whatever is opened over it', async () => {
	await visit(await serveApp(await temp.collection()), WINDOW, async (page) => {
		await page.evaluate(AIM);
		await page.type(` ${FIRST}`);
		expect(await page.evaluate(SAVED(FIRST)), 'the first edit is saved').toBe(true);

		const stayed = { moved: true, said: true, holds: true };
		expect(
			await page.evaluate(follow('showcase@', 'nowhere@')),
			'a link to a form not served is said, over the document'
		).toEqual(stayed);
		await page.evaluate(AIM);
		await page.type(SECOND);
		expect(await page.evaluate(SAVED(SECOND)), 'which goes on saving').toBe(true);
		// Other words than the ones the link's `id` is the digest of, as a typo in it makes.
		expect(
			await page.evaluate(follow(FIRST, ELSEWHERE, '&id=0')),
			'a damaged link opens nothing'
		).toEqual(stayed);

		expect(await page.evaluate(LEAVE_AND_LIST), 'the drawer lists it').toBe(true);
		expect(
			await page.evaluate(OPEN_ONE_SAVED_SINCE),
			'it opens as another tab last saved it, not as the drawer listed it'
		).toBe(true);

		await page.evaluate(address('#doc=1.damaged&id=0'));
		await page.reload();
		expect(await page.evaluate(BOOTED), 'a damaged link boots on it, and says so').toMatchObject({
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
