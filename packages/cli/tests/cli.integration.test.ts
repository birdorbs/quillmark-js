/**
 * The bin, as an author reaches it: `dist/bin/quillmark.js` spawned in a quill or a `quills/` folder.
 *
 * Every other test in this package imports `src/`, which is what makes this one worth
 * its seconds: what an author reaches is a linked bin, and nothing that imports a module
 * proves one works. It pins what the tool carries (the packer, the engine and the client,
 * resolved out of its own dependencies and nothing beside the source) and a real render of
 * every quill's seed and example, that last being what a gate for quills is.
 *
 * It runs against `dist/`, so it needs the package built: both halves, since the verbs that
 * serve reach for the client. The root `npm run build` does that in an order `tsc` here
 * depends on, which is what CI runs before it tests.
 */

import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { init } from '@quillmark/wasm';
import { MARK } from '../src/app/out.js';
import { scratch } from './helpers/collection.js';

const run = promisify(execFile);

/** The bin as npm links it, not the TypeScript behind it. */
const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));
const MANIFEST = fileURLToPath(new URL('../package.json', import.meta.url));

/** A real Typst backend load and one page compiled. */
const RENDER_MS = 120_000;

const temp = scratch('quillmark-cli-');
const children: ChildProcess[] = [];
afterEach(async () => {
	for (const child of children.splice(0)) child.kill('SIGTERM');
	await temp.cleanup();
});

beforeAll(() => {
	expect(existsSync(BIN), `${BIN} is missing: run \`npm run build -w packages/cli\` first`).toBe(
		true
	);
});

/** The report a verb prints under `--json`. */
interface Report {
	ok: boolean;
	files: string[];
	diagnostics: { severity: string; code?: string; message: string; path?: string; file?: string }[];
	checked: { what: string; ok: boolean }[];
}

/** A verb that fails, as its rejection: the message carries stderr, `stdout` the rest, and
 *  `code` the exit code. */
async function refused(
	args: string[],
	cwd: string
): Promise<Error & { stdout?: string; code?: number }> {
	return run(process.execPath, [BIN, ...args], { cwd }).then(
		() => new Error(`quillmark ${args.join(' ')} succeeded`),
		(err: Error) => err
	);
}

/** A verb that serves, started: the front door it prints, the process, and what it has said. */
async function started(
	args: string[],
	cwd: string,
	env: NodeJS.ProcessEnv = {}
): Promise<{ url: URL; child: ChildProcess; said: () => string }> {
	const child = spawn(process.execPath, [BIN, ...args, '-p', '0'], {
		cwd,
		env: { ...process.env, ...env },
		stdio: ['ignore', 'pipe', 'pipe']
	});
	children.push(child);
	let out = '';
	child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
	child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
	const url = await new Promise<URL>((ok, no) => {
		const timer = setTimeout(() => no(new Error(`no address in: ${out}`)), 45_000);
		child.stdout.on('data', () => {
			const match = /http:\/\/\S+/.exec(out);
			if (match) {
				clearTimeout(timer);
				ok(new URL(match[0]));
			}
		});
		child.on('exit', (code) => no(new Error(`exited ${code}: ${out}`)));
		child.on('error', no);
	});
	return { url, child, said: () => out };
}

