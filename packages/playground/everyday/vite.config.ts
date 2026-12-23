import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { CSS_TARGET } from '../../../scripts/css-target.mjs';

// The flat editor over formats in daily use, laid out as the web app is. Every address in the build is relative, so the
// output runs from whatever path a static host puts it under.
export default defineConfig({
	root: fileURLToPath(new URL('.', import.meta.url)),
	base: './',
	publicDir: false,
	plugins: [svelte({ configFile: false, compilerOptions: { runes: true } })],
	build: { outDir: 'dist', emptyOutDir: true, cssTarget: CSS_TARGET, assetsInlineLimit: 0 },
	optimizeDeps: { exclude: ['@quillmark/wasm'] }
});
