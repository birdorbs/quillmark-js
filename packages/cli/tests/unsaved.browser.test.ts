/**
 * What the app does with typing it has had no time or no room to save (INVARIANTS §"The app keeps
 * what the reader edits").
 */

import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, SAVED, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const FIRST = ' first-edit';
const TYPED = ' typed-then-reloaded';
const NUMBER = '7319';
const REFUSED = ' refused-then-left';

/** Whether the page shows `text`, once it has had time to. */
const shows = (text: string): string =>
	inPage(`return (await until(() => holds(${JSON.stringify(text)}))) !== null;`);

/** Open the form's sections until one holds a number, and select what it holds. */
const AIM_AT_A_NUMBER = inPage(`
	const number = () =>
		[...document.querySelectorAll('.qm-pane input[inputmode]')].find((at) => !at.closest('[inert]'));
	const shut = () => [...document.querySelectorAll('.qm-pane .qm-group-header[aria-expanded="false"]')];
	await until(() => number() || shut().length);
	for (const head of shut()) {
		if (number()) break;
		head.click();
		await pause(100);
	}
	number()?.focus();
	number()?.select();
	return number() !== undefined && document.activeElement === number();
`);

/** Fail every save, as a full store does, until the page heals it. */
const BREAK = inPage(`
	const put = IDBObjectStore.prototype.put;
	IDBObjectStore.prototype.put = function (...args) {
		const req = put.apply(this, args);
		this.transaction.abort();
		return req;
	};
	window.heal = () => void (IDBObjectStore.prototype.put = put);
`);

/** Whether the head comes to say the document is not saved, or to stop saying it. */
const unsaved = (says: boolean): string =>
	inPage(`return (await until(() => (by('unsaved') !== null) === ${says})) !== null;`);

/** Start a new document over the refused one, then open that one again from the drawer. */
const LEAVE_AND_RETURN = inPage(`
	const text = ${JSON.stringify(REFUSED)};
	by('documents').click();
	(await until(() => by('drawer-new'))).click();
	await new Promise((wake) => requestAnimationFrame(wake));
	by('drawer-form')?.click();
	const left = (await until(() => field() && !holds(text))) !== null;
	const said = (await until(() => by('unsaved'))) !== null;
	by('documents').click();
	(await until(() => by('drawer-open'))).click();
	const back = (await until(() => holds(text) && by('unsaved'))) !== null;
	return { left, said, back };
`);

it('loses no typing to a reload, a number half typed, or a browser that refuses the save', async () => {
	await visit(await serveApp(await temp.collection()), WINDOW, async (page) => {
		await page.evaluate(AIM);
		await page.type(FIRST);
		expect(await page.evaluate(SAVED(FIRST)), 'the first edit is kept').toBe(true);
		await page.evaluate(AIM);
		await page.type(TYPED);
		await page.reload();
		expect(await page.evaluate(shows(TYPED)), 'a reload right behind it').toBe(true);

		expect(await page.evaluate(AIM_AT_A_NUMBER), 'a number takes the caret').toBe(true);
		await page.type(NUMBER);
		await page.reload();
		expect(await page.evaluate(SAVED(NUMBER)), 'a number still being typed').toBe(true);

		await page.evaluate(BREAK);
		await page.evaluate(AIM);
		await page.type(REFUSED);
		expect(await page.evaluate(unsaved(true)), 'a refused save is said').toBe(true);
		expect(
			await page.evaluate(LEAVE_AND_RETURN),
			'and still is over another document, the drawer opening the first as it was left'
		).toEqual({ left: true, said: true, back: true });
		await page.evaluate(inPage('window.heal();'));
		await page.evaluate(AIM);
		await page.type(' again');
		expect(await page.evaluate(unsaved(false)), 'until there is room').toBe(true);
		await page.reload();
		expect(await page.evaluate(shows(REFUSED)), 'and a reload brings it back').toBe(true);
	});
});