/** A verb that serves, started, and the front door it prints. */
async function serving(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<URL> {
	return (await started(args, cwd, env)).url;
}

describe('quillmark check', () => {
	it(
		'gates the reference quills end-to-end',
		async () => {
			// A non-zero exit rejects, carrying the gate's own output as the failure.
			const { stdout } = await run(process.execPath, [BIN, 'check'], {
				cwd: await temp.collection()
			});

			expect(stdout).toContain('pass  showcase@1.0.0 (empty, blank, example)');
			expect(stdout).toContain('pass  usaf_memo@0.0.0 (empty, blank, example)');
			expect(stdout).toContain('2/2 passed');
		},
		RENDER_MS
	);

	it(
		'checks the quill the working directory is in, and one quill named by path or by name',
		async () => {
			const source = await temp.collection();
			const quill = join(source, 'quills', 'showcase', '1.0.0');
			const inside = await run(process.execPath, [BIN, 'check'], { cwd: quill });
			expect(inside.stdout).toContain('pass  showcase@1.0.0 (empty, blank, example)');
			expect(inside.stdout).toContain('1/1 passed');

			const byPath = await run(process.execPath, [BIN, 'check', 'quills/usaf_memo/0.0.0'], {
				cwd: source
			});
			expect(byPath.stdout).toContain('pass  quills/usaf_memo/0.0.0');

			const byName = await run(process.execPath, [BIN, 'check', 'usaf_memo'], { cwd: quill });
			expect(byName.stdout).toContain('pass  usaf_memo@0.0.0 (empty, blank, example)');
		},
		RENDER_MS
	);

	it(
		"holds documents to their quill's schema, each finding its quill by its `$quill:` line",
		async () => {
			const source = await temp.collection();
			await writeFile(join(source, 'good.md'), '~~~\n$quill: usaf_memo\n~~~\n\nBody.\n');
			await writeFile(
				join(source, 'bad.md'),
				'~~~\n$quill: usaf_memo\nnonesuch: 1\n~~~\n\nBody.\n'
			);
			const { stdout } = await run(process.execPath, [BIN, 'check', 'good.md', 'bad.md'], {
				cwd: source
			});
			expect(stdout).toContain('pass  good.md');
			expect(stdout).toMatch(/pass {2}bad\.md\n {2}warning: /);

			const failure = await refused(['check', 'good.md', 'bad.md', '--strict', '--json'], source);
			expect(failure.code).toBe(1);
			const report = JSON.parse(failure.stdout!) as Report;
			expect(report.ok).toBe(false);
			expect(report.checked.map((c) => [c.what, c.ok])).toEqual([
				['good.md', true],
				['bad.md', false]
			]);
			expect(report.diagnostics.map((d) => d.path)).toContain('main.nonesuch');
		},
		RENDER_MS
	);

	it('says a document is missing or a directory by the path it was given', async () => {
		const at = await temp.dir();
		await mkdir(join(at, 'folder.md'));
		const failure = await refused(['check', 'nothing.md', 'folder.md'], at);
		expect(failure.message).toContain('nothing.md does not exist');
		expect(failure.message).toContain('folder.md is a directory');
		expect(failure.code).toBe(1);
	});

	it('refuses a directory in no quill, as an invocation, walking past a quills/ holding none', async () => {
		const at = await temp.dir();
		await mkdir(join(at, 'quills', 'notes'), { recursive: true });
		const failure = await refused(['check'], join(at, 'quills'));
		expect(failure.message).toMatch(/there is no quill here/);
		expect(failure.code).toBe(2);
	});

	it('names where a quill short of its version directory belongs, and the directory holding quills/', async () => {
		const at = await temp.dir();
		const memo = join(at, 'quills', 'memo');
		await mkdir(memo, { recursive: true });
		await writeFile(join(memo, 'Quill.yaml'), 'quill:\n  name: memo\n  version: 0.2.0\n');
		for (const args of [
			['serve'],
			['build', 'memo'],
			['build', './quills'],
			['pack', '.', '-o', 'out']
		])
			expect((await refused(args, at)).message).toMatch(
				/quills\/memo\/Quill\.yaml belongs in quills\/memo\/0\.2\.0\//
			);

		await mkdir(join(memo, '0.2.0'));
		await rename(join(memo, 'Quill.yaml'), join(memo, '0.2.0', 'Quill.yaml'));
		for (const word of ['quills', './quills'])
			expect((await refused(['build', word], at)).message).toMatch(
				/is the quills\/ folder itself: name the directory holding it, `\.`/
			);
		expect((await refused(['build', 'quills/memo'], at)).message).toMatch(
			/name one, as quills\/memo\/0\.2\.0/
		);
	});

	it(
		'warns that a Quiver.yaml left beside quills/ is not read, in check, build and pack',
		async () => {
			const source = await temp.collection();
			await writeFile(join(source, 'Quiver.yaml'), 'name: old\n');
			const { stdout } = await run(process.execPath, [BIN, 'check', '--json'], { cwd: source });
			const report = JSON.parse(stdout) as Report;
			expect(report.ok).toBe(true);
			expect(report.diagnostics).toContainEqual(
				expect.objectContaining({ severity: 'warning', code: 'check::quiver_yaml_unread' })
			);

			const strict = await refused(['check', '--strict', '--json'], source);
			expect(strict.code).toBe(1);
			expect((JSON.parse(strict.stdout!) as Report).ok).toBe(false);

			const built = await run(process.execPath, [BIN, 'build'], { cwd: source });
			expect(built.stderr).toMatch(/warning: Quiver\.yaml is no longer read/);

			const out = join(await temp.dir(), 'packed');
			const packed = await run(process.execPath, [BIN, 'pack', '-o', out, '--json'], {
				cwd: source
			});
			expect((JSON.parse(packed.stdout) as Report).diagnostics).toContainEqual(
				expect.objectContaining({ severity: 'warning', code: 'pack::quiver_yaml_unread' })
			);
		},
		RENDER_MS
	);

	it(
		'holds the app.yaml and app.css in the working directory to what serve refuses',
		async () => {
			const source = await temp.collection();
			await writeFile(join(source, 'app.yaml'), 'name: Forms\nweb: { theme: app.css }\n');
			await writeFile(join(source, 'app.css'), ':root { --qm-accent: teal; }\n');
			await run(process.execPath, [BIN, 'check'], { cwd: source });

			await writeFile(join(source, 'app.css'), 'body { color: red; }\n');
			const theme = await refused(['check', '--json'], source);
			expect(theme.code).toBe(1);
			expect((JSON.parse(theme.stdout!) as Report).diagnostics).toContainEqual(
				expect.objectContaining({
					code: 'check::app_invalid',
					message: expect.stringContaining('app.css:1')
				})
			);

			await writeFile(join(source, 'app.yaml'), 'limits: { wokers: 2 }\n');
			const config = await refused(['check'], source);
			expect(config.message).toMatch(/FAIL {2}app\.yaml\n.*wokers/);
			expect(config.message).not.toContain(source);
			expect(config.message).not.toMatch(/--help/);
		},
		RENDER_MS
	);

	it(
		'finds the quill a document names from the working directory, inside that quill',
		async () => {
			const parent = await temp.dir();
			await run(process.execPath, [BIN, 'init', 'lq'], { cwd: parent });
			await writeFile(join(parent, 'my.md'), '~~~\n$quill: lq\n~~~\n');
			const quill = join(parent, 'lq');
			const checked = await run(process.execPath, [BIN, 'check', '../my.md'], { cwd: quill });
			expect(checked.stdout).toContain('1/1 passed');
			await run(process.execPath, [BIN, 'render', '../my.md', '-o', join(parent, 'my.pdf')], {
				cwd: quill
			});
			expect(existsSync(join(parent, 'my.pdf'))).toBe(true);
		},
		RENDER_MS
	);

	it(
		'warns on a root example.md the quill does not read, and fails on it under --strict',
		async () => {
			const source = await temp.collection();
			await writeFile(
				join(source, 'quills', 'showcase', '1.0.0', 'example.md'),
				'~~~\n$quill: showcase\n~~~\n'
			);

			const { stdout } = await run(process.execPath, [BIN, 'check', 'showcase'], { cwd: source });
			expect(stdout).toMatch(/warning: the root `example\.md` is an ordinary file/);

			const failure = await refused(['check', 'showcase', '--strict'], source);
			expect(failure.message).toContain('FAIL  showcase@1.0.0 — warnings under --strict');
			expect(failure.code).toBe(1);
		},
		RENDER_MS
	);
});

describe('quillmark check, on what a quill says', () => {
	/** A fresh starter quill, with `lines` set into its plate under the helper import, so
	 *  the first of them is `plate.typ:2`. */
	async function starter(lines: string[]): Promise<string> {
		const at = join(await temp.dir(), 'letter');
		await run(process.execPath, [BIN, 'init', at]);
		const plate = join(at, 'plate.typ');
		const [head, ...tail] = (await readFile(plate, 'utf8')).split('\n');
		await writeFile(plate, [head, ...lines, ...tail].join('\n'));
		return at;
	}

	it(
		'prints where a plate fails, beneath the quill it fails',
		async () => {
			const at = await starter(['#upper(datetime.today())']);
			const failure = await refused(['check'], at);
			expect(failure.message).toMatch(
				/FAIL {2}letter@0\.1\.0\n.*the empty, blank and example documents do not render.*\n(?:.*\n)*.*\(typst::\w+\)/
			);
			expect(failure.message.match(/not render/g)).toHaveLength(1);
			expect(failure.message).toMatch(/plate\.typ:2:\d+/);
		},
		RENDER_MS
	);

	it(
		'checks every document named without a quill, one that does not parse included',
		async () => {
			const at = await starter([]);
			await writeFile(join(at, 'bad.md'), '~~~\n$quill: letter\ntitle: [unclosed\n~~~\n');
			await writeFile(join(at, 'good.md'), '~~~\n$quill: letter\n~~~\n\nBody.\n');
			const failure = await refused(['check', 'bad.md', 'good.md', '--json'], at);
			expect(failure.code).toBe(1);
			const report = JSON.parse(failure.stdout!) as Report;
			expect(report.checked.map((c) => [c.what, c.ok])).toEqual([
				['bad.md', false],
				['good.md', true]
			]);
		},
		RENDER_MS
	);

	it(
		'names a quill checked where it stands by its name and version',
		async () => {
			const at = await starter([]);
			const { stdout } = await run(process.execPath, [BIN, 'check'], { cwd: at });
			expect(stdout).toMatch(/pass {2}letter@0\.1\.0 /);
		},
		RENDER_MS
	);

	it(
		'prints the warnings a pass carries, and fails on them under --strict',
		async () => {
			const at = await starter(['#set text(font: "Nonesuch Sans")']);
			const { stdout } = await run(process.execPath, [BIN, 'check'], { cwd: at });
			expect(stdout).toMatch(
				/pass {2}letter@0\.1\.0 \(empty, blank, example\)\n {2}.*nonesuch sans/i
			);
			expect(stdout).toMatch(/plate\.typ:2:\d+/);
			// Every document compiles one plate: its warning prints once.
			expect(stdout.match(/nonesuch sans/gi)).toHaveLength(1);

			const failure = await refused(['check', '--strict'], at);
			expect(failure.message).toContain('FAIL  letter@0.1.0 — warnings under --strict');
		},
		RENDER_MS
	);

	it(
		'prints a warning repeated across the plate once, with its count, and --json each',
		async () => {
			const at = await starter([
				'#text(font: "no-such-family")[a]',
				'#text(font: "no-such-family")[b]',
				'#text(font: "no-such-family")[c]'
			]);
			const report = JSON.parse(
				(await run(process.execPath, [BIN, 'render', '-o', 'x.pdf', '--json'], { cwd: at })).stdout
			) as Report;
			const codes = report.diagnostics.map((d) => d.code);
			const repeated = codes.find((code, i) => codes.indexOf(code) !== i)!;
			const count = codes.filter((code) => code === repeated).length;
			expect(count).toBeGreaterThan(1);
			const { stderr } = await run(process.execPath, [BIN, 'render', '-o', 'x.pdf'], { cwd: at });
			expect(stderr.split(`(${repeated})`)).toHaveLength(2);
			expect(stderr).toContain(`${count} times`);
			const checked = await run(process.execPath, [BIN, 'check'], { cwd: at });
			expect(checked.stdout.split(`(${repeated})`)).toHaveLength(2);
		},
		RENDER_MS
	);

	it(
		"prints an example's diagnostic with its hint",
		async () => {
			const at = await starter([]);
			const yaml = join(at, 'Quill.yaml');
			const declared = await readFile(yaml, 'utf8');
			await writeFile(yaml, declared.replace(/^( +example: )\d{4}-\d{2}-\d{2}$/m, '$1cheers'));

			const failure = await refused(['check'], at);
			expect(failure.message).toMatch(/FAIL {2}letter\n.*error: .* example /);
			expect(failure.message).toMatch(/^ +hint: /m);
		},
		RENDER_MS
	);
});

describe('quillmark init', () => {
	it(
		'lays a lone quill named after its directory, which passes the gate and builds',
		async () => {
			const parent = await temp.dir();
			const { stdout } = await run(process.execPath, [BIN, 'init', 'My Letters', '--json'], {
				cwd: parent
			});
			const at = join(parent, 'My Letters');
			expect((JSON.parse(stdout) as { next: string }).next).toBe(
				'npx quillmark serve "My Letters" --watch --open'
			);
			expect((await readdir(at)).sort()).toEqual(['Quill.yaml', 'plate.typ']);
			expect(await readFile(join(at, 'Quill.yaml'), 'utf8')).toMatch(/^ {2}name: my_letters$/m);

			const checked = await run(process.execPath, [BIN, 'check'], { cwd: at });
			expect(checked.stdout).toContain('pass  my_letters@0.1.0 (empty, blank, example)');

			await run(process.execPath, [BIN, 'build', 'My Letters'], { cwd: parent });
			const { quills } = JSON.parse(
				await readFile(join(parent, 'dist', 'quiver', 'quiver.json'), 'utf8')
			) as { quills: { name: string; version: string }[] };
			expect(quills.map((q) => `${q.name}@${q.version}`)).toEqual(['my_letters@0.1.0']);
		},
		RENDER_MS
	);

	it(
		'lays a quill at quills/<name>/<x.y.z>/ named and versioned after the path, which the folder gates',
		async () => {
			const parent = await temp.dir();
			const { stdout } = await run(process.execPath, [BIN, 'init', 'quills/memo/0.0.1', '--json'], {
				cwd: parent
			});
			expect(JSON.parse(stdout)).toMatchObject({ name: 'memo', version: '0.0.1' });
			const yaml = await readFile(join(parent, 'quills', 'memo', '0.0.1', 'Quill.yaml'), 'utf8');
			expect(yaml).toMatch(/^ {2}name: memo$/m);
			expect(yaml).toMatch(/^ {2}version: 0\.0\.1$/m);

			const checked = await run(process.execPath, [BIN, 'check'], { cwd: parent });
			expect(checked.stdout).toContain('pass  memo@0.0.1');
		},
		RENDER_MS
	);

	it('lays quills/<name> at a version directory, and warns of a quill that lacks one', async () => {
		const parent = await temp.dir();
		await run(process.execPath, [BIN, 'init', 'quills/memo'], { cwd: parent });
		expect(await readdir(join(parent, 'quills', 'memo'))).toHaveLength(1);

		const stray = join(parent, 'quills', 'stray');
		await mkdir(stray);
		await writeFile(join(stray, 'Quill.yaml'), 'quill:\n  name: stray\n  version: 0.2.0\n');
		const built = await run(process.execPath, [BIN, 'build'], { cwd: parent });
		expect(built.stderr).toContain(
			'quills/stray/Quill.yaml is skipped: it belongs in quills/stray/0.2.0/'
		);
	}, 60_000);

	it('refuses a version directory under a name that is not snake_case, before writing anything', async () => {
		const parent = await temp.dir();
		const failure = await refused(['init', 'quills/My Memo/0.0.1'], parent);
		expect(failure.code).toBe(2);
		expect(failure.message).toMatch(
			/"My Memo" is not a quill's name: use snake_case, such as my_memo/
		);
		expect(await readdir(parent)).toEqual([]);
	});

	it('refuses a directory that already holds a quill, before writing anything', async () => {
		const at = await temp.dir();
		await writeFile(join(at, 'Quill.yaml'), 'quill:\n');
		expect((await refused(['init'], at)).message).toMatch(/Quill\.yaml already exists/);
		expect(await readdir(at)).toEqual(['Quill.yaml']);
	});
});

describe('quillmark adopt, named no Typst file', () => {
	it('refuses as an invocation, and writes nothing', async () => {
		const at = await temp.dir();
		await writeFile(join(at, 'notes.md'), 'Plain words.\n');
		for (const [args, said] of [
			[['adopt'], /no Quill\.yaml here or above/],
			[['adopt', 'missing.typ'], /missing\.typ is not a file/],
			[['adopt', 'notes.md'], /notes\.md is not a Typst file/]
		] as const) {
			const failure = await refused([...args], at);
			expect(failure.message, args.join(' ')).toMatch(said);
			expect(failure.code, args.join(' ')).toBe(2);
		}
		expect(existsSync(join(at, 'Quill.yaml'))).toBe(false);
	});
});

describe('quillmark adopt, named nothing in a Typst project', () => {
	it('names the command that adopts it, as an invocation', async () => {
		const at = await temp.dir();
		await writeFile(join(at, 'paper.typ'), 'Words.\n');
		const failure = await refused(['adopt'], at);
		expect(failure.message).toContain('`npx quillmark adopt paper.typ`');
		expect(failure.code).toBe(2);
		expect(existsSync(join(at, 'Quill.yaml'))).toBe(false);
	});
});

describe('quillmark render', () => {
	const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

	/** The paths a render printed, one per line. */
	const written = (stdout: string): string[] => stdout.split('\n').filter((line) => line !== '');

	it(
		"writes the quill's example to the file -o names, its extension picking the format",
		async () => {
			const source = await temp.collection();
			const { stdout } = await run(
				process.execPath,
				[BIN, 'render', 'showcase', '-o', 'pages/out.png'],
				{ cwd: source }
			);
			const files = written(stdout);
			expect(files.length).toBeGreaterThan(1);
			expect(files.map((f) => f.replace(/-\d+\.png$/, ''))).toEqual(
				files.map(() => join('pages', 'out'))
			);
			for (const file of files)
				expect((await readFile(join(source, file))).subarray(0, 4)).toEqual(PNG);
		},
		RENDER_MS
	);

	it(
		'deletes no file, naming the ones beside its pages it did not write',
		async () => {
			const source = await temp.collection();
			const pages = join(source, 'pages');
			const to = (...args: string[]) =>
				run(process.execPath, [BIN, 'render', ...args, '-o', 'pages/out.png'], { cwd: source });
			await mkdir(pages);

			const several = written((await to('showcase')).stdout);
			expect(several.length).toBeGreaterThan(1);
			const one = await to('usaf_memo', '--blank');
			expect(written(one.stdout)).toEqual([join('pages', 'out.png')]);
			expect((await readdir(pages)).sort()).toEqual(
				['out.png', ...several.map((f) => basename(f))].sort()
			);
			expect(one.stderr).toContain(`${several[0]} to ${several.at(-1)}`);
		},
		2 * RENDER_MS
	);

	it(
		'refuses an output that is a file it reads',
		async () => {
			const source = await temp.collection();
			const at = join(source, 'memo.md');
			await writeFile(at, '~~~\n$quill: usaf_memo\n~~~\n\n![A chart](chart.png)\n');
			await writeFile(join(source, 'chart.png'), 'mine');
			for (const out of ['memo.md', 'chart.png'])
				await expect(
					run(
						process.execPath,
						[BIN, 'render', 'memo.md', '-f', out === 'memo.md' ? 'pdf' : 'png', '-o', out],
						{ cwd: source }
					)
				).rejects.toMatchObject({ code: 2, stderr: expect.stringContaining(out) });
			expect(await readFile(join(source, 'chart.png'), 'utf8')).toBe('mine');
			expect(await readFile(at, 'utf8')).toContain('$quill');
		},
		2 * RENDER_MS
	);

	it(
		'leaves numbered files beside a format that writes one file',
		async () => {
			const source = await temp.collection();
			const pages = join(source, 'pages');
			await mkdir(pages);
			await writeFile(join(pages, 'out-1.pdf'), '');
			await run(process.execPath, [BIN, 'render', 'usaf_memo', '--blank', '-o', 'pages/out.pdf'], {
				cwd: source
			});
			expect((await readdir(pages)).sort()).toEqual(['out-1.pdf', 'out.pdf']);
		},
		RENDER_MS
	);

	it(
		'names the file after the quill, or beside the document, without -o',
		async () => {
			const source = await temp.collection();
			const blank = await run(process.execPath, [BIN, 'render', 'usaf_memo', '--blank'], {
				cwd: source
			});
			expect(written(blank.stdout)).toEqual(['usaf_memo.pdf']);

			await mkdir(join(source, 'drafts'));
			await writeFile(
				join(source, 'drafts', 'memo.md'),
				'~~~\n$quill: usaf_memo\n~~~\n\nBody text.\n'
			);
			const doc = await run(process.execPath, [BIN, 'render', 'drafts/memo.md', '-f', 'docx'], {
				cwd: source
			});
			expect(written(doc.stdout)).toEqual([join('drafts', 'memo.docx')]);
			expect(
				(await readFile(join(source, 'drafts', 'memo.docx'))).subarray(0, 2).toString('latin1')
			).toBe('PK');
			expect((await readFile(join(source, 'usaf_memo.pdf'), 'latin1')).startsWith('%PDF')).toBe(
				true
			);
		},
		RENDER_MS
	);

	it(
		'renders a quill that stands alone, where it stands, and reports as JSON',
		async () => {
			const source = await temp.collection();
			const quill = join(source, 'quills', 'usaf_memo', '0.0.0');
			const out = join(await temp.dir(), 'memo.docx');
			const { stdout } = await run(process.execPath, [BIN, 'render', '-o', out, '--json'], {
				cwd: quill
			});
			const report = JSON.parse(stdout) as Report;
			expect(report.ok).toBe(true);
			expect(report.files).toHaveLength(1);
			expect(existsSync(out)).toBe(true);
		},
		RENDER_MS
	);

	it(
		'writes a render with no -o into the out/ of the quill it runs inside, and an explicit -o where it names',
		async () => {
			const source = await temp.collection();
			const memo = join(source, 'quills', 'usaf_memo', '0.0.0');
			const quill = join(await temp.dir(), 'memo');
			await cp(memo, quill, { recursive: true });
			const before = await readdir(quill);

			const { stdout } = await run(process.execPath, [BIN, 'render', '--blank', '--json'], {
				cwd: quill
			});
			const report = JSON.parse(stdout) as Report;
			expect(report.files).toEqual([join('out', basename(report.files[0]!))]);
			expect(existsSync(join(quill, report.files[0]!))).toBe(true);
			expect((await readdir(quill)).filter((entry) => entry !== 'out')).toEqual(before);

			await run(process.execPath, [BIN, 'render', '--blank', '-o', 'kept.pdf'], { cwd: quill });
			expect(existsSync(join(quill, 'kept.pdf'))).toBe(true);
		},
		RENDER_MS
	);

	it(
		'reads a bare word naming a directory where it runs as that path, as the native CLI does',
		async () => {
			const source = await temp.collection();
			const memo = join(source, 'quills', 'usaf_memo', '0.0.0');
			const beside = await temp.dir();
			await cp(memo, join(beside, 'memo'), { recursive: true });
			const { stdout } = await run(
				process.execPath,
				[BIN, 'render', 'memo', '--blank', '-f', 'svg', '-o', 'memo.svg', '--json'],
				{ cwd: beside }
			);
			expect((JSON.parse(stdout) as Report).ok).toBe(true);
		},
		RENDER_MS
	);

	it(
		'writes one artifact to stdout under -o -',
		async () => {
			const source = await temp.collection();
			const { stdout } = await run(
				process.execPath,
				[BIN, 'render', 'usaf_memo', '--blank', '-o', '-'],
				{ cwd: source, encoding: 'latin1', maxBuffer: 1 << 26 }
			);
			expect(stdout.startsWith('%PDF')).toBe(true);
		},
		RENDER_MS
	);

	it('refuses a wrong invocation with exit 2, before writing anything', async () => {
		const source = await temp.collection();
		const before = await readdir(source);
		for (const [args, said] of [
			[['render', 'showcase', '--seed'], /--blank/],
			[['render', 'showcase', '--example'], /default/],
			[['render', 'showcase', '--png'], /-f png/],
			[['render', 'showcase', '--docx'], /-f docx/],
			[['render', 'showcase', '-f', 'docx', '-o', 'x.pdf'], /disagrees/],
			[['render', 'showcase', '-f', 'tiff'], /-f takes one of/],
			[['render', 'showcase', '-f', 'pdf', '-o', 'quills'], /is a directory/],
			[['render', 'showcase', '-o', 'quills'], /is a directory/],
			[['render', 'showcase', '-o', 'x.odt'], /names no format/],
			[['render', 'showcase', '-o', 'x'], /names no format/],
			[['render', 'quills/showcase/1.0.0/plate.typ', '-o', 'x.docx'], /quillmark adopt/],
			[['render', 'quills/showcase/1.0.0/Quill.yaml'], /-o names the file/],
			[['render', 'a.md', 'b.md'], /one document/],
			[['render'], /render takes one quill/]
		] as const) {
			const failure = await refused([...args], source);
			expect(failure.message, args.join(' ')).toMatch(said);
			expect(failure.code, args.join(' ')).toBe(2);
		}
		expect(await readdir(source)).toEqual(before);
	}, 60_000);
});

describe('the Typst hook', () => {
	const ZIP = Buffer.from('PK');

	it(
		'adopts a project where it stands, and the render it prints next writes the Word file',
		async () => {
			const project = join(await temp.dir(), 'paper');
			await mkdir(project);
			await writeFile(join(project, 'main.typ'), '= A Paper\n\nThe sum $a^2 + b^2 = c^2$.\n');

			const adopted = await run(process.execPath, [BIN, 'adopt', 'main.typ', '--json'], {
				cwd: project
			});
			const { next } = JSON.parse(adopted.stdout) as { next: string };
			expect(next).toBe('npx quillmark render -f docx');

			const [npx, bin, ...args] = next.split(' ');
			expect([npx, bin]).toEqual(['npx', 'quillmark']);
			await run(process.execPath, [BIN, ...args], { cwd: project });
			expect((await readFile(join(project, 'out', 'paper.docx'))).subarray(0, 2)).toEqual(ZIP);

			const again = await run(process.execPath, [BIN, 'adopt'], { cwd: project });
			expect(again.stdout).toContain('wrote nothing');
		},
		RENDER_MS
	);

	it('names adopt where the render comes before it', async () => {
		const project = await temp.dir();
		await writeFile(join(project, 'main.typ'), '= A Paper\n');
		for (const args of [
			['render', '-o', 'paper.docx'],
			['render', 'main.typ']
		]) {
			const failure = await refused(args, project);
			expect(failure.message, args.join(' ')).toContain('`npx quillmark adopt main.typ`');
			expect(failure.code, args.join(' ')).toBe(2);
		}
	});

	it(
		'names the broken plate from where the author stands, once',
		async () => {
			const at = await temp.dir();
			await mkdir(join(at, 'src'));
			await writeFile(join(at, 'src', 'main.typ'), '= A Paper\n');
			await run(process.execPath, [BIN, 'adopt', 'src/main.typ'], { cwd: at });
			await writeFile(join(at, 'src', 'main.typ'), '= A Paper\n#let x = (\n');

			const rendered = await refused(['render', 'src', '-o', 'paper.pdf'], at);
			expect(rendered.code).toBe(1);
			expect(rendered.message).toMatch(/^error: src\/main\.typ does not compile$/m);
			expect(rendered.message).toMatch(/--> src\/main\.typ:2:\d+/);

			const checked = await refused(['check', 'src'], at);
			expect(checked.message.match(/does not compile/g)).toHaveLength(1);
			expect(checked.message).toMatch(/--> src\/main\.typ:2:\d+/);

			const json = await refused(['render', 'src', '--json'], at);
			const [first] = (JSON.parse(json.stdout!) as Report).diagnostics;
			expect(first!.file).toBe('main.typ');
		},
		RENDER_MS
	);
});

describe('a mistyped command', () => {
	it('says what is wrong and where the options are, without the help', async () => {
		const failure = await refused(['render', '-x'], await temp.dir());
		const lines = failure.message.trim().split('\n').slice(1);
		expect(lines).toEqual([
			'error: quillmark render takes no -x',
			'Run `npx quillmark render --help` for its options.'
		]);
	});

	it('suggests the verb a slip was likely of', async () => {
		const failure = await refused(['rendr'], await temp.dir());
		expect(failure.message).toContain('did you mean render?');
		expect(failure.code).toBe(2);
	});
});

describe('quillmark build', () => {
	it('lays the app into dist/ at a quills/ folder, and where -o points', async () => {
		const source = await temp.collection();
		const { stdout } = await run(process.execPath, [BIN, 'build'], { cwd: source });
		expect(stdout.trim()).toBe('wrote dist');
		const html = await readFile(join(source, 'dist', 'index.html'), 'utf8');
		// No `app.yaml` name: the directory's is the tab's title, and the head shows none.
		expect(html).toContain(`<title>${basename(source)}</title>`);
		expect(html).not.toContain('data-qm-name=');
		expect(html).toContain('data-qm-author="off"');
		expect(existsSync(join(source, 'dist', 'app.css'))).toBe(true);

		const out = join(await temp.dir(), 'site');
		await run(process.execPath, [BIN, 'build', 'showcase', '-o', out], { cwd: source });
		const { quills } = JSON.parse(await readFile(join(out, 'quiver', 'quiver.json'), 'utf8')) as {
			quills: { name: string }[];
		};
		expect(quills.map((q) => q.name)).toEqual(['showcase']);
	}, 60_000);

	it("lays dist/ in a lone quill's out/, which the quill never carries", async () => {
		const source = await temp.collection();
		const quill = join(source, 'quills', 'showcase', '1.0.0');
		await run(process.execPath, [BIN, 'build'], { cwd: quill });
		expect(existsSync(join(quill, 'out', 'dist', 'index.html'))).toBe(true);
		expect(existsSync(join(quill, 'dist'))).toBe(false);

		const again = await run(process.execPath, [BIN, 'pack', '--json'], { cwd: quill });
		const [file] = (JSON.parse(again.stdout) as Report).files;
		const { Quill } = await init();
		const packed = Quill.fromBundle(new Uint8Array(await readFile(file!)));
		expect([...packed.toTree().keys()].some((name) => name.startsWith('out/'))).toBe(false);
		packed.free();
	}, 60_000);

	it('names the drafts it leaves out, and refuses a folder of drafts alone without clearing the last deploy', async () => {
		const source = await temp.collection();
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor, and `showcase` is not.
		const mixed = await run(process.execPath, [BIN, 'build'], { cwd: source });
		expect(mixed.stderr).toMatch(/left out a draft, below 0\.1\.0: usaf_memo@0\.0\.0/);
		expect(mixed.stderr).toMatch(/--drafts/);
		const all = await run(process.execPath, [BIN, 'build', '--drafts'], { cwd: source });
		expect(all.stderr).not.toMatch(/left out/);

		await rm(join(source, 'quills', 'showcase'), { recursive: true });
		const empty = await refused(['build'], source);
		expect(empty.message).toMatch(/no quills to build/);
		expect(empty.message).toMatch(/draft/);
		expect(empty.message).toMatch(/--drafts/);
		expect(empty.code).toBe(1);
		expect(existsSync(join(source, 'dist', 'quiver', 'quiver.json'))).toBe(true);
	}, 60_000);

	it('rebuilds over what it wrote, and refuses a directory it did not unless given --empty-out-dir', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'site');
		await mkdir(out);
		await writeFile(join(out, 'notes.txt'), 'keep me');
		for (const args of [
			['build', '-o', out],
			['build', '--single-file', '-o', out]
		]) {
			const failure = await refused(args, source);
			expect(failure.message, args.join(' ')).toMatch(/did not write \(notes\.txt\)/);
			expect(failure.message, args.join(' ')).toMatch(/--empty-out-dir/);
			expect(failure.code, args.join(' ')).toBe(2);
			expect(await readFile(join(out, 'notes.txt'), 'utf8')).toBe('keep me');
		}

		await run(process.execPath, [BIN, 'build', '-o', out, '--empty-out-dir'], { cwd: source });
		expect(existsSync(join(out, 'notes.txt'))).toBe(false);
		await run(process.execPath, [BIN, 'build', '--single-file', '-o', out], { cwd: source });
		expect((await readdir(out)).sort()).toEqual([MARK, 'index.html'].sort());
		await run(process.execPath, [BIN, 'build', '-o', out], { cwd: source });
		expect(existsSync(join(out, 'quiver', 'quiver.json'))).toBe(true);
	}, 60_000);

	it('refuses the target words build once took', async () => {
		const source = await temp.collection();
		for (const [args, said] of [
			[['build', 'quiver'], /quillmark pack -o/],
			[['build', 'studio'], /drop the word/]
		] as const) {
			const failure = await refused([...args], source);
			expect(failure.message, args.join(' ')).toMatch(said);
			expect(failure.code, args.join(' ')).toBe(2);
		}
		expect(existsSync(join(source, 'dist'))).toBe(false);
	});
});

