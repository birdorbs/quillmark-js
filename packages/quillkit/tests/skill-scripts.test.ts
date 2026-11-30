/**
 * The scripts the package ships for an agent building a quill (`skill/scripts/`), spawned as
 * the agent spawns them, over PDFs this package's own `render` wrote.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { render } from '../src/render.js';
import { scratch } from './helpers/collection.js';

const run = promisify(execFile);
const script = (name: string) =>
	fileURLToPath(new URL(`../skill/scripts/${name}.mjs`, import.meta.url));

/** A real Typst backend load and two pages compiled. */
const RENDER_MS = 120_000;

const temp = scratch('quillkit-skill-');
afterEach(() => temp.cleanup());

async function pdfs(): Promise<{ example: string; seed: string }> {
	const root = await temp.collection();
	const out = await temp.dir();
	const one = async (kind: 'example' | 'seed') =>
		(await render(root, 'showcase', { source: { kind }, format: 'pdf', out })).files[0]!;
	return { example: await one('example'), seed: await one('seed') };
}

interface Comparison {
	within: boolean;
	rows: unknown[];
	onlySource: unknown[];
}

describe('compare', () => {
	it(
		'passes a render against itself, pairing every line',
		async () => {
			const { example } = await pdfs();
			const { stdout } = await run(process.execPath, [
				script('compare'),
				example,
				example,
				'--json'
			]);
			const result = JSON.parse(stdout) as Comparison;
			expect(result.within).toBe(true);
			expect(result.rows.length).toBeGreaterThan(0);
			expect(result.onlySource).toEqual([]);
		},
		RENDER_MS
	);

	it(
		'fails the blank page against the filled one, naming the lines it lacks',
		async () => {
			const { example, seed } = await pdfs();
			const failed = await run(process.execPath, [script('compare'), example, seed, '--json']).then(
				() => undefined,
				(error: { code: number; stdout: string }) => error
			);
			expect(failed?.code).toBe(1);
			const result = JSON.parse(failed!.stdout) as Comparison;
			expect(result.within).toBe(false);
			expect(result.onlySource.length).toBeGreaterThan(0);
		},
		RENDER_MS
	);
});

describe('intake', () => {
	it(
		'reads every page with the lines it sets',
		async () => {
			const { example } = await pdfs();
			const { stdout } = await run(process.execPath, [script('intake'), example, '--json']);
			const { pages } = JSON.parse(stdout) as { pages: { lines: unknown[] }[] };
			expect(pages.length).toBeGreaterThan(0);
			expect(pages.flatMap((page) => page.lines).length).toBeGreaterThan(0);
		},
		RENDER_MS
	);
});
