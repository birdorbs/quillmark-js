/**
 * The app's document file and its print as a reader meets them (INVARIANTS §"A file carries the
 * document"), driven in one browser profile.
 */

import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { AIM, WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const TYPED = ' carried-by-the-file';

const SEEN = `{
	kept: by('doc-name') !== null,
	holds: holds(${JSON.stringify(TYPED)}),
	refused: by('bad-file') !== null
}`;

/** Download editable copy, with the download caught on its way out: the file's text and its name. */
const SAVE = inPage(`
	await until(() => by('doc-name'));
	let blob;
	let name;
	const mint = URL.createObjectURL;
	URL.createObjectURL = (made) => ((blob = made), mint.call(URL, made));
	const click = HTMLAnchorElement.prototype.click;
	HTMLAnchorElement.prototype.click = function () {
		name = this.download;
	};
	by('save-file').click();
	URL.createObjectURL = mint;
	HTMLAnchorElement.prototype.click = click;
	return { text: blob ? await blob.text() : '', name: name ?? '' };
`);

/** Print, each way out of the page stubbed: what reached one is the PDF, never the page. */
const PRINT = inPage(`
	const sent = [];
	document.addEventListener('load', (event) => {
		const frame = event.target;
		if (frame instanceof HTMLIFrameElement) frame.contentWindow.print = () => sent.push(frame.src);
	}, true);
	window.open = (url) => (sent.push(url), window);
	window.print = () => sent.push('the page');
	(await until(() => by('print')?.disabled === false && by('print'))).click();
	await until(() => sent.length);
	return { times: sent.length, head: await (await fetch(sent[0])).text().then((t) => t.slice(0, 5)) };
`);

/** Delete the document from the drawer, leaving the example on screen. */
const DELETE = inPage(`
	by('documents').click();
	(await until(() => by('drawer-more'))).click();
	(await until(() => document.querySelector(':popover-open [data-testid="drawer-delete"]'))).click();
	await until(() => !by('doc-name') && field());
	return ${SEEN};
`);

/** Drop a file on the page, and wait for `settled`. */
const drop = (text: string, name: string, settled: string): string =>
	inPage(`
	const carried = new DataTransfer();
	carried.items.add(new File([${JSON.stringify(text)}], ${JSON.stringify(name)}, { type: 'application/json' }));
	const at = document.querySelector('.paint');
	for (const type of ['dragover', 'drop'])
		at.dispatchEvent(new DragEvent(type, { dataTransfer: carried, bubbles: true, cancelable: true }));
	await until(() => ${settled});
	return ${SEEN};
`);

it('saves the document as a file, prints it, and opens the file dropped back', async () => {
	await visit(await serveApp(await temp.collection()), WINDOW, async (page) => {
		expect(await page.evaluate(AIM), 'a field takes the caret').toBe(true);
		await page.type(TYPED);
		const saved = await page.evaluate<{ text: string; name: string }>(SAVE);
		expect(saved.text, 'the file carries the edit').toContain(TYPED.trim());
		expect(saved.name, 'the file is named').not.toBe('');

		expect(await page.evaluate(PRINT), 'print sends the PDF once').toEqual({
			times: 1,
			head: '%PDF-'
		});

		expect(await page.evaluate(DELETE)).toEqual({ kept: false, holds: false, refused: false });
		const opened = `by('doc-name') && holds(${JSON.stringify(TYPED)})`;
		const brought = { kept: true, holds: true, refused: false };
		expect(
			await page.evaluate(drop(saved.text, saved.name, opened)),
			'the file brings the edit back'
		).toEqual(brought);
		expect(
			await page.evaluate(drop('{}', 'not-a-document.json', `by('bad-file')`)),
			'a file that is no document leaves the one on screen'
		).toEqual({ ...brought, refused: true });
		await page.reload();
		expect(
			await page.evaluate(inPage(`await until(field); return ${SEEN};`)),
			'the opened file is kept without an edit'
		).toEqual(brought);
	});
});
