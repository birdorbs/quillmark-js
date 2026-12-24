/**
 * The shared grammar, held: every case in `@quillmark/wasm`'s `conformance.json` produces its
 * exit code, its report's `ok`, its files and any codes it lists, run against the built bin,
 * and leaves the files it was laid beside as they were.
 * The native CLI's tests run the same file (INVARIANTS §"The shared grammar").
 */

import { describe, it, expect, afterAll } from 'vitest';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { quillmark, type Report } from './helpers/bin.js';
import { scratch } from './helpers/collection.js';

/** Beside the package's runtime entry, one directory up: the package exports no file path. */
const SPEC = join(
	dirname(createRequire(import.meta.url).resolve('@quillmark/wasm')),
	'..',
	'conformance.json'
);

interface Case {
	args: string[];
	exit: number;
	ok: boolean;
	files: string[];
	codes?: string[];
}

interface Spec {
	quills: Record<string, Record<string, string>>;
	documents: Record<string, string>;
	cases: Case[];
}

const spec = JSON.parse(await readFile(SPEC, 'utf8')) as Spec;
const temp = scratch('quillmark-conformance-');
afterAll(() => temp.cleanup());

/** Every file under `root`, by its slashed path. */
async function read(root: string): Promise<Record<string, string>> {
	const entries = await readdir(root, { recursive: true, withFileTypes: true });
	const files = entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
	return Object.fromEntries(
		await Promise.all(
			files.map(async (at) => [
				relative(root, at).split(sep).join('/'),
				await readFile(at, 'latin1')
			])
		)
	);
}

describe('the shared grammar', () => {
	it.each(spec.cases.map((c) => [c.args.join(' '), c] as const))('quillmark %s', async (_, c) => {
		const dir = await temp.dir();
		for (const [root, files] of [...Object.entries(spec.quills), ['', spec.documents] as const])
			for (const [path, contents] of Object.entries(files)) {
				const at = join(dir, root, path);
				await mkdir(dirname(at), { recursive: true });
				await writeFile(at, contents);
			}
		const laid = await read(dir);

		const { code, stdout } = await quillmark([...c.args, '--json'], dir).then(
			({ stdout }) => ({ code: 0, stdout }),
			(err: { code: number; stdout: string }) => err
		);
		const what = `quillmark ${c.args.join(' ')}\n${stdout}`;
		expect(code, what).toBe(c.exit);
		const report = JSON.parse(stdout) as Report;
		expect(report.ok, what).toBe(c.ok);
		const held = await read(dir);
		expect(
			Object.keys(held)
				.filter((f) => !(f in laid))
				.sort(),
			what
		).toEqual(c.files);
		expect(held, what).toMatchObject(laid);
		expect(
			report.files.map((f) => f.split(sep).join('/')),
			what
		).toEqual(c.files);
		if (c.codes) expect(report.diagnostics.map((d) => d.code)).toEqual(c.codes);
	});
});
