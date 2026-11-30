/**
 * The keys `App.yaml` may set under `strings:`, read off the English tables the app bundle
 * compiles in: the app's own and the two surfaces' in the built `@quillmark/svelte`. A key
 * whose English is a string is settable; one whose English is a function inserts a value,
 * and is set only from a custom shell. `vite.app.config.ts` writes the reading to
 * `dist/strings.json`, which the bin reads, so the validator and the client read one table.
 */

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export type Group = 'app' | 'editor' | 'preview';

/** Each group's keys: `plain` settable from `App.yaml`, `valued` not. */
export type Settable = Record<Group, { plain: string[]; valued: string[] }>;

const svelteDist = dirname(createRequire(import.meta.url).resolve('@quillmark/svelte'));

const TABLES: Record<Group, { module: string; name: string }> = {
	app: {
		module: fileURLToPath(new URL('app/strings.ts', import.meta.url)),
		name: 'DEFAULT_APP_STRINGS'
	},
	editor: { module: join(svelteDist, 'visual/strings.js'), name: 'DEFAULT_VISUAL_STRINGS' },
	preview: { module: join(svelteDist, 'preview/strings.js'), name: 'DEFAULT_PREVIEW_STRINGS' }
};

/** The three English tables, evaluated. They import stylesheets, so Vite loads them. */
export async function englishTables(): Promise<Record<Group, Record<string, unknown>>> {
	const server = await createServer({
		configFile: false,
		logLevel: 'error',
		appType: 'custom',
		server: { middlewareMode: true, hmr: false, ws: false }
	});
	try {
		const out = {} as Record<Group, Record<string, unknown>>;
		for (const [group, { module, name }] of Object.entries(TABLES) as [
			Group,
			(typeof TABLES)[Group]
		][])
			out[group] = (await server.ssrLoadModule(module))[name] as Record<string, unknown>;
		return out;
	} finally {
		await server.close();
	}
}

export function settable(tables: Record<Group, Record<string, unknown>>): Settable {
	const out = {} as Settable;
	for (const [group, table] of Object.entries(tables) as [Group, Record<string, unknown>][]) {
		const keys = Object.keys(table).sort();
		out[group] = {
			plain: keys.filter((key) => typeof table[key] === 'string'),
			valued: keys.filter((key) => typeof table[key] !== 'string')
		};
	}
	return out;
}
