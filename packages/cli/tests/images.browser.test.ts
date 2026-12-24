/** The app's pictures as a reader meets them (INVARIANTS §"A picture stays in the browser that
 *  added it"). */

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { WINDOW, inPage, serveApp, temp } from './helpers/app.js';

const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const PICKER = `document.querySelector('.qm-pane .qm-image-file')`;
const DRAWN = `document.querySelector('.qm-pane .qm-image-frame img[src^="blob:"]')`;

/** Choose a file whose content is `content`, an expression, and wait for `settled`. */
const choose = (content: string, settled: string): string =>
	inPage(`
	const at = await until(() => ${PICKER});
	const list = new DataTransfer();
	list.items.add(new File([${content}], 'photo.png', { type: 'image/png' }));
	at.files = list.files;
	at.dispatchEvent(new Event('change', { bubbles: true }));
	const answered = (await until(() => ${settled})) !== null;
	await pause(1000);
	return { answered, drawn: ${DRAWN} !== null };
`);

it('draws a chosen picture, keeps it across a reload, and refuses a file that is none', async () => {
	const quill = await temp.dir();
	await writeFile(
		join(quill, 'Quill.yaml'),
		'quill:\n  name: pictured\n  version: 0.1.0\n  backend: typst\n  description: A photo\ntypst:\n  plate_file: main.typ\nschema:\n  main:\n    fields:\n      photo:\n        type: image\n'
	);
	await writeFile(
		join(quill, 'main.typ'),
		'#import "@local/quillmark-helper:0.2.0" as qm\n#qm.image(qm.data, "photo", decorative: true)\n'
	);
	await visit(await serveApp(quill), WINDOW, async (page) => {
		expect(
			await page.evaluate(
				inPage(
					`return { picker: (await until(() => ${PICKER})) !== null, drawn: ${DRAWN} !== null };`
				)
			)
		).toEqual({ picker: true, drawn: false });
		expect(
			await page.evaluate(
				choose(
					`Uint8Array.from(atob('${PNG_BASE64}'), (c) => c.charCodeAt(0))`,
					`${DRAWN} && by('doc-name')`
				)
			),
			'the picture is drawn and the head names the document'
		).toEqual({ answered: true, drawn: true });
		await page.reload();
		expect(
			await page.evaluate(
				inPage(`return (await until(() => ${DRAWN} && by('doc-name'))) !== null;`)
			),
			'a reload draws it again'
		).toBe(true);
		expect(
			await page.evaluate(choose(`'<svg xmlns="http://www.w3.org/2000/svg"/>'`, `by('bad-image')`)),
			'the head says so, and the picture already there stays'
		).toEqual({ answered: true, drawn: true });
	});
});
