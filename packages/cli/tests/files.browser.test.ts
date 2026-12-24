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

const HEAD_OF = `async (url) =>
	String.fromCharCode(...new Uint8Array(await (await fetch(url)).arrayBuffer()).slice(0, 5))`;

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
	return { times: sent.length, head: await (${HEAD_OF})(sent[0]) };
`);

/** Print where the browser frames no PDF: whether the tab opened in the press, before the PDF was
 *  there, and what it was then sent to. */
const PRINT_TAB = inPage(`
	Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false, configurable: true });
	const tab = { location: { href: '' }, close() {} };
	let times = 0;
	window.open = () => (times++, tab);
	by('print').click();
	const inPress = times === 1 && !tab.location.href;
	await until(() => tab.location.href);
	return { inPress, times, head: await (${HEAD_OF})(tab.location.href) };
`);

/** Print on a touch device whose press ran out while the PDF rendered, then the offered press. */
const PRINT_LATE = inPage(`
	const match = window.matchMedia;
	window.matchMedia = (query) => query === '(pointer: coarse)' ? { matches: true } : match.call(window, query);
	navigator.canShare = () => true;
	const shared = [];
	navigator.share = async ({ files }) => {
		shared.push(files[0]);
		if (shared.length === 1) throw new DOMException('late', 'NotAllowedError');
	};
	by('print').click();
	(await until(() => by('toast-act')))?.click();
	await until(() => shared.length > 1);
	return { times: shared.length, head: (await shared.at(-1).text()).slice(0, 5) };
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

		const pdf = { times: 1, head: '%PDF-' };
		expect(await page.evaluate(PRINT), 'print sends the PDF once').toEqual(pdf);
		expect(await page.evaluate(PRINT_TAB), 'a tab opens in the press').toEqual({
			...pdf,
			inPress: true
		});
		expect(await page.evaluate(PRINT_LATE), 'a late share is offered again').toEqual({
			...pdf,
			times: 2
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
