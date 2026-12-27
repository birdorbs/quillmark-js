/** A document the server holds, opened from its link (INVARIANTS §"A link names a document the
 *  server holds for a day"). */

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { visit } from '../../../scripts/browser.mjs';
import { WINDOW, inPage, temp } from './helpers/app.js';
import { serving, stopServers } from './helpers/bin.js';

const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const OPENED = inPage(`
	const drawn = () => document.querySelector('.qm-pane .qm-image-frame img[src^="blob:"]');
	return {
		drawn: (await until(() => drawn() && kept())) !== null,
		held: (await drawer('readonly', (s) => s.getAll())).length === 1,
		carried: location.hash !== ''
	};
`);

afterAll(stopServers);

it('opens with its picture and is the reader’s at once, and says so where it has expired', async () => {
	const root = await temp.dir();
	const quill = join(root, 'quills', 'pictured', '0.1.0');
	await mkdir(quill, { recursive: true });
	await writeFile(join(root, 'app.yaml'), 'api: { mcp: true }\n');
	await writeFile(
		join(quill, 'Quill.yaml'),
		'quill:\n  name: pictured\n  version: 0.1.0\n  backend: typst\n  description: A photo\ntypst:\n  plate_file: main.typ\nschema:\n  document:\n    fields:\n      photo:\n        type: image\n'
	);
	await writeFile(
		join(quill, 'main.typ'),
		'#import "@local/quillmark-helper:0.2.0" as qm\n#qm.image(qm.data, "photo", decorative: true)\n'
	);
	const { url: at } = await serving(['serve'], root);
	const res = await fetch(new URL('api/validate', at), {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			quill: 'pictured',
			document: { fields: { photo: 'photo.png' } },
			attachments: { 'photo.png': PNG_BASE64 }
		})
	});
	const { url } = (await res.json()) as { url: string };

	await visit(url, WINDOW, async (page) => {
		const opened = { drawn: true, held: true, carried: false };
		expect(await page.evaluate(OPENED)).toEqual(opened);
		await page.evaluate(`history.replaceState(null, '', ${JSON.stringify(url)})`);
		await page.reload();
		expect(await page.evaluate(OPENED), 'the link again opens the reader’s copy').toMatchObject({
			drawn: true,
			held: true
		});
		expect(
			await page.evaluate(
				inPage(`
					location.hash = 'd=gone';
					return { said: (await until(() => by('bad-link'))) !== null, kept: kept() };
				`)
			),
			'an expired link says so over the document'
		).toEqual({ said: true, kept: true });
	});
});
