// The versions a quillmark bundle carries, which a consumer holding a tarball nobody can
// `npm ls` needs in a bug report. quillmark's `vite.config.ts` compiles them into the client
// and writes them beside it as `carried.json`, and `release.yml` renders that file into the
// release's notes: `node scripts/carried.mjs --line --from <carried.json>`.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './workspace.mjs';

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** What a client built here carries, keyed by registry name, at the versions installed. */
export const carried = () =>
	Object.fromEntries(
		['svelte', 'quiver', 'fonts', 'wasm'].map((dir) => {
			const name = `@quillmark/${dir}`;
			return [name, json(join(ROOT, 'node_modules', name, 'package.json')).version];
		})
	);

if (import.meta.main) {
	const each = Object.entries(json(process.argv[process.argv.indexOf('--from') + 1]));
	console.log(`Carries ${each.map(([name, version]) => `\`${name}\` ${version}`).join(', ')}.`);
}
