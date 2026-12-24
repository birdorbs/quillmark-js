/** The stamp a client bundle carries, which is how a deploy nobody can `npm ls` names what built it. */

import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

const read = async (path: string) =>
	JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8')) as Record<string, string>;

it('names each carried package at the version installed', async () => {
	const carried = await read('../dist/client/carried.json');
	expect(Object.keys(carried).sort()).toEqual([
		'@quillmark/fonts',
		'@quillmark/quiver',
		'@quillmark/svelte',
		'@quillmark/wasm'
	]);
	for (const [name, version] of Object.entries(carried))
		expect(version, name).toBe((await read(`../../../node_modules/${name}/package.json`)).version);
});
