/** A file asked for while a field is still being typed in (INVARIANTS §"No file leaves with a value
 *  the form does not show"). */

import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM_AT_A_NUMBER, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

/** Take each PDF sent to print, and wait for the page to be ready to send one. */
const CATCH = inPage(`
	window.sent = [];
	document.addEventListener('load', (event) => {
		const frame = event.target;
		if (!(frame instanceof HTMLIFrameElement)) return;
		frame.contentWindow.print = () => {};
		window.sent.push(fetch(frame.src).then((got) => got.text()));
	}, true);
	return (await until(() => by('print')?.disabled === false)) !== null;
`);

/** Press the print key where the focus is, and answer the PDF it sent, or null where a field to
 *  fix took the focus in its place. */
const PRINT = inPage(`
	const before = window.sent.length;
	const key = { key: 'p', ctrlKey: true, bubbles: true, cancelable: true };
	document.activeElement.dispatchEvent(new KeyboardEvent('keydown', key));
	await until(() => window.sent.length > before || by('fix'));
	return window.sent[before] ?? null;
`);

const REST = inPage('await pause(1500);');

it('prints the number still being typed, and nothing where it is refused', async () => {
	await visit(await serveApp(await temp.collection()), WINDOW, async (page) => {
		expect(await page.evaluate(CATCH)).toBe(true);
		const before = await page.evaluate(PRINT);
		expect(before, 'an untouched form prints').not.toBeNull();

		expect(await page.evaluate(AIM_AT_A_NUMBER), 'a number takes the caret').toBe(true);
		await page.type('7319');
		const typed = await page.evaluate(PRINT);
		expect(typed).not.toBe(before);
		await page.evaluate(REST);
		expect(typed, 'the page once it has settled').toBe(await page.evaluate(PRINT));

		await page.evaluate(AIM_AT_A_NUMBER);
		await page.type('7319 birds');
		expect(await page.evaluate(PRINT)).toBeNull();
	});
});
