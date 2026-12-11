/**
 * The shared grammar, held: every case in `@quillmark/wasm`'s `conformance.json` produces its
 * exit code, its report's `ok`, its files and any codes it lists, run against the built bin.
 * The native CLI's tests run the same file (INVARIANTS §"The shared grammar").
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratch } from './helpers/collection.js';

const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));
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
beforeAll(() => {
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);
});

async function lay(dir: string, files: Record<string, string>): Promise<string[]> {
	for (const [path, contents] of Object.entries(files)) {
		await mkdir(dirname(join(dir, path)), { recursive: true });
		await writeFile(join(dir, path), contents);
	}
	return Object.keys(files);
}

async function walk(root: string, at = root): Promise<string[]> {
	const out: string[] = [];
	for (const entry of await readdir(at, { withFileTypes: true })) {
		const path = join(at, entry.name);
		if (entry.isDirectory()) out.push(...(await walk(root, path)));
		else out.push(relative(root, path).split(sep).join('/'));
	}
	return out;
}

function run(args: string[], cwd: string): Promise<{ code: number; stdout: string }> {
	return new Promise((ok) =>
		execFile(process.execPath, [BIN, ...args, '--json'], { cwd }, (err, stdout) =>
			ok({ code: err ? ((err as { code?: number }).code ?? -1) : 0, stdout })
		)
	);
}

describe('the shared grammar', () => {
	it.each(spec.cases.map((c) => [c.args.join(' '), c] as const))(
		'quillmark %s',
		async (_, c) => {
			const dir = await temp.dir();
			const laid: string[] = [];
			for (const [name, files] of Object.entries(spec.quills))
				laid.push(...(await lay(join(dir, name), files)).map((f) => `${name}/${f}`));
			laid.push(...(await lay(dir, spec.documents)));

			const { code, stdout } = await run(c.args, dir);
			const what = `quillmark ${c.args.join(' ')}\n${stdout}`;
			expect(code, what).toBe(c.exit);
			const report = JSON.parse(stdout) as {
				ok: boolean;
				files: string[];
				diagnostics: { code?: string }[];
			};
			expect(report.ok, what).toBe(c.ok);
			const written = (await walk(dir)).filter((f) => !laid.includes(f)).sort();
			expect(written, what).toEqual(c.files);
			expect(
				report.files.map((f) => f.split(sep).join('/')),
				what
			).toEqual(c.files);
			if (c.codes) expect(report.diagnostics.map((d) => d.code)).toEqual(c.codes);
		},
		120_000
	);
});