describe('quillmark pack', () => {
	it('packs one quill into a .quill in its out/ or where -o names, and a quills/ folder into the directory -o names, saying what each holds', async () => {
		const source = await temp.collection();
		const quill = join(source, 'quills', 'showcase', '1.0.0');
		const shown = await run(process.execPath, [BIN, 'pack'], { cwd: quill });
		expect(shown.stdout).toMatch(
			/^wrote out\/showcase-1\.0\.0\.quill \(\d+ files?, [\d.]+ (B|kB|MB)\)$/m
		);
		const one = await run(process.execPath, [BIN, 'pack', '--json'], { cwd: quill });
		const report = JSON.parse(one.stdout) as Report;
		const file = join(quill, 'out', 'showcase-1.0.0.quill');
		expect(report.files).toEqual([file]);
		expect((await readFile(file)).subarray(0, 2).toString('latin1')).toBe('PK');

		const named = await run(
			process.execPath,
			[BIN, 'pack', 'usaf_memo', '-o', join('unmade', 'memo.quill')],
			{ cwd: source }
		);
		expect(existsSync(join(source, 'unmade', 'memo.quill'))).toBe(true);

		const out = join(await temp.dir(), 'packed');
		const all = await run(process.execPath, [BIN, 'pack', '-o', out, '-D'], { cwd: source });
		expect(all.stdout).toMatch(/\(2 quills, \d+ files, /);
		const { quills } = JSON.parse(await readFile(join(out, 'quiver.json'), 'utf8')) as {
			quills: { name: string; version: string; bundle: string }[];
		};
		expect(quills.map((q) => `${q.name}@${q.version}`).sort()).toEqual([
			'showcase@1.0.0',
			'usaf_memo@0.0.0'
		]);
		for (const { bundle } of quills) expect(existsSync(join(out, bundle))).toBe(true);
	}, 60_000);

	it('names the drafts it leaves out, under --json too, and refuses a folder of drafts alone', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'packed');
		const { stdout } = await run(process.execPath, [BIN, 'pack', '-o', out, '--json'], {
			cwd: source
		});
		expect((JSON.parse(stdout) as Report).diagnostics).toEqual([
			expect.objectContaining({
				severity: 'warning',
				code: 'pack::drafts_left_out',
				message: expect.stringContaining('usaf_memo@0.0.0')
			})
		]);

		await rm(join(source, 'quills', 'showcase'), { recursive: true });
		const fresh = join(await temp.dir(), 'packed');
		const empty = await refused(['pack', '-o', fresh], source);
		expect(empty.message).toMatch(/no quills to pack/);
		expect(empty.message).toMatch(/--drafts/);
		expect(empty.code).toBe(1);
		expect(existsSync(fresh)).toBe(false);
	}, 60_000);

	it('repacks over what it wrote, and refuses a directory it did not unless given --empty-out-dir', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'packed');
		await mkdir(out);
		await writeFile(join(out, 'notes.txt'), 'keep me');
		const failure = await refused(['pack', '-o', out], source);
		expect(failure.message).toMatch(/did not write \(notes\.txt\)/);
		expect(failure.message).toMatch(/--empty-out-dir/);
		expect(failure.code).toBe(2);
		expect(await readFile(join(out, 'notes.txt'), 'utf8')).toBe('keep me');

		await run(process.execPath, [BIN, 'pack', '-o', out, '--empty-out-dir'], { cwd: source });
		expect(existsSync(join(out, 'notes.txt'))).toBe(false);
		expect(existsSync(join(out, MARK))).toBe(true);
		await run(process.execPath, [BIN, 'pack', '-o', out], { cwd: source });
		expect(existsSync(join(out, MARK))).toBe(true);
		expect(existsSync(join(out, 'quiver.json'))).toBe(true);
	}, 60_000);

	it('needs -o for a quills/ folder, and -o naming a .quill for one quill', async () => {
		const source = await temp.collection();
		for (const [args, said] of [
			[['pack'], /name it with -o/],
			[['pack', 'showcase', '-o', 'x.zip'], /\.quill file/]
		] as const) {
			const failure = await refused([...args], source);
			expect(failure.message, args.join(' ')).toMatch(said);
			expect(failure.code, args.join(' ')).toBe(2);
		}
	});
});

