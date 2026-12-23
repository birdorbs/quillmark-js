/** The name and version `init` and `adopt` give a quill, from where they lay it. */

import { basename, dirname } from 'node:path';
import { Usage, VERSION } from './target.js';

/** The version of a quill laid where no path names one, the first every verb serves and builds. */
export const FIRST_VERSION = '0.1.0';

const NAME = /^[a-z][a-z0-9_]*$/;

/** `name` as a quill name: lowercase ASCII, digits and `_`, opening with a letter. */
export function snakeCase(name: string): string {
	const out = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '');
	return /^[a-z]/.test(out) ? out : `project_${out}`.replace(/_+$/, '');
}

/** The name and version of a quill laid at `at`: `<name>` and `<x.y.z>` where `at` is
 *  `<name>/<x.y.z>/`, else `fallback` in snake_case at the first version. `name` beats both names. */
export function identity(
	at: string,
	fallback: string,
	name?: string
): { name: string; version: string } {
	const last = basename(at);
	const versioned = VERSION.test(last);
	const version = versioned ? last : FIRST_VERSION;
	if (name !== undefined) {
		if (!NAME.test(name)) throw new Error(`a quill's name is snake_case, and "${name}" is not`);
		return { name, version };
	}
	if (!versioned) return { name: snakeCase(fallback), version };
	const folder = basename(dirname(at));
	if (!NAME.test(folder))
		throw new Usage(
			`a quill at <name>/${version}/ is named after <name>, and "${folder}" is not a quill's name: use snake_case, such as ${snakeCase(folder)}`
		);
	return { name: folder, version };
}
