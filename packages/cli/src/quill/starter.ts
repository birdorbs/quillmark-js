/**
 * `init`: a quill from nothing. The quill comes out of the tarball's `starter/`, named after
 * the directory it is laid in, or, laid at `<name>/<x.y.z>/` as under `quills/`, named and
 * versioned after that path.
 */

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { snakeCase } from './adopt.js';
import { STARTER } from './paths.js';
import { QUILL_YAML, Usage, VERSION } from './target.js';

export interface Laid {
	/** The quill's directory. */
	at: string;
	/** The quill's name: the directory's in snake_case, or `<name>` from `<name>/<x.y.z>/`. */
	name: string;
	/** The quill's version: the starter's, or `<x.y.z>` from `<name>/<x.y.z>/`. */
	version: string;
	/** The files written, relative to `at`. */
	files: string[];
}

/** The starter's `quill.name` and `quill.version`, which the laid quill replaces with its own. */
const STARTER_NAME = /^( {2}name: )letter$/m;
const STARTER_VERSION = /^( {2}version: )(\S+)$/m;
const NAME = /^[a-z][a-z0-9_]*$/;

/** The name and version a quill laid at `at` takes, or the name alone where `at` is no version. */
function identity(at: string): { name: string; version?: string } {
	const version = basename(at);
	if (!VERSION.test(version)) return { name: snakeCase(version) };
	const name = basename(dirname(at));
	if (!NAME.test(name))
		throw new Usage(
			`a quill at <name>/${version}/ is named after <name>, and "${name}" is not a quill's name: use snake_case, such as ${snakeCase(name)}`
		);
	return { name, version };
}

export async function layStarter(dir: string): Promise<Laid> {
	const at = resolve(dir);
	const files = (await readdir(STARTER)).sort();
	for (const file of files)
		if (existsSync(join(at, file)))
			throw new Error(`${join(at, file)} already exists: init lays a new quill`);

	const { name, version } = identity(at);
	let yaml = (await readFile(join(STARTER, QUILL_YAML), 'utf8')).replace(STARTER_NAME, `$1${name}`);
	if (version !== undefined) yaml = yaml.replace(STARTER_VERSION, `$1${version}`);
	await mkdir(at, { recursive: true });
	for (const file of files)
		await writeFile(
			join(at, file),
			file === QUILL_YAML ? yaml : await readFile(join(STARTER, file), 'utf8')
		);
	return { at, name, version: version ?? STARTER_VERSION.exec(yaml)?.[2] ?? '', files };
}