describe('quillmark serve --watch', () => {
	it('serves the client at the root and every quill packed beneath it, drafts included', async () => {
		const source = await temp.collection();
		const url = await serving(['serve', '--watch'], source);

		const index = await fetch(url);
		expect(index.status).toBe(200);
		expect(index.headers.get('content-type')).toContain('text/html');
		const html = await index.text();
		expect(html).toContain(`<title>${basename(source)}</title>`);
		expect(html).toContain('data-qm-author="on"');

		const catalog = await fetch(new URL('quiver/quiver.json', url));
		expect(catalog.status).toBe(200);
		const { quills } = (await catalog.json()) as { quills: { version: string }[] };
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor.
		expect(quills.map((q) => q.version)).toContain('0.0.0');
	}, 60_000);

	it('serves one quill alone, and a .quill as it is', async () => {
		const source = await temp.collection();
		const refs = async (url: URL): Promise<string[]> => {
			const { quills } = (await (await fetch(new URL('quiver/quiver.json', url))).json()) as {
				quills: { name: string; version: string }[];
			};
			return quills.map((q) => `${q.name}@${q.version}`);
		};
		expect(await refs(await serving(['serve', '-w', 'usaf_memo'], source))).toEqual([
			'usaf_memo@0.0.0'
		]);

		await run(process.execPath, [BIN, 'pack', 'showcase', '-o', 'showcase.quill'], { cwd: source });
		expect(await refs(await serving(['serve', '--watch', 'showcase.quill'], source))).toEqual([
			'showcase@1.0.0'
		]);
	}, 60_000);

	it('serves on where --open finds no browser to open', async () => {
		// An empty PATH is a machine with no opener, which is a CI runner's case.
		const url = await serving(['serve', '--watch', '--open'], await temp.collection(), {
			PATH: ''
		});
		expect((await fetch(url)).status).toBe(200);
	}, 60_000);

	it('reads the name and the theme from app.yaml, and shows the author controls whatever it says', async () => {
		const source = await temp.collection();
		await writeFile(
			join(source, 'app.yaml'),
			'name: Office forms\nweb: { author_controls: false }\n'
		);
		await writeFile(join(source, 'app.css'), ':root { --qm-accent: teal; }\n');
		const url = await serving(['serve', '--watch'], source);
		const html = await (await fetch(url)).text();
		expect(html).toContain('<title>Office forms</title>');
		expect(html).toContain('data-qm-author="on"');
		expect(await (await fetch(new URL('app.css', url))).text()).toContain('teal');
	}, 60_000);
});

