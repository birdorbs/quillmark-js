// Writes the spike's quills beside the built page as JSON, one file tree each, text as text
// and the rest in base64: a static host that serves only the types it knows refuses a
// `.quill`. Takes the built page's folder, `tiles/dist` if unnamed, then a folder of real
// formats, `<name>/<version>/`, for the documents that open on one. Run after `vite build`, over the quiver `npm run quiver -- --drafts` packs.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fromBuiltDir } from '@quillmark/quiver/node';

const quiver = await fromBuiltDir(fileURLToPath(new URL('../static/quiver', import.meta.url)));
const out = pathToFileURL(
	resolve(process.argv[2] ?? fileURLToPath(new URL('dist', import.meta.url)), 'quills') + '/'
);
await mkdir(out, { recursive: true });
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
for (const name of ['invoice', 'usaf_memo', 'showcase']) {
	await write(name, [...(await quiver.getQuill(name)).toTree()]);
}
const real = process.argv[3];
for (const name of real ? ['usaf_memo', 'medal_citation', 'classic_resume'] : []) {
	const versions = await readdir(join(real, name));
	const latest = versions.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
	const root = join(real, name, latest);
	const entries = await readdir(root, { recursive: true, withFileTypes: true });
	const files = entries.filter((entry) => entry.isFile()).map((e) => join(e.parentPath, e.name));
	await write(
		`real_${name}`,
		await Promise.all(files.map(async (at) => [relative(root, at), await readFile(at)]))
	);
}

async function write(name, tree) {
	const files = tree.map(([path, bytes]) => {
		try {
			return { path, text: utf8.decode(bytes) };
		} catch {
			return { path, base64: Buffer.from(bytes).toString('base64') };
		}
	});
	await writeFile(new URL(`${name}.json`, out), JSON.stringify(files));
}
