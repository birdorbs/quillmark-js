/**
 * `init --from`, over a gallery built from the reference quills: the copy is the person's own
 * quill, under their name, and otherwise the gallery's.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fromDir } from '@quillmark/quiver/node';
import { layFrom } from '../src/quill/gallery.js';
import { gate } from './helpers/verbs.js';
import { scratch } from './helpers/collection.js';

const temp = scratch('quillmark-gallery-');
afterEach(() => temp.cleanup());

describe('init --from', () => {
	it('copies a gallery quill under the name of where it is laid, and the gate passes it', async () => {
		const root = await temp.collection();
		const cwd = await temp.dir();
		const laid = await layFrom('showcase', 'quills/my_form', cwd, () => fromDir(root));

		expect(laid).toMatchObject({ name: 'my_form', version: '0.1.0', source: 'showcase@1.0.0' });
		const [theirs, ours] = await Promise.all(
			[join(root, 'quills/showcase/1.0.0'), laid.at].map((at) =>
				readFile(join(at, 'Quill.yaml'), 'utf8')
			)
		);
		const lines = theirs!.split('\n');
		const copied = ours!.split('\n').slice(-lines.length);
		const changed = copied.filter((line, i) => line !== lines[i]);
		expect(changed).toEqual(['  name: "my_form"', '  version: "0.1.0"']);
		expect(ours).toMatch(/^#.*\n#.*npx quillmark docs/);
		expect(await gate(cwd, { strict: false })).toMatchObject({ pass: 1, fail: 0 });
	});

	it('names what the gallery has where it has no such quill, and writes nothing', async () => {
		const root = await temp.collection();
		const cwd = await temp.dir();
		const open = () => fromDir(root);
		await expect(layFrom('invoise', undefined, cwd, open)).rejects.toThrow(/showcase/);
		await expect(layFrom('showcase@9.0', undefined, cwd, open)).rejects.toThrow(/1\.0\.0/);
		expect(await readdir(cwd)).toEqual([]);
	});

	it('refuses a directory that holds anything', async () => {
		const cwd = await temp.dir();
		await mkdir(join(cwd, 'mine'));
		await writeFile(join(cwd, 'mine', 'notes.txt'), '');
		await expect(
			layFrom('showcase', 'mine', cwd, () => Promise.reject(new Error('opened')))
		).rejects.toThrow(/not empty/);
	});
});