describe('quillmark serve --watch over a running render worker', () => {
	const render = (url: URL, quill: string): Promise<Response> =>
		fetch(new URL('api/render', url), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ quill }),
			signal: AbortSignal.timeout(30_000)
		});
	const repacks = (said: string): number => said.split('\n').filter((l) => l === 'repacked').length;
	async function until(test: () => boolean): Promise<void> {
		for (let i = 0; i < 200 && !test(); i++) await new Promise((ok) => setTimeout(ok, 50));
		expect(test()).toBe(true);
	}

	it(
		'answers on through a save, a quill that breaks and its fix, and stops on SIGTERM',
		async () => {
			const source = await temp.collection();
			const { url, child, said } = await started(['serve', '--watch'], source);
			expect((await render(url, 'showcase')).status).toBe(200);

			// `showcase` sorts first, the quill a render worker loads as it starts.
			const yaml = join(source, 'quills', 'showcase', '1.0.0', 'Quill.yaml');
			const good = await readFile(yaml, 'utf8');
			await writeFile(yaml, `${good}broken: [\n`);
			await until(() => repacks(said()) === 1);
			expect((await render(url, 'usaf_memo')).status).toBe(200);

			await writeFile(yaml, good);
			await until(() => repacks(said()) === 2);
			expect((await render(url, 'showcase')).status).toBe(200);
			const health = await fetch(new URL('healthz', url), { signal: AbortSignal.timeout(5_000) });
			expect(await health.json()).toMatchObject({ ok: true });

			const exited = new Promise<number | null>((ok) => child.once('exit', ok));
			child.kill('SIGTERM');
			expect(await exited).toBe(0);
		},
		RENDER_MS
	);

	it(
		"repacks on nothing written beside quills/ or into a quill's out/",
		async () => {
			const source = await temp.collection();
			const { url, said } = await started(['serve', '--watch'], source);
			expect((await render(url, 'showcase')).status).toBe(200);
			const quill = join(source, 'quills', 'showcase', '1.0.0');
			await mkdir(join(quill, 'out'), { recursive: true });
			for (let i = 0; i < 5; i++) {
				await writeFile(join(source, 'serve.log'), said());
				await writeFile(join(quill, 'out', 'showcase.pdf'), String(i));
				await new Promise((ok) => setTimeout(ok, 100));
			}
			await new Promise((ok) => setTimeout(ok, 500));
			expect(repacks(said())).toBe(0);
			await writeFile(join(quill, 'plate.typ'), await readFile(join(quill, 'plate.typ')));
			await until(() => repacks(said()) === 1);
		},
		RENDER_MS
	);
});

