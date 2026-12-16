/**
 * The reference pages the package ships for an agent building a quill (`skill/*.md`): their
 * sample `Quill.yaml`, plate, document and vendored template, read out of the pages and laid
 * out as a quiver, pass the gate and render as the pages print them.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { fromDir } from '@quillmark/quiver/node';
import { gate, renderPdf } from './helpers/verbs.js';
import { scratch } from './helpers/collection.js';

/** A real Typst backend load and three documents compiled. */
const RENDER_MS = 120_000;

const temp = scratch('quillmark-references-');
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

/** The pages' samples under `quills/` on disk, the sample document beside it. */
async function laid(): Promise<{ root: string; ref: string; document: string }> {
	const quillYaml = block(await page('quill-yaml.md'), 'yaml');
	const document = block(await page('quill-yaml.md'), 'text', '## A document');
	const plate = block(await page('plate-patterns.md'), 'typst');
	const { name, version } = (parse(quillYaml) as { quill: { name: string; version: string } })
		.quill;

	const root = await temp.dir();
	const quill = join(root, 'quills', name, version);
	await mkdir(join(quill, 'assets'), { recursive: true });
	await writeFile(join(quill, 'Quill.yaml'), quillYaml);
	await writeFile(join(quill, 'plate.typ'), plate);
	for (const [, asset] of plate.matchAll(/image\("(assets\/[^"]+\.png)"/g))
		await writeFile(join(quill, asset!), png());
	const at = join(root, 'document.md');
	await writeFile(at, document);
	return { root, ref: `${name}@${version}`, document: at };
}

/** `from-typst.md`'s samples under `quills/` on disk: the template vendored in the quill. */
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
			const { pass, fail, said } = await gate(root, { strict: true });
			expect({ pass, fail }, said.join('\n')).toEqual({ pass: 1, fail: 0 });
		},
		RENDER_MS
	);

	it(
		'render the example, the seed and the sample document to a PDF, unwarned',
		async () => {
			const { root, ref, document } = await laid();
			const out = await temp.dir();
			for (const source of ['example', 'blank', { path: document }] as const) {
				const { file, warnings } = await renderPdf(root, ref, source, out);
				expect(warnings, JSON.stringify(source)).toEqual([]);
				expect((await readFile(file)).subarray(0, 5).toString('latin1')).toBe('%PDF-');
			}
		},
		RENDER_MS
	);

	it(
		'wrap a vendored Typst template: the gate passes and the example and seed render unwarned',
		async () => {
			const { root, ref } = await wrapped();
			const { pass, fail, said } = await gate(root, { strict: true });
			expect({ pass, fail }, said.join('\n')).toEqual({ pass: 1, fail: 0 });

			const out = await temp.dir();
			for (const source of ['example', 'blank'] as const) {
				const { warnings } = await renderPdf(root, ref, source, out);
				expect(warnings, source).toEqual([]);
			}
		},
		RENDER_MS
	);
});

describe('the commands the pages and the plugin spell', () => {
	const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));
	const SKILLS = fileURLToPath(new URL('../../../plugins/quillmark/skills/', import.meta.url));

	const texts = async () => [
		...(await Promise.all(
			(await readdir(fileURLToPath(new URL('../skill/', import.meta.url))))
				.filter((f) => f.endsWith('.md'))
				.map(page)
		)),
		...(await Promise.all(
			(await readdir(SKILLS)).map((skill) => readFile(join(SKILLS, skill, 'SKILL.md'), 'utf8'))
		))
	];

	it('name `docs` pages this quillmark prints', async () => {
		const named = new Set(
			(await texts()).flatMap((text) =>
				[...text.matchAll(/npx quillmark(?:@[\w.]+)? docs ([\w-]+)/g)].map((m) => m[1]!)
			)
		);
		expect(named.size).toBeGreaterThan(0);
		for (const name of named)
			await expect(
				promisify(execFile)(process.execPath, [BIN, 'docs', name]),
				name
			).resolves.toMatchObject({ stdout: expect.stringMatching(/^#{1,3} /) });
	});

	it('name verbs this quillmark has', async () => {
		const spelled = new Set(
			(await texts()).flatMap((text) =>
				[...text.matchAll(/npx quillmark(?:@[\w.]+)? ([a-z]+)/g)].map((m) => m[1]!)
			)
		);
		expect(spelled.size).toBeGreaterThan(0);
		const { stdout } = await promisify(execFile)(process.execPath, [BIN, '--help']);
		for (const verb of spelled) expect(stdout, verb).toMatch(new RegExp(`^ {2}${verb}\\b`, 'm'));
	});
});
