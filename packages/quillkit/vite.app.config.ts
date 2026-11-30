import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';
import { carried } from '../../scripts/carried.mjs';
import { CSS_TARGET } from '../../scripts/css-target.mjs';
import { englishTables, settable } from './settable.js';
import { SETTABLE } from './src/paths.js';

// The app client, built: `app/` is its browser tree, landing at `dist/app` beside studio's
// `dist/client`. The two clients share the modules they have in common by relative import
// and nothing else, so each bundle carries only what its own graph reaches. There is no dev
// server here: `quillkit serve app` serves this build over a packed quiver.

const ROOT = fileURLToPath(new URL('app', import.meta.url));
const DIST = fileURLToPath(new URL('dist/app', import.meta.url));

/** The keys `App.yaml` may set, read off the tables this bundle compiles in (`settable.ts`). */
function settableFile(): Plugin {
	return {
		name: 'app:settable',
		async writeBundle() {
			await writeFile(SETTABLE, `${JSON.stringify(settable(await englishTables()), null, '\t')}\n`);
		}
	};
}

export default defineConfig({
	root: ROOT,
	// Relative asset URLs, and the client resolves `app.json` and the quiver off
	// `document.baseURI`, so a built app serves from wherever it is put.
	base: './',
	plugins: [
		svelte({
			compilerOptions: {
				runes: true
			}
		}),
		settableFile()
	],
	build: { outDir: DIST, emptyOutDir: true, copyPublicDir: false, cssTarget: CSS_TARGET },
	define: { __CARRIED__: JSON.stringify(carried()) },
	optimizeDeps: { exclude: ['@quillmark/wasm'] }
});
