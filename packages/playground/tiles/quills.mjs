// Writes the spike's quills beside the built page as JSON, one file tree each, text as text
// and the rest in base64: a static host that serves only the types it knows refuses a
// `.quill`. Run after `vite build`, over the quiver `npm run quiver -- --drafts` packs.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { fromBuiltDir } from '@quillmark/quiver/node';

const quiver = await fromBuiltDir(fileURLToPath(new URL('../static/quiver', import.meta.url)));
const out = new URL('dist/quills/', import.meta.url);
await mkdir(out, { recursive: true });
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
for (const name of ['invoice', 'usaf_memo', 'showcase']) {
	const files = [...(await quiver.getQuill(name)).toTree()].map(([path, bytes]) => {
		try {
			return { path, text: utf8.decode(bytes) };
		} catch {
			return { path, base64: Buffer.from(bytes).toString('base64') };
		}
	});
	await writeFile(new URL(`${name}.json`, out), JSON.stringify(files));
}