describe('quillmark serve', () => {
	it('serves the app as a static host does, with no drafts and no author controls', async () => {
		const source = await temp.collection();
		const url = await serving(['serve'], source);

		const index = await fetch(url);
		expect(index.status).toBe(200);
		const html = await index.text();
		expect(html).toContain('data-qm-author="off"');
		const asset = /assets\/[^"]+\.js/.exec(html)?.[0];
		expect(asset).toBeDefined();

		const hashed = await fetch(new URL(asset!, url));
		expect(hashed.headers.get('cache-control')).toMatch(/immutable/);
		const catalog = await fetch(new URL('quiver/quiver.json', url));
		expect(catalog.headers.get('cache-control')).not.toMatch(/immutable|max-age=[1-9]/);
		const { quills } = (await catalog.json()) as { quills: { version: string }[] };
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor.
		expect(quills.map((q) => q.version)).not.toContain('0.0.0');
		expect((await fetch(new URL('nope.html', url))).status).toBe(404);
	}, 60_000);

	it('reads app.yaml: the name, the drafts, the theme and the author switch', async () => {
		const source = await temp.collection();
		await writeFile(
			join(source, 'app.yaml'),
			'name: Office forms\ndrafts: true\nweb: { author_controls: true }\n'
		);
		await writeFile(join(source, 'app.css'), ':root { --qm-accent: teal; }\n');
		const url = await serving(['serve'], source);
		const html = await (await fetch(url)).text();
		expect(html).toContain('<title>Office forms</title>');
		expect(html).toContain('data-qm-author="on"');
		expect(await (await fetch(new URL('app.css', url))).text()).toContain('teal');
		const { quills } = (await (await fetch(new URL('quiver/quiver.json', url))).json()) as {
			quills: { version: string }[];
		};
		expect(quills.map((q) => q.version)).toContain('0.0.0');
	}, 60_000);

	it('serves a directory pack wrote, as it is', async () => {
		const source = await temp.collection();
		const packed = join(await temp.dir(), 'packed');
		await run(process.execPath, [BIN, 'pack', '-o', packed], { cwd: source });
		const url = await serving(['serve', packed], source);
		expect((await fetch(new URL('quiver/quiver.json', url))).status).toBe(200);
	}, 60_000);

	it('refuses to start when a quill does not load, a theme it does not take, and a public address it was given no name for', async () => {
		const source = await temp.collection();
		const packed = join(await temp.dir(), 'packed');
		await run(process.execPath, [BIN, 'pack', '-o', packed], { cwd: source });
		const [bundle] = (await readdir(packed)).filter((f) => f.endsWith('.quill'));
		await writeFile(join(packed, bundle!), 'not a quill');
		const broken = await refused(['serve', packed, '-p', '0'], source);
		expect(broken.message).toMatch(/does not load, so nothing is served/);
		expect(broken.code).toBe(1);

		await writeFile(join(source, 'app.css'), 'body { color: red; }\n');
		expect((await refused(['serve', '-p', '0'], source)).message).toMatch(
			/app.css:1: a theme holds :root rules/
		);

		const lone = await temp.collection();
		expect((await refused(['serve', '--host', '0.0.0.0', '-p', '0'], lone)).message).toMatch(
			/answers only the names it is told/
		);
	}, 60_000);

	it('names the drafts it left out, and the flags that serve them, when nothing else is left', async () => {
		const source = await temp.collection();
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor, and `showcase` is not.
		await rm(join(source, 'quills', 'showcase'), { recursive: true });
		const empty = await refused(['serve', '-p', '0'], source);
		expect(empty.message).toMatch(/no quills to serve/);
		expect(empty.message).toMatch(/draft/);
		expect(empty.message).toMatch(/--drafts/);
		expect(empty.message).toMatch(/--watch/);
		expect(empty.code).toBe(1);
	}, 60_000);

	it('names --port when its port is taken', async () => {
		const source = await temp.collection();
		const { port } = await serving(['serve'], source);
		const failure = await refused(['serve', '-p', port], source);
		expect(failure.message).toContain(`port ${port} is in use: pass --port <n>`);
		expect(failure.code).toBe(1);
	}, 60_000);

	it('warns that it has no authentication on a public address', async () => {
		const source = await temp.collection();
		const child = spawn(
			process.execPath,
			[BIN, 'serve', '--host', '0.0.0.0', '--allow-host', 'forms.test', '-p', '0'],
			{ cwd: source, stdio: ['ignore', 'pipe', 'pipe'] }
		);
		children.push(child);
		const said = await new Promise<string>((ok) => {
			let err = '';
			child.stderr.on('data', (chunk: Buffer) => {
				err += chunk.toString();
				if (err.includes('authentication')) ok(err);
			});
		});
		expect(said).toMatch(/no authentication/);
	}, 60_000);

	it('names serve when called preview, and serve --watch when called studio', async () => {
		for (const [verb, said] of [
			['preview', /npx quillmark serve`/],
			['studio', /npx quillmark serve --watch/]
		] as const) {
			const failure = await refused([verb], await temp.collection());
			expect(failure.message, verb).toMatch(said);
			expect(failure.code, verb).toBe(2);
		}
	});
});

describe('quillmark schema', () => {
	it("prints the quill's schema and nothing else, for a quill or a document of one", async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'memo.md'), '~~~\n$quill: usaf_memo\n~~~\n');
		const [named, document] = await Promise.all(
			['usaf_memo', 'memo.md'].map((word) =>
				run(process.execPath, [BIN, 'schema', word], { cwd: source })
			)
		);
		const schema = JSON.parse(named!.stdout) as { properties: Record<string, unknown> };
		expect(Object.keys(schema.properties)).toContain('fields');
		expect(document!.stdout).toBe(named!.stdout);
	});

	it('refuses a folder of quills, naming them', async () => {
		const err = await refused(['schema'], await temp.collection());
		expect(err.code).toBe(2);
		expect(err.message).toContain('showcase, usaf_memo');
	});
});

describe('quillmark docs', () => {
	it('lists the guide and the site pages, and prints one whole', async () => {
		const at = await temp.dir();
		const { stdout } = await run(process.execPath, [BIN, 'docs'], { cwd: at });
		const listed = [...stdout.matchAll(/^ {2}(\S+) /gm)].map((m) => m[1]);
		expect(listed).toContain('README');

		for (const [name, path] of [
			['make-quill', '../skill/make-quill.md'],
			['app-config', '../skill/reference/app-config.md']
		] as const) {
			expect(listed, name).toContain(name);
			const page = await run(process.execPath, [BIN, 'docs', name], { cwd: at });
			const file = fileURLToPath(new URL(path, import.meta.url));
			expect(page.stdout, name).not.toContain('<!-- birdorbs');
			const text = await readFile(file, 'utf8');
			const [title] = text.split('\n');
			expect(page.stdout.split('\n')[0], name).toBe(title);
			expect(text.endsWith(page.stdout.slice(title!.length).trimStart()), name).toBe(true);
		}

		const failure = await refused(['docs', 'nonesuch'], at);
		expect(failure.code).toBe(2);
	});

	it('refuses a renamed page with the name it has now', async () => {
		const failure = await refused(['docs', 'from-typst'], await temp.dir());
		expect(failure.code).toBe(2);
		expect(failure.message).toMatch(/quillmark docs wrapping-typst-templates/);
	});
});

describe('how a flag is spelled', () => {
	it('reads a value joined by an equals sign', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'joined');
		await run(process.execPath, [BIN, 'pack', `--out=${out}`], { cwd: source });
		expect(existsSync(join(out, 'quiver.json'))).toBe(true);
	}, 60_000);

	it('refuses a flag given no value, and one the verb does not take', async () => {
		const source = await temp.collection();
		for (const flag of ['--out', '-o'])
			expect((await refused(['build', flag], source)).message).toContain(`${flag} takes a value`);
		// A flag read as absent would run the verb without what was asked.
		for (const args of [
			['check', '--quiver', '.'],
			['check', '--drafts'],
			['build', '--port', '1'],
			['serve', '--watch', '-o', 'dist'],
			['serve', '-o', 'dist']
		])
			expect((await refused(args, source)).message, args.join(' ')).toMatch(/takes no -/);
	});
});

describe('the bin asked for its version', () => {
	it("prints the package's version and succeeds", async () => {
		const own = JSON.parse(await readFile(MANIFEST, 'utf8')) as { version: string };
		const { stdout } = await run(process.execPath, [BIN, '--version'], { cwd: await temp.dir() });
		expect(stdout.trim()).toBe(`quillmark ${own.version}`);
	});
});

describe('the bin asked for help', () => {
	it('prints usage and succeeds, with or without a verb', async () => {
		const at = await temp.dir();
		for (const args of [['--help'], ['help'], ['check', '--help'], ['serve', 'letter', '-h']]) {
			const { stdout } = await run(process.execPath, [BIN, ...args], { cwd: at });
			expect(stdout, args.join(' ')).toMatch(/Usage:/);
		}
	});

	it('refuses help for a verb it does not have, as an invocation', async () => {
		for (const args of [
			['help', 'frob'],
			['frob', '--help'],
			['frob', '-h']
		]) {
			const failure = await refused(args, await temp.dir());
			expect(failure.message, args.join(' ')).toMatch(/no verb "?frob/);
			expect(failure.code, args.join(' ')).toBe(2);
		}
	});

	it('prints one verb alone when a verb is named', async () => {
		const at = await temp.dir();
		for (const args of [
			['render', '--help'],
			['help', 'render']
		]) {
			const { stdout } = await run(process.execPath, [BIN, ...args], { cwd: at });
			expect(stdout, args.join(' ')).toContain('quillmark render');
			expect(stdout, args.join(' ')).not.toContain('quillmark build');
		}
	});
});

describe('the bin without a verb', () => {
	it('prints usage and fails as an invocation', async () => {
		const failure = await refused([], await temp.dir());
		expect(failure.message).toMatch(/Usage:/);
		expect(failure.code).toBe(2);
	});

	it('reports a verb it does not have as JSON under --json, as an invocation', async () => {
		const failure = await refused(['validate', 'letter', '--json'], await temp.dir());
		expect(failure.code).toBe(2);
		expect((JSON.parse(failure.stdout!) as Report).ok).toBe(false);
	});

	it('refuses a name the verb table inherits as a verb it does not have', async () => {
		// `toString` is on every object, so a dispatch reading the prototype chain calls it
		// and dies of a TypeError where an author is owed the refusal.
		expect((await refused(['toString'], await temp.dir())).message).toMatch(/no verb "toString"/);
	});
});
