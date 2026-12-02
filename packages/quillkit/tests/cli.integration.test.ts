/**
 * The bin, as an author reaches it: `dist/bin/quillkit.js` spawned in a quiver.
 *
 * Every other test in this package imports `src/`, which is what makes this one worth
 * its seconds: what an author reaches is a linked bin, and nothing that imports a module
 * proves one works. It pins what the tool carries (the packer, the engine and the client,
 * resolved out of its own dependencies and nothing beside the quiver) and a real render of
 * every quill's seed and example, that last being what a gate for quills is.
 *
 * It runs against `dist/`, so it needs the package built: both halves, since the verbs that
 * serve reach for the client. The root `npm run build` does that in an order `tsc` here
 * depends on, which is what CI runs before it tests.
 */

import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { DEFAULT_TARGET, TARGETS } from '../src/deploy.js';
import { scratch } from './helpers/collection.js';

const run = promisify(execFile);

/** The bin as npm links it, not the TypeScript behind it. */
const BIN = fileURLToPath(new URL('../dist/bin/quillkit.js', import.meta.url));
const MANIFEST = fileURLToPath(new URL('../package.json', import.meta.url));

/** A real Typst backend load and one page compiled. */
const RENDER_MS = 120_000;

const temp = scratch('quillkit-cli-');
const children: ChildProcess[] = [];
afterEach(async () => {
	for (const child of children.splice(0)) child.kill('SIGTERM');
	await temp.cleanup();
});

beforeAll(() => {
	expect(
		existsSync(BIN),
		`${BIN} is missing: run \`npm run build -w packages/quillkit\` first`
	).toBe(true);
});

/** The report a verb prints under `--json`. */
interface Report {
	ok: boolean;
	files: string[];
	diagnostics: { severity: string; code?: string; message: string; file?: string }[];
	checked: { what: string; ok: boolean }[];
}

/** A verb that fails, as its rejection: the message carries stderr, `stdout` the rest, and
 *  `code` the exit code. */
async function refused(
	args: string[],
	cwd: string
): Promise<Error & { stdout?: string; code?: number }> {
	return run(process.execPath, [BIN, ...args], { cwd }).then(
		() => new Error(`quillkit ${args.join(' ')} succeeded`),
		(err: Error) => err
	);
}

/** A verb that serves, started, and the front door it prints. */
async function serving(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<URL> {
	const child = spawn(process.execPath, [BIN, ...args, '-p', '0'], {
		cwd,
		env: { ...process.env, ...env },
		stdio: ['ignore', 'pipe', 'pipe']
	});
	children.push(child);
	return new Promise<URL>((ok, no) => {
		let out = '';
		const timer = setTimeout(() => no(new Error(`no address in: ${out}`)), 45_000);
		const read = (chunk: Buffer) => {
			out += chunk.toString();
			const match = /http:\/\/\S+/.exec(out);
			if (match) {
				clearTimeout(timer);
				ok(new URL(match[0]));
			}
		};
		child.stdout.on('data', read);
		child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
		child.on('exit', (code) => no(new Error(`exited ${code}: ${out}`)));
		child.on('error', no);
	});
}

describe('quillkit check', () => {
	it(
		'gates the reference quiver end-to-end',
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
			expect(byName.stdout).toContain('pass  usaf_memo (empty, blank, example)');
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
			expect(stdout).toMatch(/pass {2}bad\.md\n {2}\[WARN\]/);

			const failure = await refused(['check', 'good.md', 'bad.md', '--strict', '--json'], source);
			expect(failure.code).toBe(1);
			const report = JSON.parse(failure.stdout!) as Report;
			expect(report.ok).toBe(false);
			expect(report.checked.map((c) => [c.what, c.ok])).toEqual([
				['good.md', true],
				['bad.md', false]
			]);
		},
		RENDER_MS
	);

	it('refuses a directory in no quill, as an invocation, walking past a quills/ holding none', async () => {
		const at = await temp.dir();
		await mkdir(join(at, 'quills', 'notes'), { recursive: true });
		const failure = await refused(['check'], join(at, 'quills'));
		expect(failure.message).toMatch(/in no quill/);
		expect(failure.code).toBe(2);
	});

	it(
		'warns that a Quiver.yaml left beside quills/ is not read, and passes',
		async () => {
			const source = await temp.collection();
			await writeFile(join(source, 'Quiver.yaml'), 'name: old\n');
			const { stdout } = await run(process.execPath, [BIN, 'check', '--json'], { cwd: source });
			const report = JSON.parse(stdout) as Report;
			expect(report.ok).toBe(true);
			expect(report.diagnostics).toContainEqual(
				expect.objectContaining({ severity: 'warning', code: 'check::quiver_yaml_unread' })
			);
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
			expect(stdout).toMatch(/\[WARN\] the root `example\.md` is an ordinary file/);

			const failure = await refused(['check', 'showcase', '--strict'], source);
			expect(failure.message).toContain('FAIL  showcase — warnings under --strict');
			expect(failure.code).toBe(1);
		},
		RENDER_MS
	);
});

