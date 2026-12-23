/**
 * The hints `render` and `check` add to what a quill lacks: the command that adds a `@preview`
 * package or a family, and where any other family's files go.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Engine, type Diagnostic } from '@quillmark/wasm';
import { typstFonts } from '@quillmark/fonts/node';
import { checkQuill } from '../src/check.js';
import { render, withAdoptHints } from '../src/render.js';
import { quillAtPath } from '../src/quill/target.js';
import { scratch } from './helpers/collection.js';

const RENDER_MS = 120_000;

const temp = scratch('quillmark-render-hints-');
afterEach(() => temp.cleanup());

/** A quill at `src/` in a fresh working directory, its plate `plate`. */
async function quillIn(plate: string): Promise<string> {
	const cwd = await temp.dir();
	await mkdir(join(cwd, 'src'));
	await writeFile(
		join(cwd, 'src/Quill.yaml'),
		'quill:\n  name: hints\n  version: 0.0.1\n  backend: typst\n  description: d\ntypst:\n  plate_file: main.typ\n'
	);
	await writeFile(join(cwd, 'src/main.typ'), plate);
	return cwd;
}

const missing = (spec: string): Diagnostic =>
	({
		severity: 'error',
		code: 'typst::package_not_found',
		message: `package not found (searched for ${spec})`,
		args: { package: spec }
	}) as Diagnostic;

describe('render hints', () => {
	it('names adopt on the quill for a @preview package it does not vendor', async () => {
		const cwd = await quillIn('');
		const [preview, local] = await withAdoptHints(
			[missing('@preview/cetz:0.4.2'), missing('@local/own:0.1.0')],
			join(cwd, 'src'),
			cwd
		);
		expect(preview!.hint).toBe('`npx quillmark adopt src` adds it');
		expect(local!.hint).toBeUndefined();
	});

	it('names adopt bare where the quill is the working directory', async () => {
		const cwd = await quillIn('');
		const [hinted] = await withAdoptHints(
			[missing('@preview/cetz:0.4.2')],
			join(cwd, 'src'),
			join(cwd, 'src')
		);
		expect(hinted!.hint).toBe('`npx quillmark adopt` adds it');
	});

	it(
		'names adopt for a family it carries, and assets/fonts/ for one it does not',
		async () => {
			const [carried] = (await typstFonts()).families.map(({ name }) => name);
			const cwd = await quillIn(
				`#text(font: "${carried}")[carried]\n#text(font: "Nosuch Family")[elsewhere]\n`
			);
			const { diagnostics } = await render({
				quill: quillAtPath('src', cwd),
				blank: false,
				out: 'out.pdf',
				fonts: [],
				cwd
			});
			const hintOf = (family: string): string | undefined =>
				diagnostics.find((d) => d.message.toLowerCase().endsWith(family.toLowerCase()))?.hint;
			expect(hintOf(carried!)).toContain('`npx quillmark adopt src`');
			expect(hintOf('Nosuch Family')).toMatch(/in src\/assets\/fonts\/$/);

			const checked = await checkQuill(new Engine(), quillAtPath('src', cwd), cwd);
			for (const family of [carried!, 'Nosuch Family'])
				expect(checked.diagnostics.map((d) => d.hint)).toContain(hintOf(family));
		},
		RENDER_MS
	);
});
