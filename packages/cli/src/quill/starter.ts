/**
 * `init`: a quill from nothing. The quill comes out of the tarball's `starter/`, named after
 * the directory it is laid in, or, laid at `<name>/<x.y.z>/` as under `quills/`, named and
 * versioned after that path. `quills/<name>` takes the version directory it lacks.
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { FIRST_VERSION, identity } from './identity.js';
import { STARTER } from './paths.js';
import { QUILLS, QUILL_YAML, VERSION } from './target.js';

export interface Laid {
	/** The quill's directory. */
	at: string;
	/** The quill's name: the directory's in snake_case, or `<name>` from `<name>/<x.y.z>/`. */
	name: string;
	/** The quill's version: the first, or `<x.y.z>` from `<name>/<x.y.z>/`. */
	version: string;
	/** The files written, relative to `at`. */
	files: string[];
}

/** The starter's `quill.name` and `quill.version`, which the laid quill replaces with its own. */
const STARTER_NAME = /^( {2}name: )letter$/m;
const STARTER_VERSION = /^( {2}version: )\S+$/m;

/** Where a quill named `dir` is laid: at a first version under it where `dir` is `quills/<name>`,
 *  since a `quills/` folder reads a quill nowhere shallower. */
function placed(dir: string): string {
	const at = resolve(dir);
	return basename(dirname(at)) === QUILLS && !VERSION.test(basename(at))
		? join(at, FIRST_VERSION)
		: at;
}

export async function layStarter(dir: string): Promise<Laid> {
	const at = placed(dir);
	const files = (await readdir(STARTER)).sort();
	for (const file of files)
		if (existsSync(join(at, file)))
			throw new Error(`${join(at, file)} already exists: init lays a new quill`);

	const { name, version } = identity(at, basename(at));
	const yaml = (await readFile(join(STARTER, QUILL_YAML), 'utf8'))
		.replace(STARTER_NAME, `$1${name}`)
		.replace(STARTER_VERSION, `$1${version}`);
	await mkdir(at, { recursive: true });
	for (const file of files)
		await writeFile(
			join(at, file),
			file === QUILL_YAML ? yaml : await readFile(join(STARTER, file), 'utf8')
		);
	return { at, name, version, files };
}
