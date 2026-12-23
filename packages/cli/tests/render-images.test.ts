/**
 * `render` reads a document's images from the files beside it, or in `--attachments`: a `src` is
 * an attachment key, a relative path to a file there. A link out reads nothing and warns
 * `image::missing` with the hint naming where it looked; a `src` that is no key never reaches a
 * file and warns `image::invalid_key`.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Engine, init } from '@quillmark/wasm';
import { checkDocument } from '../src/check.js';
import { render } from '../src/render.js';
import { quillAtPath } from '../src/quill/target.js';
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

async function documentOf(cwd: string, src: string): Promise<string> {
	const doc = join(cwd, 'docs/doc.md');
	await writeFile(doc, `~~~\n$quill: pictured@0.0.1\nphoto: ${JSON.stringify(src)}\n~~~\n`);
	return doc;
}

async function renderSrc(cwd: string, src: string, attachments?: string) {
	const doc = await documentOf(cwd, src);
	const { diagnostics } = await render({
		quill: quillAtPath('src', cwd),
		document: doc,
		blank: false,
		out: 'out.pdf',
		fonts: [],
		attachments,
		cwd
	});
	return diagnostics.filter((d) => d.code?.startsWith('image::'));
}

describe('render images', () => {
	it(
		'reads a src beside the document, and `check --regions` as `render` does',
		async () => {
			const cwd = await project();
			expect(await renderSrc(cwd, 'a.png')).toEqual([]);

			await init();
			const quill = quillAtPath('src', cwd);
			const doc = await documentOf(cwd, 'a.png');
			const checked = await checkDocument(new Engine(), quill, doc, cwd, true);
			expect(checked.diagnostics).toEqual([]);
		},
		RENDER_MS
	);

	it(
		'reads nothing outside the directory, and says where it looked',
		async () => {
			const cwd = await project();
			await symlink(join(cwd, 'outside.png'), join(cwd, 'docs/link.png'));
			const [missing, ...more] = await renderSrc(cwd, 'link.png');
			expect(more).toEqual([]);
			expect(missing!.code).toBe('image::missing');
			expect(missing!.hint).toMatch(/ inside docs\. /);
			for (const src of ['../outside.png', join(cwd, 'outside.png'), './a.png']) {
				const said = await renderSrc(cwd, src);
				expect(
					said.map((d) => d.code),
					src
				).toEqual(['image::invalid_key']);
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
