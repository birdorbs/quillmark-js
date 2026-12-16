/**
 * The directory `build` or a `quills/` folder's `pack` clears before it writes: cleared only
 * where quillmark wrote it, marked when written so the next run knows it
 * (INVARIANTS §"A build clears only what quillmark wrote").
 */

import { existsSync } from 'node:fs';
import { readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, parse, resolve } from 'node:path';
import { within } from '../quill/paths.js';
import { Usage } from '../quill/target.js';

/** The file `build` and `pack` leave in each directory they write. */
export const MARK = '.quillmark-output';

/** The switch that clears an out holding files quillmark did not write. */
export const EMPTY_OUT_DIR = '--empty-out-dir';

type Verb = 'build' | 'pack';

/** A built quiver's index: the format and the catalog `pack` writes. */
async function isIndex(path: string): Promise<boolean> {
	if (!existsSync(path)) return false;
	try {
		const index = JSON.parse(await readFile(path, 'utf8')) as {
			format?: unknown;
			quills?: unknown;
		};
		return typeof index.format === 'number' && Array.isArray(index.quills);
	} catch {
		return false;
	}
}

/** Every name an unmarked `build` laid at a site's root. */
const LAID = new Set(['index.html', 'assets', 'quiver', 'app.css', 'carried.json', 'studio.json']);

/**
 * Whether the directory at `at`, holding `entries`, is what a quillmark before the mark
 * wrote: a site (`index.html` over `quiver/quiver.json`, and nothing a build does not lay),
 * a single file (`index.html` alone, carrying its files) or a `quills/` folder's pack
 * (`quiver.json`, and no page). A dotfile, such as one a file manager leaves, is passed over.
 */
export async function wroteUnmarked(at: string, entries: string[]): Promise<boolean> {
	const seen = entries.filter((e) => !e.startsWith('.'));
	if (seen.includes('index.html') && (await isIndex(join(at, 'quiver', 'quiver.json'))))
		return seen.every((e) => LAID.has(e));
	if (await isIndex(join(at, 'quiver.json'))) return !seen.includes('index.html');
	if (seen.length === 1 && seen[0] === 'index.html')
		return (await readFile(join(at, 'index.html'), 'utf8')).includes('id="quillmark-files"');
	return false;
}

/** `path` with its links followed, where it exists. */
const real = (path: string): Promise<string> => realpath(path).catch(() => path);

/** `a, b and 3 more`: enough of a directory for its owner to know it. */
function some(entries: string[]): string {
	const shown = entries.slice(0, 3).join(', ');
	return entries.length > 3 ? `${shown} and ${entries.length - 3} more` : shown;
}

/**
 * Refuses an `out` that `verb` may not clear. The filesystem's root, the home directory or
 * one holding it, and a repository's root are refused outright. Any other directory is
 * cleared where it is empty, missing, marked, or what an unmarked quillmark wrote; else it
 * is refused unless `emptyOutDir`, the refusal naming what it holds and the switch.
 */
export async function assertClearable(
	out: string,
	verb: Verb,
	emptyOutDir: boolean
): Promise<void> {
	const at = await real(resolve(out));
	const home = await real(homedir());
	const what =
		at === parse(at).root
			? 'the filesystem root'
			: at === home
				? 'your home directory'
				: within(at, home)
					? `holds your home directory ("${home}")`
					: existsSync(join(at, '.git'))
						? "a repository's root"
						: undefined;
	if (what !== undefined)
		throw new Usage(
			`Refusing to ${verb} into "${out}": a ${verb} clears its output, and this one is ${what}. Point -o at a directory of its own.`
		);
	if (!existsSync(at) || emptyOutDir) return;
	const anyway = `Point -o at a new or empty directory, or pass ${EMPTY_OUT_DIR} to clear it anyway.`;
	if (!(await stat(at)).isDirectory())
		throw new Usage(
			`Refusing to ${verb} into "${out}": it is a file, which a ${verb} would delete. ${anyway}`
		);
	const entries = (await readdir(at)).sort();
	if (entries.length === 0 || entries.includes(MARK) || (await wroteUnmarked(at, entries))) return;
	throw new Usage(
		`Refusing to clear "${out}": a ${verb} clears its output, and this one holds files quillmark did not write (${some(entries)}). ${anyway}`
	);
}

/** Marks `at` as written by `verb`, so the next run may clear it. */
export async function mark(at: string, verb: Verb): Promise<void> {
	await writeFile(
		join(at, MARK),
		`quillmark ${verb} wrote this directory and clears it on the next ${verb}. Without this file, a directory holding anything is refused unless given ${EMPTY_OUT_DIR}.\n`
	);
}
