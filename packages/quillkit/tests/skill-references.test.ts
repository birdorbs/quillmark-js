/**
 * The reference pages the package ships for an agent building a quill (`skill/*.md`): their
 * sample `Quill.yaml`, plate, document and vendored template, read out of the pages and laid
 * out as a quiver, pass the gate and render as the pages print them.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { fromDir } from '@quillmark/quiver/node';
import { gate } from '../src/gate.js';
import { render, type Source } from '../src/render.js';
import { scratch } from './helpers/collection.js';

/** A real Typst backend load and three documents compiled. */
const RENDER_MS = 120_000;

const temp = scratch('quillkit-references-');
afterEach(async () => {
	vi.restoreAllMocks();
	await temp.cleanup();
});

const page = (name: string) =>
	readFile(fileURLToPath(new URL(`../skill/${name}`, import.meta.url)), 'utf8');

/** Every fenced block of `lang` in `markdown`, in page order. */
const blocks = (markdown: string, lang: string): string[] =>
	[...markdown.matchAll(new RegExp(`^\`\`\`${lang}\\n([\\s\\S]*?)^\`\`\`$`, 'gm'))].map(
		(found) => found[1]!
	);

/** The one fenced block of `lang` in `markdown`, from `heading` on when one is named. */
function block(markdown: string, lang: string, heading?: string): string {
	const from =
		heading === undefined ? markdown : markdown.slice(markdown.indexOf(`\n${heading}\n`));
	const found = blocks(from, lang);
	expect(found, `one \`\`\`${lang} block`).toHaveLength(1);
	return found[0]!;
}

/** The smallest PNG there is: one opaque pixel. */
function png(): Buffer {
	const crc = (bytes: Buffer): number => {
		let c = ~0;
		for (const byte of bytes) {
			c ^= byte;
			for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
		}
		return ~c >>> 0;
	};
	const chunk = (type: string, data: Buffer): Buffer => {
		const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
		const length = Buffer.alloc(4);
		length.writeUInt32BE(data.length);
		const sum = Buffer.alloc(4);
		sum.writeUInt32BE(crc(body));
		return Buffer.concat([length, body, sum]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(1, 0);
	header.writeUInt32BE(1, 4);
	header.writeUInt8(8, 8);
	header.writeUInt8(0, 9);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(Buffer.from([0, 0]))),
		chunk('IEND', Buffer.alloc(0))
	]);
}

/** The pages' samples as a quiver on disk, the sample document beside it. */
async function laid(): Promise<{ root: string; ref: string; document: string }> {
	const quillYaml = block(await page('quill-yaml.md'), 'yaml');
	const document = block(await page('quill-yaml.md'), 'text', '## A document');
	const plate = block(await page('plate-patterns.md'), 'typst');
	const { name, version } = (parse(quillYaml) as { quill: { name: string; version: string } })
		.quill;

	const root = await temp.dir();
	const quill = join(root, 'quills', name, version);
	await mkdir(join(quill, 'assets'), { recursive: true });
	await writeFile(join(root, 'Quiver.yaml'), 'name: references\n');
	await writeFile(join(quill, 'Quill.yaml'), quillYaml);
	await writeFile(join(quill, 'plate.typ'), plate);
	for (const [, asset] of plate.matchAll(/image\("(assets\/[^"]+\.png)"/g))
		await writeFile(join(quill, asset!), png());
	const at = join(root, 'document.md');
	await writeFile(at, document);
	return { root, ref: `${name}@${version}`, document: at };
}

/** `from-typst.md`'s samples as a quiver on disk: the template vendored under the quill. */
async function wrapped(): Promise<{ root: string; ref: string }> {
	const markdown = await page('from-typst.md');
	const manifest = block(markdown, 'toml');
	const quillYaml = block(markdown, 'yaml');
	const [template, plate, ...more] = blocks(markdown, 'typst');
	expect(more, 'the template, then the plate').toEqual([]);
	const { name, version } = (parse(quillYaml) as { quill: { name: string; version: string } })
		.quill;
	const entrypoint = /^entrypoint = "(.+)"$/m.exec(manifest)![1]!;

	const root = await temp.dir();
	const quill = join(root, 'quills', name, version);
	await mkdir(join(quill, 'packages', 'template'), { recursive: true });
	await writeFile(join(root, 'Quiver.yaml'), 'name: references\n');
	await writeFile(join(quill, 'Quill.yaml'), quillYaml);
	await writeFile(join(quill, 'plate.typ'), plate!);
	await writeFile(join(quill, 'packages', 'template', 'typst.toml'), manifest);
	await writeFile(join(quill, 'packages', 'template', entrypoint), template!);
	return { root, ref: `${name}@${version}` };
}

describe('the reference samples', () => {
	it('parse the sample document cleanly against the sample quill', async () => {
		const { root, ref, document } = await laid();
		const { init } = await import('@quillmark/wasm');
		const { formatDiagnostic } = await init();
		const quill = await (await fromDir(root)).getQuill(ref);
		const doc = quill.parse(await readFile(document, 'utf8'));
		try {
			const said = [...quill.warnings, ...doc.warnings, ...quill.validate(doc)];
			expect(said.map((d) => formatDiagnostic(d))).toEqual([]);
		} finally {
			doc.free();
		}
	});

	it(
		'pass `check --strict`',
		async () => {
			const { root } = await laid();
			const said = vi.spyOn(console, 'error').mockImplementation(() => {});
			vi.spyOn(console, 'log').mockImplementation(() => {});
			const verdict = await gate(root, { strict: true });
			expect(verdict, said.mock.calls.flat().join('\n')).toEqual({ pass: 1, fail: 0 });
		},
		RENDER_MS
	);

	it(
		'render the example, the seed and the sample document to a PDF, unwarned',
		async () => {
			const { root, ref, document } = await laid();
			const out = await temp.dir();
			const sources: Source[] = [
				{ kind: 'example' },
				{ kind: 'seed' },
				{ kind: 'file', path: document }
			];
			for (const source of sources) {
				const { files, warnings, what } = await render(root, ref, { source, format: 'pdf', out });
				expect(warnings, what).toEqual([]);
				expect(files).toHaveLength(1);
				expect((await readFile(files[0]!)).subarray(0, 5).toString('latin1')).toBe('%PDF-');
			}
		},
		RENDER_MS
	);

	it(
		'wrap a vendored Typst template: the gate passes and the example and seed render unwarned',
		async () => {
			const { root, ref } = await wrapped();
			const said = vi.spyOn(console, 'error').mockImplementation(() => {});
			vi.spyOn(console, 'log').mockImplementation(() => {});
			const verdict = await gate(root, { strict: true });
			expect(verdict, said.mock.calls.flat().join('\n')).toEqual({ pass: 1, fail: 0 });

			const out = await temp.dir();
			const sources: Source[] = [{ kind: 'example' }, { kind: 'seed' }];
			for (const source of sources) {
				const { files, warnings, what } = await render(root, ref, { source, format: 'pdf', out });
				expect(warnings, what).toEqual([]);
				expect(files).toHaveLength(1);
			}
		},
		RENDER_MS
	);
});