describe('quillkit check, on what a quill says', () => {
	/** A fresh starter quiver, with `lines` set into its plate under the helper import, so
	 *  the first of them is `plate.typ:2`. */
	async function starter(lines: string[]): Promise<string> {
		const at = join(await temp.dir(), 'fresh');
		await run(process.execPath, [BIN, 'init', at]);
		const plate = join(at, 'quills', 'letter', '0.1.0', 'plate.typ');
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
				/FAIL {2}letter@0\.1\.0\n.*the empty document does not render.*\n(?:.*\n)*.*\(typst::\w+\)/
			);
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
			const { stdout } = await run(process.execPath, [BIN, 'check'], {
				cwd: join(at, 'quills', 'letter', '0.1.0')
			});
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
		"prints an example's diagnostic with its hint",
		async () => {
			const at = await starter([]);
			const yaml = join(at, 'quills', 'letter', '0.1.0', 'Quill.yaml');
			const declared = await readFile(yaml, 'utf8');
			await writeFile(yaml, declared.replace('example: regards', 'example: cheers'));

			const failure = await refused(['check'], at);
			expect(failure.message).toMatch(/FAIL {2}letter@0\.1\.0\n(?:.*\n)*.*cheers/);
			expect(failure.message).toMatch(/^ +hint: /m);
		},
		RENDER_MS
	);
});

describe('quillkit init', () => {
	it(
		'lays a quiver that needs only quillkit, passes the gate and builds',
		async () => {
			const at = join(await temp.dir(), 'fresh');
			await run(process.execPath, [BIN, 'init', at]);

			const pkg = JSON.parse(await readFile(join(at, 'package.json'), 'utf8'));
			const own = JSON.parse(await readFile(MANIFEST, 'utf8'));
			expect(Object.keys(pkg.devDependencies)).toEqual([own.name]);
			expect(pkg.dependencies).toBeUndefined();
			expect(Object.values(pkg.scripts)).toContain('quillkit build');

			const { stdout } = await run(process.execPath, [BIN, 'check'], { cwd: at });
			expect(stdout).toContain('pass  letter@0.1.0 (empty, blank, example)');

			await run(process.execPath, [BIN, 'build'], { cwd: at });
			const { quills } = JSON.parse(
				await readFile(join(at, 'dist', 'quiver', 'quiver.json'), 'utf8')
			) as { quills: { name: string; version: string }[] };
			expect(quills.map((q) => `${q.name}@${q.version}`)).toEqual(['letter@0.1.0']);
		},
		RENDER_MS
	);

	it('refuses a directory that already holds quills, before writing anything', async () => {
		const at = await temp.dir();
		await mkdir(join(at, 'quills'));
		expect((await refused(['init'], at)).message).toMatch(/quills already exists/);
		expect(await readdir(at)).toEqual(['quills']);
	});
});

describe('quillkit render', () => {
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
			[['render', 'showcase', '-o', 'x.odt'], /names no format/],
			[['render', 'showcase', '-o', 'x'], /names no format/],
			[['render', 'quills/showcase/1.0.0/plate.typ', '-o', 'x.docx'], /quillkit adopt/],
			[['render', 'quills/showcase/1.0.0/Quill.yaml'], /-o names the file/],
			[['render', 'a.md', 'b.md'], /one document/],
			[['render'], /render takes one quill/]
		] as const) {
			const failure = await refused([...args], source);
			expect(failure.message, args.join(' ')).toMatch(said);
			expect(failure.code, args.join(' ')).toBe(2);
		}
		expect(await readdir(source)).toEqual(before);
	});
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
			expect(next).toBe('npx quillkit render -o paper.docx');

			const [npx, bin, ...args] = next.split(' ');
			expect([npx, bin]).toEqual(['npx', 'quillkit']);
			await run(process.execPath, [BIN, ...args], { cwd: project });
			expect((await readFile(join(project, 'paper.docx'))).subarray(0, 2)).toEqual(ZIP);
		},
		RENDER_MS
	);
});

describe('quillkit build', () => {
	it('lays studio into dist/ where no target is named, and each target where -o points', async () => {
		const source = await temp.collection();
		const { stdout } = await run(process.execPath, [BIN, 'build'], { cwd: source });
		expect(stdout).toContain(`quillkit build ${DEFAULT_TARGET}:`);
		expect(existsSync(join(source, 'dist', 'index.html'))).toBe(true);

		const out = join(await temp.dir(), 'pack');
		await run(process.execPath, [BIN, 'build', 'quiver', '-o', out], { cwd: source });
		expect(existsSync(join(out, 'quiver', 'quiver.json'))).toBe(true);
		expect(existsSync(join(out, 'index.html'))).toBe(false);
	}, 60_000);

	it('names every target when given one it does not have', async () => {
		const source = await temp.collection();
		for (const args of [
			['build', 'site'],
			['serve', 'site']
		]) {
			const { message } = await refused(args, source);
			for (const target of TARGETS) expect(message, args.join(' ')).toContain(target);
		}
		expect(existsSync(join(source, 'dist'))).toBe(false);
	});
});

