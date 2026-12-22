/**
 * Build logic — internal, Node-only: reached from the Node entry alone.
 */

import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, isAbsolute, resolve, sep } from 'node:path';
import { QuiverError, transport } from './errors.js';
import { BUNDLE_EXTENSION, packFiles } from './bundle.js';
import { FORMAT, INDEX } from './format.js';
import { isFont, isZip } from './signature.js';
import { isCanonicalSemver, isDraft } from './semver.js';
import { QUILL_NAME_RULE, isQuillName } from './ref.js';
import { declaredBy, scanSourceQuiver, readQuillTree } from './source-loader.js';

/** Options for {@link buildQuiver}. */
export interface BuildOptions {
	/**
	 * Pack versions below `MIN_PUBLISHED_VERSION` too. Off by default: the
	 * artifact is a deployment, and the draft space is not part of one. A
	 * viewer of the collection as it stands turns it on.
	 */
	drafts?: boolean;
}

/** Hex chars of SHA-256 in a bundle's name: enough that a changed bundle never reuses one. */
const NAME_DIGEST_LENGTH = 32;

/** Font file extensions recognised by the builder (case-insensitive). */
const FONT_EXT = /\.(ttf|otf|ttc|otc|woff|woff2)$/i;

/** The directory at a quill's root that is no part of the quill (quillmark `OUT_DIR`). */
const OUT_DIR = 'out';

/** The two trees a build owns beside its output: where a generation is assembled, and
 *  where the one it replaces waits to be deleted. Siblings of outDir, so the swap is a
 *  rename rather than a copy across filesystems. */
const stagesOf = (out: string): { stage: string; prev: string } => ({
	stage: `${out}.stage`,
	prev: `${out}.prev`
});

/** `path` resolved with its links followed, as far as it exists. */
function followed(path: string): string {
	const at = resolve(path);
	try {
		return realpathSync(at);
	} catch {
		const up = dirname(at);
		return up === at ? at : join(followed(up), basename(at));
	}
}

