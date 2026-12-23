import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '@quillmark/quiver/node';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';
import { carried } from '../../scripts/carried.mjs';
import { CSS_TARGET } from '../../scripts/css-target.mjs';
import { SETTLE_MS, serialize, settle } from './src/watch.js';

// The client half of this package, built. `client/` is the browser's tree and `src/` is
// the bin's; the two share a manifest and a `dist`, and meet nowhere else: the tool
// serves these bytes to a tab and imports none of them.
//
// The pack, as this repository serves the client over it. `quillmark serve --watch` is
// the loop an author runs and this is not a second copy of it: the pack is `build`, which
// lands a generation whole, and what is left here is the two things a dev server adds
// and a bin has no use for: the first pack before the server exists, and a repack
// signalled over the socket the page already holds. What this buys over the bin is
// HMR on the client's own chrome, which is what the dev server is for.

/** The browser tree: `index.html` and the module graph under it. Vite's root, so the
 *  Node half beside it is never in the client's program. */
const ROOT = fileURLToPath(new URL('client', import.meta.url));
/** Where the client lands, beside the compiled bin under the one `dist` the tarball
 *  carries. Outside Vite's root, so emptying it is stated rather than assumed. */
const DIST = fileURLToPath(new URL('dist/client', import.meta.url));
/** The same client as one module and its files, for `build --single-file`, which writes all of
 *  it into one page (INVARIANTS §"The single file carries its files").
 *  `--mode single` builds it. */
const SINGLE = fileURLToPath(new URL('dist/single', import.meta.url));
/** The scheme the single build names each emitted file by, which the page's own `fetch`
 *  answers from what it carries (`client/files.ts`, `src/app/single.ts`). */
const CARRIED_SCHEME = 'quillmark-file:';
/** The workspace's source quiver. A browser cannot read the source layout, so this
 *  pack is the step every browser consumer of a quiver performs. */
const SOURCE = fileURLToPath(new URL('../../fixtures', import.meta.url));
/** Vite's verbatim-copy tree, which is the dev server's alone: the built client
 *  carries no quiver, and `quillmark build` lays one beside it. Generated, and
 *  gitignored. */
const OUT = fileURLToPath(new URL('client/public/quiver', import.meta.url));
/** The dev-only signal that a repack landed. The client answers it by minting a
 *  fresh `Quiver`; nothing on this side knows what a quill is. */
const REPACKED = 'quillmark:quiver-repacked';

/** What this build compiles in: the siblings and the wasm, read off the copies the
 *  bundle takes rather than off declared ranges (`scripts/carried.mjs`). */
const CARRIED = carried();

function quiverSource(): Plugin {
	const pack = serialize(async () => {
		await build(SOURCE, OUT);
	});

	return {
		name: 'quillmark:quiver-source',
		// `configResolved` rather than `buildStart`, and the reason is the serving
		// layer: Vite mounts its static middleware only for a public directory that
		// exists when the server is created, which is before any build hook runs. So
		// the first pack lands here, the one hook every mode awaits before that.
		// `serve` alone: a quiver inside the client would occupy the URL the deploy
		// writes the author's to.
		async configResolved(config) {
			if (config.command !== 'serve') return;
			await pack();
		},
		configureServer(server) {
			// The source tree sits outside the Vite root, so the watcher is told about it
			// by hand. The packed output stays watched: Vite serves a public file only if
			// it is in the set the watcher maintains, and a file no module graph reaches
			// triggers no reload, so the page survives a repack.
			server.watcher.add(SOURCE);
			const repack = settle(SETTLE_MS, () => {
				void pack().then(
					() => server.hot.send({ type: 'custom', event: REPACKED }),
					// A quiver mid-edit is invalid as often as not (a half-written
					// `Quill.yaml`). A failed pack never reaches the swap, so the last
					// good generation stays served and the failure is a log line.
					(err: unknown) =>
						server.config.logger.error(
							`[quillmark] quiver pack failed: ${err instanceof Error ? err.message : String(err)}`
						)
				);
			});
			for (const event of ['add', 'change', 'unlink', 'addDir', 'unlinkDir'] as const)
				server.watcher.on(event, (path: string) => {
					if (path.startsWith(SOURCE)) repack();
				});
		}
	};
}

