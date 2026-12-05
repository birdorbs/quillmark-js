/**
 * `render` reads a document's images from the files beside it, or in `--attachments`: a `src`
 * names a file there by a relative path, and one that climbs out, is absolute, or follows a link
 * out reads nothing and warns `image::missing` with the hint naming where it looked.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { render } from '../src/render.js';
import { quillAtPath } from '../src/target.js';
import { scratch } from './helpers/collection.js';

const RENDER_MS = 120_000;

const temp = scratch('quillmark-render-images-');
afterEach(() => temp.cleanup());

const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);

/** A quill at `src/` drawing its one image field, and a `docs/` beside it holding `a.png`. */
async function project(): Promise<string> {
	const cwd = await temp.dir();
	await mkdir(join(cwd, 'src'));
	await mkdir(join(cwd, 'docs'));
	await writeFile(
		join(cwd, 'src/Quill.yaml'),
		'quill:\n  name: pictured\n  version: 0.0.1\n  backend: typst\n  description: d\ntypst:\n  plate_file: main.typ\nschema:\n  main:\n    fields:\n      photo:\n        type: image\n'
	);
	await writeFile(
		join(cwd, 'src/main.typ'),
		'#import "@local/quillmark-helper:0.2.0" as qm\n#qm.image(qm.data, "photo", decorative: true)\n'
	);
	await writeFile(join(cwd, 'docs/a.png'), PNG);
	await writeFile(join(cwd, 'outside.png'), PNG);
	return cwd;
}

async function renderSrc(cwd: string, src: string, attachments?: string) {
	const doc = join(cwd, 'docs/doc.md');
	await writeFile(doc, `~~~\n$quill: pictured@0.0.1\nphoto: ${JSON.stringify(src)}\n~~~\n`);
	const { diagnostics } = await render({
		quill: quillAtPath('src', cwd),
		document: doc,
		blank: false,
		out: 'out.pdf',
		fonts: [],
		attachments,
		cwd
	});
	return diagnostics.filter((d) => d.code === 'image::missing');
}

describe('render images', () => {
	it(
		'reads a src beside the document',
		async () => {
			expect(await renderSrc(await project(), 'a.png')).toEqual([]);
		},
		RENDER_MS
	);

	it(
		'reads nothing outside the directory, and says where it looked',
		async () => {
			const cwd = await project();
			await symlink(join(cwd, 'outside.png'), join(cwd, 'docs/link.png'));
			for (const src of ['../outside.png', join(cwd, 'outside.png'), 'link.png', './a.png']) {
				const missing = await renderSrc(cwd, src);
				expect(missing, src).toHaveLength(1);
				expect(missing[0]!.hint).toMatch(/^an image's src is read as a file inside docs: /);
			}
		},
		RENDER_MS
	);

	it(
		'reads from the directory --attachments names',
		async () => {
			const cwd = await project();
			expect(await renderSrc(cwd, 'outside.png', '.')).toEqual([]);
			expect(await renderSrc(cwd, 'a.png', '.')).toHaveLength(1);
		},
		RENDER_MS
	);
});
