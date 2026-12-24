/** A PDF form in the app (INVARIANTS §"A PDF form opens as every other quill does"). */

import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const FORM = fileURLToPath(new URL('../../harness/showcase/sample_form', import.meta.url));

const SHEET = `document.querySelector('.qm-preview canvas')`;

/** Put the caret in the form's first field, and keep the page as it was drawn before it. */
const OPENED = inPage(`
	const at = await until(() => document.querySelector('.qm-editor [contenteditable="true"]'));
	const inked = () => {
		const at = ${SHEET};
		if (!at?.width) return false;
		const { data } = at.getContext('2d').getImageData(0, 0, at.width, at.height);
		return data.some((v, i) => i % 4 === 0 && v < 128 && data[i + 3] > 0);
	};
	const page = (await until(inked)) !== null;
	window.before = ${SHEET}.toDataURL();
	at?.focus();
	return {
		editor: at !== null && document.activeElement === at,
		page,
		boxes: document.querySelector('.qm-preview').querySelectorAll('input, button.qm-fill-stop').length
	};
`);

const PRINTED = inPage(`
	return (await until(() => ${SHEET}.toDataURL() !== window.before)) !== null;
`);

it('opens in the editor beside its page, which prints what is typed and has no box to type in', async () => {
	const root = await temp.dir();
	await cp(FORM, join(root, 'quills', 'sample_form'), { recursive: true });
	await visit(await serveApp(root), WINDOW, async (page) => {
		expect(await page.evaluate(OPENED)).toEqual({ editor: true, page: true, boxes: 0 });
		await page.type('Dwight Space');
		expect(await page.evaluate(PRINTED)).toBe(true);
	});
});