describe('quillkit serve', () => {
	it('serves studio by default: the client at the root and the drafts packed beneath it', async () => {
		const url = await serving(['serve'], await temp.collection());

		const index = await fetch(url);
		expect(index.status).toBe(200);
		expect(index.headers.get('content-type')).toContain('text/html');

		const catalog = await fetch(new URL('quiver/quiver.json', url));
		expect(catalog.status).toBe(200);
		const { quills } = (await catalog.json()) as { quills: { version: string }[] };
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor.
		expect(quills.map((q) => q.version)).toContain('0.0.0');
	}, 60_000);

	it('serves on where --open finds no browser to open', async () => {
		// An empty PATH is a machine with no opener, which is a CI runner's case.
		const url = await serving(['serve', '--open'], await temp.collection(), { PATH: '' });
		expect((await fetch(url)).status).toBe(200);
	}, 60_000);
});

describe('quillkit preview', () => {
	it('serves the build in dist as a static host does, whichever target it is', async () => {
		const source = await temp.collection();
		await run(process.execPath, [BIN, 'build', '-D'], { cwd: source });
		const url = await serving(['preview'], source);

		const index = await fetch(url);
		expect(index.status).toBe(200);
		const asset = /assets\/[^"]+\.js/.exec(await index.text())?.[0];
		expect(asset).toBeDefined();

		const hashed = await fetch(new URL(asset!, url));
		expect(hashed.headers.get('cache-control')).toMatch(/immutable/);
		const catalog = await fetch(new URL('quiver/quiver.json', url));
		expect(catalog.headers.get('cache-control')).not.toMatch(/immutable|max-age=[1-9]/);
		expect((await fetch(new URL('nope.html', url))).status).toBe(404);
	}, 60_000);

	it("opens a quiver build at the quiver's index", async () => {
		const source = await temp.collection();
		await run(process.execPath, [BIN, 'build', 'quiver'], { cwd: source });
		const url = await serving(['preview'], source);

		expect(url.pathname).toBe('/quiver/quiver.json');
		expect((await fetch(url)).status).toBe(200);
	}, 60_000);

	it('refuses a directory holding no build, and a target word', async () => {
		const source = await temp.collection();
		expect((await refused(['preview'], source)).message).toMatch(
			/holds no build: run `quillkit build`/
		);
		expect((await refused(['preview', 'studio'], source)).message).toMatch(/takes no argument/);
	});
});

describe('how a flag is spelled', () => {
	it('reads a value joined by an equals sign', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'joined');
		await run(process.execPath, [BIN, 'build', 'quiver', `--out=${out}`], { cwd: source });
		expect(existsSync(join(out, 'quiver', 'quiver.json'))).toBe(true);
	}, 60_000);

	it('refuses a flag given no value, and one the verb does not take', async () => {
		const source = await temp.collection();
		for (const flag of ['--out', '-o'])
			expect((await refused(['build', 'quiver', flag], source)).message).toMatch(
				/--out takes a value/
			);
		// A flag read as absent would run the verb without what was asked.
		for (const args of [
			['check', '--quiver', '.'],
			['check', '--drafts'],
			['build', 'studio', '--port', '1'],
			['serve', '-D'],
			['serve', '-o', 'dist'],
			['preview', '--drafts']
		])
			expect((await refused(args, source)).message, args.join(' ')).toMatch(/takes no -/);
	});
});

describe('the bin asked for its version', () => {
	it("prints the package's version and succeeds", async () => {
		const own = JSON.parse(await readFile(MANIFEST, 'utf8')) as { version: string };
		const { stdout } = await run(process.execPath, [BIN, '--version'], { cwd: await temp.dir() });
		expect(stdout.trim()).toBe(`quillkit ${own.version}`);
	});
});

describe('the bin asked for help', () => {
	it('prints usage and succeeds, with or without a verb', async () => {
		const at = await temp.dir();
		for (const args of [['--help'], ['help'], ['check', '--help'], ['build', 'studio', '-h']]) {
			const { stdout } = await run(process.execPath, [BIN, ...args], { cwd: at });
			expect(stdout, args.join(' ')).toMatch(/Usage:/);
		}
	});

	it('prints one verb alone when a verb is named', async () => {
		const at = await temp.dir();
		for (const args of [
			['render', '--help'],
			['help', 'render']
		]) {
			const { stdout } = await run(process.execPath, [BIN, ...args], { cwd: at });
			expect(stdout, args.join(' ')).toContain('quillkit render');
			expect(stdout, args.join(' ')).not.toContain('quillkit build');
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

	it('prints usage for a name the verb table inherits', async () => {
		// `toString` is on every object, so a dispatch reading the prototype chain calls it
		// and dies of a TypeError where an author is owed the usage line.
		expect((await refused(['toString'], await temp.dir())).message).toMatch(/Usage:/);
	});
});
