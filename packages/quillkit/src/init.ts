/**
 * `init`: a quill from nothing (INVARIANTS §"Starting a quill"). The quill comes out
 * of the tarball's `starter/`, named after the directory it is laid in.
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { snakeCase } from './adopt.js';
import { STARTER } from './paths.js';
import { QUILL_YAML } from './target.js';

export interface Laid {
	/** The quill's directory. */
	at: string;
	/** The quill's name, the directory's in snake_case. */
	name: string;
	/** The files written, relative to `at`. */
	files: string[];
}

/** The starter's `quill.name`, which the laid quill replaces with its own. */
const STARTER_NAME = /^( {2}name: )letter$/m;

export async function layStarter(dir: string): Promise<Laid> {
	const at = resolve(dir);
	const files = (await readdir(STARTER)).sort();
	for (const file of files)
		if (existsSync(join(at, file)))
			throw new Error(`${join(at, file)} already exists: init lays a new quill`);

	const name = snakeCase(basename(at));
	await mkdir(at, { recursive: true });
	for (const file of files) {
		const text = await readFile(join(STARTER, file), 'utf8');
		await writeFile(
			join(at, file),
			file === QUILL_YAML ? text.replace(STARTER_NAME, `$1${name}`) : text
		);
	}
	return { at, name, files };
}
