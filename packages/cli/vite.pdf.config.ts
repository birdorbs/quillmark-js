import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

// The PDF packages `adopt <form.pdf>` and the skill's PDF scripts use, as one module in
// `dist/pdf/` with the Carlito faces the converter sets Calibri in and the licence of each
// package the module holds (`pdf/libs.mjs`), where a package that ships no licence text is
// named with the licence its manifest declares. `npm run build` runs it after the client.

const OUT = fileURLToPath(new URL('dist/pdf', import.meta.url));
/** The faces `form-fonts.mjs` reads: Carlito's Latin subset, regular and bold, upright and italic. */
const CARLITO = /^carlito-latin-(400|700)-(normal|italic)\.woff$/;

/** A package's root and name from a module id under `node_modules/`. */
function packageOf(id: string): { root: string; name: string } | undefined {
	const match = /^(.*[\\/]node_modules[\\/])((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(id);
	return match ? { root: match[1]! + match[2]!, name: match[2]!.replace(/\\/g, '/') } : undefined;
}

function carried(): Plugin {
	return {
		name: 'quillmark:pdf-carried',
		apply: 'build',
		async generateBundle(_, bundle) {
			const packages = new Map<string, string>();
			for (const file of Object.values(bundle))
				if (file.type === 'chunk')
					for (const id of Object.keys(file.modules)) {
						const found = packageOf(id);
						if (found) packages.set(found.name, found.root);
					}
			const carlito = dirname(
				fileURLToPath(import.meta.resolve('@fontsource/carlito/package.json'))
			);
			packages.set('@fontsource/carlito', carlito);
			await mkdir(join(OUT, 'licenses'), { recursive: true });
			for (const [name, root] of [...packages].sort()) {
				const to = join(OUT, 'licenses', `${name.replace('/', '__')}.txt`);
				const licence = (await readdir(root)).find((file) => /^licen[cs]e/i.test(file));
				if (licence) {
					await copyFile(join(root, licence), to);
					continue;
				}
				const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
					version: string;
					license?: string;
					author?: string | { name: string };
					repository?: string | { url: string };
				};
				if (!manifest.license) throw new Error(`${name} names no licence, and the bundle holds it`);
				const author = typeof manifest.author === 'object' ? manifest.author.name : manifest.author;
				const repository =
					typeof manifest.repository === 'object' ? manifest.repository.url : manifest.repository;
				await writeFile(
					to,
					[
						`${name} ${manifest.version} is licensed ${manifest.license}, as its package.json declares; it ships no licence text.`,
						...(author ? [`Author: ${author}`] : []),
						...(repository ? [`Source: ${repository}`] : []),
						''
					].join('\n')
				);
			}
			await mkdir(join(OUT, 'carlito'), { recursive: true });
			for (const face of (await readdir(join(carlito, 'files'))).filter((file) =>
				CARLITO.test(file)
			))
				await copyFile(join(carlito, 'files', face), join(OUT, 'carlito', face));
		}
	};
}

export default defineConfig({
	plugins: [carried()],
	build: {
		ssr: fileURLToPath(new URL('pdf/libs.mjs', import.meta.url)),
		outDir: OUT,
		emptyOutDir: true,
		copyPublicDir: false,
		minify: true,
		target: 'node22',
		rolldownOptions: {
			external: [/^node:/],
			output: {
				format: 'es',
				entryFileNames: 'libs.js',
				codeSplitting: false,
				legalComments: 'inline'
			}
		}
	},
	ssr: { noExternal: true }
});
