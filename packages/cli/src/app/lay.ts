/**
 * `build`: the studio site laid out for a static host. The client lands at the root, the
 * packed quills at `quiver/` beside it, which is where the client looks (`document.baseURI`),
 * and `studio.json` names the site (INVARIANTS §"The deploy layout").
 */

import { existsSync, statSync } from 'node:fs';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { build as packQuills, buildQuill } from '@quillmark/quiver/node';
import { STUDIO, inQuill, within } from '../quill/paths.js';

/** What a site is built from: a directory holding `quills/`, or one quill, its directory or
 *  its `.quill` file. */
export type Source = { kind: 'quills'; root: string } | { kind: 'quill'; path: string };

/** Pack `source` into `out` as a built quiver: every quill in a `quills/` folder, drafts only
 *  where asked, or the one quill whatever its version. */
export async function pack(source: Source, out: string, drafts: boolean): Promise<void> {
	if (source.kind === 'quills') await packQuills(source.root, out, { drafts });
	else await buildQuill(source.path, out);
}

/** The directory a source is: a `quills/` folder's root, a quill's directory, or the file. */
export const rootOf = (source: Source): string =>
	source.kind === 'quills' ? source.root : source.path;

/** Whether `source` is a quill's directory, which packs everything inside it. */
export const isQuillDir = (source: Source): boolean =>
	source.kind === 'quill' && statSync(source.path).isDirectory();

/** What studio's head names the site after, at the site's root beside `quiver/`: quillmark's
 *  own file, so nothing about the site rides in the quiver format (INVARIANTS §"Opened, not
 *  stood on"). */
export const SITE = 'studio.json';

export interface Site {
	name: string;
	description?: string;
}

/** The `name` and `description` of the `package.json` in a source's directory, else the
 *  directory's name; a `.quill` file is named for itself. */
export async function siteOf(source: Source): Promise<Site> {
	const at = rootOf(source);
	if (source.kind === 'quill' && !statSync(at).isDirectory()) return { name: basename(at) };
	const fallback = { name: basename(resolve(at)) };
	let pkg: unknown;
	try {
		pkg = JSON.parse(await readFile(join(at, 'package.json'), 'utf8'));
	} catch {
		return fallback;
	}
	const { name, description } = (pkg ?? {}) as { name?: unknown; description?: unknown };
	if (typeof name !== 'string' || name === '') return fallback;
	return typeof description === 'string' && description !== '' ? { name, description } : { name };
}

/** Write `site` as `SITE` into `dir`. */
export async function writeSite(dir: string, site: Site): Promise<void> {
	await writeFile(join(dir, SITE), `${JSON.stringify(site, null, '\t')}\n`);
}

interface LayOptions {
	source: Source;
	/** The deploy's root, owned outright: cleared before it is written. */
	out: string;
	/** Pack the draft space too (quiver/INVARIANTS §"The draft floor"). */
	drafts?: boolean;
	/** Defaults to the client quillmark ships; the suite passes a stub. */
	client?: string;
}

/**
 * The out is cleared before it is written, so an out that is or contains the source or the
 * working directory is refused. An out nested inside a `quills/` folder's root, like `dist/`,
 * is allowed; one inside a quill's directory is not, since everything there but `out/` is the
 * quill and the next pack would carry the site inside it (INVARIANTS §"A build or a pack lands
 * outside a quill").
 */
export function assertSafeOut(source: Source, out: string): void {
	const at = resolve(out);
	const root = resolve(rootOf(source));
	const what = within(at, root)
		? 'the source'
		: within(at, process.cwd())
			? 'the working directory'
			: undefined;
	if (what !== undefined)
		throw new Error(
			`Refusing to build into "${out}": a build clears its output, and this one holds ${what} ("${at}"). Point -o at a directory the deploy owns.`
		);
	if (isQuillDir(source) && inQuill(root, at))
		throw new Error(
			`Refusing to build into "${out}": it is inside the quill at "${root}", which would carry the site in its next pack. Point -o outside the quill, or into its out/.`
		);
}

/** A client carrying a `quiver/` or a `studio.json` of its own would shadow the laid one at
 *  the same URL. */
export function assertClient(dist: string): void {
	if (!existsSync(join(dist, 'index.html')))
		throw new Error(`No client at ${dist}: quillmark carries one beside its bin`);
	for (const laid of ['quiver', SITE])
		if (existsSync(join(dist, laid)))
			throw new Error(
				`${join(dist, laid)} exists: a client carries none, and it would shadow the deploy's`
			);
}

/** Returns the deploy's root, resolved. */
export async function layOut({
	source,
	out,
	drafts = false,
	client = STUDIO
}: LayOptions): Promise<string> {
	assertSafeOut(source, out);
	assertClient(client);
	const at = resolve(out);
	// Packed beside the out and moved in after the clear, so a source the packer refuses
	// leaves the last deploy standing.
	const packed = `${at}.quiver`;
	const site = await siteOf(source);
	await pack(source, packed, drafts);

	try {
		await rm(at, { recursive: true, force: true });
		await mkdir(at, { recursive: true });
		await cp(client, at, { recursive: true });
		await writeSite(at, site);
		await rename(packed, join(at, 'quiver'));
	} finally {
		await rm(packed, { recursive: true, force: true });
	}
	return at;
}
