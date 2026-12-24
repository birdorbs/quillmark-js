/**
 * The app's drawer as a reader meets it (INVARIANTS §"The app keeps what the reader edits"): one
 * browser profile driven through the first edit, a reload, and a delete taken back.
 */

import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, SAVED, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const TYPED = ' kept-by-the-drawer';
const HOLDS = `holds(${JSON.stringify(TYPED)})`;

const SEEN = inPage(`
	const mounted = (await until(field)) !== null;
	return { mounted, kept: by('doc-name') !== null, holds: ${HOLDS} };
`);

/** Open the drawer and list its documents by whether each is marked as on screen. */
const LISTED = inPage(`
	if (by('drawer') === null) by('documents').click();
	await until(() => by('drawer'));
	await new Promise((wake) => requestAnimationFrame(wake));
	return [...document.querySelectorAll('[data-testid="drawer-open"]')]
		.map((row) => row.getAttribute('aria-current') === 'true');
`);

/** What a delete or its undo leaves; `focused` where the control pressed is gone. */
const LEFT = `{
	toast: by('undo-toast') !== null,
	rows: document.querySelectorAll('[data-testid="drawer-open"]').length,
	kept: by('doc-name') !== null,
	holds: ${HOLDS},
	focused: (await until(() => document.activeElement !== document.body)) !== null
}`;

/** Delete the document from its ⋯ menu, as a hand does. */
const DELETE = inPage(`
	by('drawer-more').focus();
	by('drawer-more').click();
	(await until(() => document.querySelector(':popover-open [data-testid="drawer-delete"]'))).click();
	await until(() => by('undo-toast') && !by('doc-name') && field());
	return ${LEFT};
`);

/** Copy link's message, with Undo still offered beside it. */
const COPY = inPage(`
	Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
	by('copy-link').click();
	return { said: (await until(() => by('toast'))) !== null, undo: by('undo') !== null };
`);

const UNDO = inPage(`
	by('undo').focus();
	by('undo').click();
	await until(() => by('doc-name') && ${HOLDS});
	return ${LEFT};
`);

/** Reopen the kept document from the drawer, after New put the example in its place. */
const REOPEN = inPage(`
	by('drawer-new').click();
	await until(() => by('drawer-form') || !by('drawer'));
	by('drawer-form')?.click();
	await until(() => !by('doc-name') && field());
	by('documents').click();
	(await until(() => by('drawer-open'))).focus();
	by('drawer-open').click();
	await until(() => by('doc-name'));
	return (await until(() => document.activeElement !== document.body)) !== null;
`);

/** Pick the document already on screen, which closes the drawer and opens nothing. */
const REPICK = inPage(`
	if (by('drawer') === null) by('documents').click();
	(await until(() => document.querySelector('[data-testid="drawer-open"][aria-current="true"]'))).focus();
	document.activeElement.click();
	await until(() => !by('drawer'));
	return (await until(() => document.activeElement !== document.body)) !== null;
`);

it('keeps a document from its first edit, across a reload, a delete and its undo', async () => {
	// Below the root, as a project page is: the drawer's database is named by its base.
	const url = await serveApp(await temp.collection(), '/quillmark-js/app');
	await visit(url, WINDOW, async (page) => {
		expect(await page.evaluate(SEEN), 'nothing is kept before an edit').toEqual({
			mounted: true,
			kept: false,
			holds: false
		});

		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		expect(await page.evaluate(SAVED(TYPED)), 'autosave keeps the edit').toBe(true);
		const kept = { mounted: true, kept: true, holds: true };
		expect(await page.evaluate(SEEN), 'the head names the document').toEqual(kept);
		await page.reload();
		expect(await page.evaluate(SEEN), 'a reload comes back to it').toEqual(kept);
		expect(await page.evaluate(LISTED), 'the drawer marks it as on screen').toEqual([true]);

		expect(await page.evaluate(DELETE), 'the example opens, and Undo is offered').toEqual({
			toast: true,
			rows: 0,
			kept: false,
			holds: false,
			focused: true
		});
		expect(await page.evaluate(COPY), 'what Copy link says stands beside Undo').toEqual({
			said: true,
			undo: true
		});
		expect(await page.evaluate(UNDO), 'Undo brings it back').toEqual({
			toast: false,
			rows: 1,
			kept: true,
			holds: true,
			focused: true
		});

		expect(await page.evaluate(REOPEN), 'a document opened takes the focus').toBe(true);
		expect(await page.evaluate(REPICK), 'and so does the open one, picked').toBe(true);
		await page.reload();
		expect(await page.evaluate(SEEN), 'the undone delete stays undone').toEqual(kept);
	});
});
