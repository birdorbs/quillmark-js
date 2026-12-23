/**
 * Node-only entrypoint: the factories that read a filesystem, as free
 * functions. Each returns a `Quiver`; the class itself is the browser-safe one
 * from the main entry, unmodified. Importing this module installs nothing, so
 * the import path is the whole contract and a bundler drops what is not called.
 *
 * The modules behind these factories statically import `node:*` builtins, so a
 * browser bundle must never reach this entry. The main entry (`./index.js`)
 * makes no static or dynamic reference to it.
 */

import { Quiver, createQuiver } from './quiver.js';
import { scanSourceQuiver, SourceLoader } from './source-loader.js';
import { buildQuill as buildOne, buildQuiver } from './build.js';
import type { BuildOptions, PackedQuill } from './build.js';
import { loadBuiltQuiver } from './built-loader.js';
import { transport } from './errors.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Reads a Source Quiver from a local directory holding `quills/<name>/<version>/Quill.yaml`
 * entries.
 *
 * Also accepts an `import.meta.url`-style `file://` URL; the URL's parent
 * directory is used as the source root.
 *
 * A quiver installed from npm is a directory like any other:
 * `dirname(createRequire(import.meta.url).resolve('<pkg>/package.json'))` is its
 * root, resolved from the caller, whose dependencies are reachable from the
 * caller alone under an isolated `node_modules` layout. A quiver package that declares an
 * `exports` map must list `"./package.json"` in it, or that resolve fails.
 *
 * Throws `quiver_invalid` on schema violations, `transport_error` on a root holding no
 * `quills/` and on I/O failure.
 */
export async function fromDir(pathOrFileUrl: string): Promise<Quiver> {
	const dir = pathOrFileUrl.startsWith('file://')
		? fileURLToPath(new URL('.', pathOrFileUrl))
		: pathOrFileUrl;
	return createQuiver(await scanSourceQuiver(dir), new SourceLoader(dir));
}

/**
 * Loads a packed (build-output) quiver from a local directory containing
 * `quiver.json` and the `.quill` bundles written by `build`.
 * Symmetric to `Quiver.fromBuiltUrl(url)` but reads from disk instead of HTTP:
 * no network required.
 *
 * Use this for server-side runtime when a packed artifact ships in the
 * deployment image; consumers can keep source quivers as devDependencies and
 * avoid self-fetching over their own load balancer.
 *
 * Throws `quiver_invalid` on format errors, `transport_error` on I/O failure.
 */
export async function fromBuiltDir(dirPath: string): Promise<Quiver> {
	return loadBuiltQuiver(async (path) => {
		const file = join(dirPath, path);
		const buf = await transport(`Failed to read "${file}"`, () => readFile(file));
		return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
	});
}

/**
 * Reads the Source Quiver at sourceDir, validates it, and writes the runtime
 * build artifact to outDir, which the build clears first and therefore owns.
 *
 * Quills below `0.1.0` are drafts: they stay in the source layout, which
 * `fromDir` reads whole, and reach the artifact only under `{ drafts: true }`.
 *
 * Throws `quiver_invalid` on source validation failures, `transport_error` on
 * I/O failures and on an outDir holding the source quiver or the cwd.
 *
 * Returns each quill packed, with the files it holds and their unpacked bytes.
 */
export async function build(
	sourceDir: string,
	outDir: string,
	options?: BuildOptions
): Promise<PackedQuill[]> {
	return buildQuiver(sourceDir, outDir, options);
}

/**
 * Writes one quill, a directory holding `Quill.yaml` or a `.quill` file, to outDir as the
 * build output `build` writes, holding that quill alone. `Quiver.fromBuiltUrl` and
 * `fromBuiltDir` read it back as a quiver of one. A `.quill` is carried as its bytes, and
 * the draft floor is not applied: a quill named outright is built whatever its version.
 *
 * Returns the entry written, with the files the quill holds and their unpacked bytes; its
 * `bundle` is the quill's `.quill` file in outDir.
 *
 * Throws `quiver_invalid` where `Quill.yaml` does not parse, naming the line, where it declares
 * no quill name or no `x.y.z` version, or where a `.quill` does not open; `transport_error` as `build` does.
 */
export async function buildQuill(source: string, outDir: string): Promise<PackedQuill> {
	return buildOne(source, outDir);
}

// The rest of the public surface, so a Node consumer needs one import.

export { Quiver } from './quiver.js';
export { QuiverError } from './errors.js';
export type { QuiverErrorCode } from './errors.js';
export type { BuildOptions, BuiltEntry, PackedQuill } from './build.js';
export { isDraft } from './semver.js';
export { readQuillTree } from './source-loader.js';

// The canonical types (`Quill`, `Document`, `Engine`, `RenderResult`, …) are not
// re-exported: import them straight from the `@quillmark/wasm` peer dependency,
// which is their single source of truth.
