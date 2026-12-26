import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
export default {
	base: './',
	plugins: [svelte({ configFile: false, compilerOptions: { runes: true } })],
	resolve: { alias: { '@quillmark/svelte': fileURLToPath(new URL('../svelte/src/lib/visual-entry.ts', import.meta.url)) } },
	build: { target: 'es2022', modulePreload: false, assetsInlineLimit: 0 }
};
