/**
 * `build`: a target laid out for a static host. Every target lays the whole packed quiver
 * at `quiver/`; `studio` lays its client at the root beside it, which is where the client
 * looks (`document.baseURI`) (INVARIANTS §"The deploy layout").
 */

import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { build as pack } from '@quillmark/quiver/node';
import { STUDIO, within } from './paths.js';

export const TARGETS = ['quiver', 'studio'] as const;
export type Target = (typeof TARGETS)[number];

/** The client each target lays at the root; the quiver target lays none. */
export const CLIENTS: Record<Target, string | undefined> = {
	quiver: undefined,
	studio: STUDIO
};

/** What every verb takes where no target is named. */
export const DEFAULT_TARGET: Target = 'studio';

/** What studio's head names the site after, at the site's root beside `quiver/`: quillkit's
 *  own file, so nothing about the site rides in the quiver format (INVARIANTS §"Opened, not
 *  stood on"). */
export const SITE = 'studio.json';

export interface Site {
	name: string;
	description?: string;
}

/** The `name` and `description` of the `package.json` at `root`, else the directory's name. */
export async function siteOf(root: string): Promise<Site> {
	const fallback = { name: basename(resolve(root)) };
	let pkg: unknown;
	try {
		pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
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

/** `word` as a target, the default where there is none, or a refusal naming them all. */
export function targetOf(word: string | undefined, verb: string): Target {
	if (word === undefined) return DEFAULT_TARGET;
	if ((TARGETS as readonly string[]).includes(word)) return word as Target;
	throw new Error(`quillkit ${verb} has no target "${word}": ${TARGETS.join(', ')}`);
}

interface LayOptions {
	target: Target;
	/** The directory holding `quills/`. */
	root: string;
	/** The deploy's root, owned outright: cleared before it is written. */
	out: string;
	/** Pack the draft space too (quiver/INVARIANTS §"The draft floor"). */
	drafts?: boolean;
	/** Defaults to the client the target ships; the suite passes a stub. */
	client?: string;
}

/**
 * The out is cleared before it is written, so an out that is or contains the quiver or the
 * working directory is refused. An out nested inside the quiver, like `dist/`, is allowed.
 */
export function assertSafeOut(root: string, out: string): void {
	const at = resolve(out);
	const what = within(at, resolve(root))
		? 'the quiver'
		: within(at, process.cwd())
			? 'the working directory'
			: undefined;
	if (what !== undefined)
		throw new Error(
			`Refusing to build into "${out}": a build clears its output, and this one holds ${what} ("${at}"). Point --out at a directory the deploy owns.`
		);
}

/** A client carrying a `quiver/` or a `studio.json` of its own would shadow the laid one at
 *  the same URL. */
export function assertClient(dist: string): void {
	if (!existsSync(join(dist, 'index.html')))
		throw new Error(`No client at ${dist}: quillkit carries one beside its bin`);
	for (const laid of ['quiver', SITE])
		if (existsSync(join(dist, laid)))
			throw new Error(
				`${join(dist, laid)} exists: a client carries none, and it would shadow the deploy's`
			);
}

/** Returns the deploy's root, resolved. */
export async function layOut({
	target,
	root,
	out,
	drafts = false,
	client = CLIENTS[target]
}: LayOptions): Promise<string> {
	assertSafeOut(root, out);
	if (client !== undefined) assertClient(client);
	const at = resolve(out);
	// Packed beside the out and moved in after the clear, so a quiver the packer refuses
	// leaves the last deploy standing.
	const packed = `${at}.quiver`;
	const site = await siteOf(root);
	await pack(root, packed, { drafts });

	try {
		await rm(at, { recursive: true, force: true });
		await mkdir(at, { recursive: true });
		if (client !== undefined) {
			await cp(client, at, { recursive: true });
			await writeSite(at, site);
		}
		await rename(packed, join(at, 'quiver'));
	} finally {
		await rm(packed, { recursive: true, force: true });
	}
	return at;
}