/** The single build's files that the client beside it already carries under the same
 *  content-hashed name, removed once written, so the tarball holds the wasm and the fonts once:
 *  `src/app/single.ts` reads each from the client's `assets/` where the single build has none. */
function shareClientFiles(): Plugin {
	return {
		name: 'quillmark:share-client-files',
		apply: 'build',
		async writeBundle(options, bundle) {
			const out = options.dir ?? SINGLE;
			for (const file of Object.values(bundle)) {
				if (file.type !== 'asset' || /\.(css|html|json)$/.test(file.fileName)) continue;
				const shared = join(DIST, 'assets', file.fileName);
				if (existsSync(shared)) await rm(join(out, file.fileName));
			}
		}
	};
}

/** KaTeX's sheet naming its WOFF2 files alone, which every browser this client targets reads, so
 *  the tarball carries each face once. */
function mathFaces(): Plugin {
	return {
		name: 'quillmark:math-faces',
		enforce: 'pre',
		transform(code, id) {
			if (!/\/katex\/dist\/[\w.]+\.css/.test(id)) return;
			return code.replace(/,url\([^)]+\.(?:woff|ttf)\) format\("\w+"\)/g, '');
		}
	};
}

/** The stamp as a file beside the bundle, for a consumer reading the tarball without
 *  running it. `generateBundle` runs on build alone, so a dev server writes nothing. */
function carriedFile(): Plugin {
	return {
		name: 'quillmark:carried',
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'carried.json',
				source: `${JSON.stringify(CARRIED, null, '\t')}\n`
			});
		}
	};
}

export default defineConfig(({ mode }) => ({
	root: ROOT,
	// Relative asset URLs, and the client resolves the quiver off `document.baseURI`
	// for the same reason: the base is a runtime fact, so a built page serves from
	// wherever it is put.
	base: './',
	plugins: [
		svelte({
			compilerOptions: {
				runes: true
			}
		}),
		quiverSource(),
		mathFaces(),
		...(mode === 'single' ? [shareClientFiles()] : [carriedFile()])
	],
	// The client is the whole of what lands in `dist/client` and it carries no quiver,
	// so a public directory left behind by a dev run cannot ride into it. `emptyOutDir`
	// is explicit because the target sits outside the root, and it clears the client's
	// own directory rather than the `dist` it shares with the bin.
	build:
		mode === 'single'
			? {
					outDir: SINGLE,
					emptyOutDir: true,
					copyPublicDir: false,
					cssTarget: CSS_TARGET,
					// One module, one sheet and every file at the root, named in the manifest,
					// since a page opened from disk loads no module but its own inline one.
					assetsDir: '',
					assetsInlineLimit: 0,
					cssCodeSplit: false,
					manifest: true,
					// The one module is the whole client by design.
					chunkSizeWarningLimit: 4096,
					rolldownOptions: { output: { codeSplitting: false } }
				}
			: { outDir: DIST, emptyOutDir: true, copyPublicDir: false, cssTarget: CSS_TARGET },
	// A page opened from disk has no address its files sit beside, so the single build names
	// each one by the scheme the page's `fetch` answers rather than relative to the module.
	experimental:
		mode === 'single'
			? { renderBuiltUrl: (filename: string) => `${CARRIED_SCHEME}${filename}` }
			: {},
	define: { __CARRIED__: JSON.stringify(CARRIED) },
	// @quillmark/wasm ships wasm-bindgen's web target: no `.wasm` import and no
	// top-level await, so a static import is safe and Vite resolves it unaided.
	// Dev-server pre-bundling is the one exception: it relocates the package away
	// from the binary `init()` resolves against, which surfaces as
	// `runtime::init_failed`, so the package stays unbundled.
	optimizeDeps: { exclude: ['@quillmark/wasm'] }
}));
