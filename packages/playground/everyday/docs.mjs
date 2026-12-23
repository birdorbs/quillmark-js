// Writes the page's formats and documents beside the build: node everyday/docs.mjs <quiver package> <dist> [folder of more .md].
// The formats are @airmark/quiver's, named by path since the playground does not depend on it.
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, fromBuiltDir } from '@quillmark/quiver/node';
import { init } from '@quillmark/wasm';

const [from, to, more] = process.argv.slice(2).map((path) => resolve(path));
const built = await mkdtemp(join(tmpdir(), 'everyday-'));
await build(from, built, { drafts: true });
const quiver = await fromBuiltDir(built);
const { Document } = await init();
await mkdir(join(to, 'quills'), { recursive: true });
await mkdir(join(to, 'docs'), { recursive: true });

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const written = new Set();
for (const dir of [join(from, 'templates'), more].filter(Boolean))
	for (const file of (await readdir(dir)).filter((name) => name.endsWith('.md'))) {
		const doc = Document.parse(await readFile(join(dir, file), 'utf8'));
		const quill = await quiver.getQuill(doc.quillRef);
		quill.conform(doc);
		const { name } = quill.metadata;
		const text = JSON.stringify({ quill: name, stored: doc.toStored() });
		await writeFile(join(to, 'docs', file.replace('.md', '.json')), text);
		doc.free();
		if (written.has(name)) continue;
		written.add(name);
		const files = [...quill.toTree()].map(([path, bytes]) => {
			try {
				return { path, text: utf8.decode(bytes) };
			} catch {
				return { path, base64: Buffer.from(bytes).toString('base64') };
			}
		});
		await writeFile(join(to, 'quills', `${name}.json`), JSON.stringify(files));
	}
console.log([...written].join(' '));