/** True when `at` is `abs` or an ancestor of it. */
function within(at: string, abs: string): boolean {
	const rel = relative(at, abs);
	return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/**
 * The build deletes each of the three trees it owns, so an outDir that is, or contains,
 * the source or the working directory deletes the thing the caller was building
 * from. `quillmark pack -o .` and a mistyped `-o ..` are both one keystroke away,
 * and the failure is unrecoverable, so an outDir that owns the caller is refused up
 * front, links followed. The staging siblings are checked too: they are named off outDir
 * and cleared with it, so a caller who avoids one spelling has not avoided the others.
 *
 * An outDir that stands among the source's own files is refused as well, which `among` says of
 * it. Elsewhere inside sourceDir is allowed: the scan reads the source before any write, and
 * `dist/` under a quiver root is the ordinary layout.
 *
 * Throws `transport_error`.
 */
function assertSafeOutDir(source: string, outDir: string, among: (out: string) => boolean): void {
	const out = resolve(outDir);
	const { stage, prev } = stagesOf(out);
	const owned = [out, stage, prev].map(followed);
	const owns = (target: string): boolean => owned.some((dir) => within(dir, followed(target)));

	const what = owns(source)
		? 'holds the source'
		: owns(process.cwd())
			? 'holds the working directory'
			: among(owned[0]!)
				? 'is part of the source'
				: undefined;

	if (what !== undefined) {
		throw new QuiverError(
			'transport_error',
			`Refusing to build into "${outDir}": the build clears that directory and two staging siblings beside it, and this one ${what} ("${out}"). Point --out somewhere the build can own outright.`
		);
	}
}

/** One quill as the artifact holds it. */
export interface BuiltEntry {
	name: string;
	version: string;
	/** The bundle's file name in outDir: `<name>@<version>.<digest>.quill`. */
	bundle: string;
}

/** One quill a build packed, and what it holds: its files and their unpacked bytes. */
export interface PackedQuill extends BuiltEntry {
	files: number;
	bytes: number;
}

/** The files a tree holds and their bytes together. */
function measure(files: Iterable<Uint8Array>): { files: number; bytes: number } {
	let count = 0;
	let bytes = 0;
	for (const file of files) {
		count += 1;
		bytes += file.byteLength;
	}
	return { files: count, bytes };
}

/**
 * Reads a Source Quiver, validates it, and writes the build output to outDir.
 *
 * Output layout. Every name but `quiver.json` carries the SHA-256 of what it
 * names, which is what makes it safe to cache forever:
 *   outDir/
 *     quiver.json                         # the format and the catalog
 *     <name>@<version>.<sha256:32>.quill  # one `.quill` bundle per quill, fonts and all
 *
 * A generation is assembled beside outDir and moved in whole, so a reader
 * fetching mid-build reads the previous one rather than a torn tree, and a
 * build that throws leaves the previous one serving.
 *
 * Versions below `MIN_PUBLISHED_VERSION` are drafts and are left out unless
 * `options.drafts` asks for them; a quill with nothing above the floor is
 * absent from `quiver.json` entirely.
 *
 * Throws:
 *   - `quiver_invalid` on source validation failures (propagated from scanner)
 *   - `transport_error` on I/O failures, and on an outDir the build would have
 *     to delete something it does not own to write (see `assertSafeOutDir`)
 */
export async function buildQuiver(
	sourceDir: string,
	outDir: string,
	options: BuildOptions = {}
): Promise<PackedQuill[]> {
	const quills = followed(join(sourceDir, 'quills'));
	assertSafeOutDir(sourceDir, outDir, (out) => within(quills, out));
	const catalog = await scanSourceQuiver(sourceDir);
	const packed: PackedQuill[] = [];
	await generation(outDir, async (put) => {
		for (const [name, versions] of catalog) {
			for (const version of versions) {
				if (!options.drafts && isDraft(version)) continue;
				const tree = await readQuillTree(join(sourceDir, 'quills', name, version));
				const entry = await put(name, version, packTree(`${name}@${version}`, tree));
				packed.push({ ...entry, ...measure(tree.values()) });
			}
		}
	});
	return packed;
}

/**
 * Writes the build output of one quill, a directory holding `Quill.yaml` or a `.quill`
 * file, to outDir: the layout `buildQuiver` writes, holding that quill alone, at the name
 * and version its `Quill.yaml` declares. A `.quill` is carried as its bytes. The draft floor
 * is a collection's, so a quill named outright is built whatever its version.
 *
 * Returns the one entry written, whose `bundle` is that quill's `.quill` file in outDir.
 *
 * Throws `quiver_invalid` where the quill declares no quill name or no `x.y.z` version, or
 * where a `.quill` file does not open as a zip; `transport_error` as `buildQuiver` does.
 */
export async function buildQuill(source: string, outDir: string): Promise<PackedQuill> {
	const quill = followed(source);
	// A directory of the quill's that holds no build is the quill's, but for its `out/`.
	assertSafeOutDir(
		source,
		outDir,
		(out) =>
			within(quill, out) &&
			!within(join(quill, OUT_DIR), out) &&
			existsSync(out) &&
			!existsSync(join(out, INDEX))
	);
	const bundle = /\.quill$/i.test(source);
	let bytes: Uint8Array;
	let yaml: Uint8Array | undefined;
	let held: { files: number; bytes: number };
	if (bundle) {
		bytes = new Uint8Array(await transport(`Failed to read "${source}"`, () => readFile(source)));
		if (!isZip(bytes))
			throw new QuiverError('quiver_invalid', `"${source}" does not open as a .quill bundle`);
		try {
			const files = Object.entries(unzipSync(bytes)).filter(([name]) => !name.endsWith('/'));
			yaml = files.find(([name]) => name === 'Quill.yaml')?.[1];
			held = measure(files.map(([, file]) => file));
		} catch (err) {
			throw new QuiverError('quiver_invalid', `"${source}" does not open as a .quill bundle`, {
				cause: err
			});
		}
	} else {
		const tree = await readQuillTree(source);
		yaml = tree.get('Quill.yaml');
		bytes = packTree(source, tree);
		held = measure(tree.values());
	}
	if (yaml === undefined)
		throw new QuiverError('quiver_invalid', `"${source}" holds no Quill.yaml at its root`);
	const { name, version } = declaredBy(yaml);
	if (typeof name !== 'string' || !isQuillName(name))
		throw new QuiverError(
			'quiver_invalid',
			`"${source}" declares quill.name ${JSON.stringify(name)}: a name is ${QUILL_NAME_RULE}`
		);
	if (typeof version !== 'string' || !isCanonicalSemver(version))
		throw new QuiverError(
			'quiver_invalid',
			`"${source}" declares quill.version ${JSON.stringify(version)}: a quill version is x.y.z`,
			{ version: typeof version === 'string' ? version : undefined }
		);
	let entry: BuiltEntry | undefined;
	await generation(outDir, async (put) => {
		entry = await put(name, version, bytes);
	});
	return { ...entry!, ...held! };
}

/** One quill's tree as its `.quill` bundle, refused where it holds a font file that is not
 *  one or overruns the format's budget. `what` names the quill in the refusal. */
function packTree(what: string, tree: Map<string, Uint8Array>): Uint8Array {
	const contentRecord: Record<string, Uint8Array> = {};
	for (const [rel, bytes] of tree) {
		// Typst substitutes a font it cannot parse without a word, so a font file
		// that is not one is refused where the author it names can fix it.
		if (FONT_EXT.test(rel) && !isFont(bytes, rel)) {
			throw new QuiverError(
				'quiver_invalid',
				`Quill "${what}": "${rel}" does not open as the font its extension names`
			);
		}
		contentRecord[rel] = bytes;
	}
	// The budget `bundle.ts` carries is spent here as well as at the read, so
	// a quill no loader would take is refused by the build that packs it,
	// where the author it names can still do something about it.
	try {
		return packFiles(contentRecord);
	} catch (err) {
		throw new QuiverError('quiver_invalid', `Quill "${what}": ${(err as Error).message}`, {
			cause: err
		});
	}
}

type Put = (name: string, version: string, bytes: Uint8Array) => Promise<BuiltEntry>;

/**
 * Write a whole generation into a stage beside outDir, each bundle `fill` puts and the
 * index naming them, then move it to outDir.
 *
 * The move is two renames: a directory rename refuses a non-empty target, so the
 * outgoing generation steps aside first. That is the window, and it is two syscalls
 * wide against the seconds a build takes.
 */
async function generation(outDir: string, fill: (put: Put) => Promise<void>): Promise<void> {
	const out = resolve(outDir);
	const { stage, prev } = stagesOf(out);

	// True where the swap stepped the outgoing generation aside and could not put it
	// back: `prev` then holds the only copy, and the sweep below would take it.
	let prevHoldsLastGood = false;

	try {
		await transport(`Failed to prepare output directory "${outDir}"`, async () => {
			await rm(stage, { recursive: true, force: true });
			await mkdir(stage, { recursive: true });
		});

		const quills: BuiltEntry[] = [];
		await fill(async (name, version, bytes) => {
			const digest = createHash('sha256').update(bytes).digest('hex').slice(0, NAME_DIGEST_LENGTH);
			const bundle = `${name}@${version}.${digest}.${BUNDLE_EXTENSION}`;
			await transport(`Failed to write bundle "${join(outDir, bundle)}"`, () =>
				writeFile(join(stage, bundle), bytes)
			);
			const entry = { name, version, bundle };
			quills.push(entry);
			return entry;
		});

		// The format is stamped here and read first, so a client older than the tree says so
		// rather than misreading it.
		const index = { format: FORMAT, quills };

		await transport(`Failed to write "${join(outDir, INDEX)}"`, () =>
			writeFile(join(stage, INDEX), JSON.stringify(index, null, 2), 'utf-8')
		);

		// `prev` is cleared first: a rename onto a non-empty directory fails, and the
		// tree left by an interrupted run is one.
		//
		// Between them the outgoing generation is only at `prev`, so a second rename that
		// throws — EXDEV across a mount, EBUSY on a tree a reader holds, ENOSPC — puts it
		// back, and where the put-back fails leaves it there for the sweep to spare.
		let steppedAside = false;
		try {
			await mkdir(dirname(out), { recursive: true });
			await rm(prev, { recursive: true, force: true });
			if (existsSync(out)) {
				await rename(out, prev);
				steppedAside = true;
			}
			await rename(stage, out);
		} catch (err) {
			if (steppedAside)
				prevHoldsLastGood = !(await rename(prev, out).then(
					() => true,
					() => false
				));
			throw new QuiverError(
				'transport_error',
				`Failed to move the build into "${outDir}": ${(err as Error).message}` +
					(prevHoldsLastGood
						? `. The previous generation is at "${prev}" and has to be moved back by hand`
						: ''),
				{ cause: err }
			);
		}
	} finally {
		// A throw anywhere above leaves a partial generation staged, and outDir
		// untouched. Neither tree outlives the call either way. Swept rather than
		// checked: a sweep that threw would answer for the build, and what a caller
		// needs to hear is why the build failed.
		const sweep = prevHoldsLastGood ? [stage] : [stage, prev];
		for (const at of sweep) await rm(at, { recursive: true, force: true }).catch(() => {});
	}
}
