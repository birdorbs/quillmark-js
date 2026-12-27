/**
 * The bin, as an author reaches it in a quill or a `quills/` folder: what `check`, `init`,
 * `adopt`, `render`, `schema` and `docs` print, write and exit with. `cli.serve` holds the
 * verbs that lay or serve the app.
 */

import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { formatter, said } from '../src/report.js';
import { printed } from '../src/verbs/grammar.js';
import { quillmark, refused, type Report } from './helpers/bin.js';
import { scratch } from './helpers/collection.js';

const temp = scratch('quillmark-cli-');
afterEach(() => temp.cleanup());

describe('quillmark check', () => {
	it('gates the reference quills end-to-end', async () => {
		// A non-zero exit rejects, carrying the gate's own output as the failure.
		const { stdout } = await quillmark(['check'], await temp.collection());

		expect(stdout).toContain('pass  showcase@1.0.0 (empty, blank, example)');
		expect(stdout).toContain('pass  usaf_memo@0.0.0 (empty, blank, example)');
		expect(stdout).toContain('2/2 passed');
	});

	it('checks the quill the working directory is in, and one quill named by path or by name', async () => {
		const source = await temp.collection();
		const quill = join(source, 'quills', 'showcase', '1.0.0');
		const inside = await quillmark(['check'], quill);
		expect(inside.stdout).toContain('pass  showcase@1.0.0 (empty, blank, example)');
		expect(inside.stdout).toContain('1/1 passed');

		const byPath = await quillmark(['check', 'quills/usaf_memo/0.0.0'], source);
		expect(byPath.stdout).toContain('pass  quills/usaf_memo/0.0.0');

		const byName = await quillmark(['check', 'usaf_memo'], quill);
		expect(byName.stdout).toContain('pass  usaf_memo@0.0.0 (empty, blank, example)');
	});

	it("holds documents to their quill's schema, each finding its quill by its `$quill:` line", async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'good.md'), '~~~\n$quill: usaf_memo\n~~~\n\nBody.\n');
		await writeFile(join(source, 'bad.md'), '~~~\n$quill: usaf_memo\nnonesuch: 1\n~~~\n\nBody.\n');
		const { stdout } = await quillmark(['check', 'good.md', 'bad.md'], source);
		expect(stdout).toContain('pass  good.md');
		expect(stdout).toMatch(/pass {2}bad\.md\n {2}warning: /);

		const failure = await refused(['check', 'good.md', 'bad.md', '--strict', '--json'], source);
		expect(failure.code).toBe(1);
		const report = JSON.parse(failure.stdout) as Report;
		expect(report.ok).toBe(false);
		expect(report.checked.map((c) => [c.what, c.ok])).toEqual([
			['good.md', true],
			['bad.md', false]
		]);
		expect(report.diagnostics.map((d) => d.path)).toContain('document.nonesuch');
	});

	it('names where a quill short of its version directory belongs', async () => {
		const at = await temp.dir();
		const memo = join(at, 'quills', 'memo');
		await mkdir(memo, { recursive: true });
		await writeFile(join(memo, 'Quill.yaml'), 'quill:\n  name: memo\n  version: 0.2.0\n');
		expect((await refused(['serve'], at)).message).toMatch(
			/quills\/memo\/Quill\.yaml belongs in quills\/memo\/0\.2\.0\//
		);
	});

	it('warns that a Quiver.yaml left beside quills/ is not read, in check and pack', async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'Quiver.yaml'), 'name: old\n');
		const { stdout } = await quillmark(['check', '--json'], source);
		const report = JSON.parse(stdout) as Report;
		expect(report.ok).toBe(true);
		expect(report.diagnostics).toContainEqual(
			expect.objectContaining({ severity: 'warning', code: 'check::quiver_yaml_unread' })
		);

		const out = join(await temp.dir(), 'packed');
		const packed = await quillmark(['pack', '-o', out, '--json'], source);
		expect((JSON.parse(packed.stdout) as Report).diagnostics).toContainEqual(
			expect.objectContaining({ severity: 'warning', code: 'pack::quiver_yaml_unread' })
		);
	});

	it('holds the app.yaml and app.css in the working directory to what serve refuses', async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'app.yaml'), 'name: Forms\nweb: { theme: app.css }\n');
		await writeFile(join(source, 'app.css'), 'body { color: red; }\n');
		const theme = await refused(['check', '--json'], source);
		expect(theme.code).toBe(1);
		expect((JSON.parse(theme.stdout) as Report).diagnostics).toContainEqual(
			expect.objectContaining({
				code: 'check::app_invalid',
				message: expect.stringContaining('app.css:1')
			})
		);
	});
});

describe('quillmark check, on what a quill says', () => {
	/** A fresh starter quill, with `lines` set into its plate under the helper import, so
	 *  the first of them is `plate.typ:2`. */
	async function starter(lines: string[]): Promise<string> {
		const at = join(await temp.dir(), 'letter');
		await quillmark(['init', at], dirname(at));
		const plate = join(at, 'plate.typ');
		const [head, ...tail] = (await readFile(plate, 'utf8')).split('\n');
		await writeFile(plate, [head, ...lines, ...tail].join('\n'));
		return at;
	}

	it('prints where a plate fails, beneath the quill it fails', async () => {
		const at = await starter(['#upper(datetime.today())']);
		const failure = await refused(['check'], at);
		expect(failure.message).toMatch(
			/FAIL {2}letter@0\.1\.0\n.*the empty, blank and example documents do not render.*\n(?:.*\n)*.*\(typst::\w+\)/
		);
		expect(failure.message.match(/not render/g)).toHaveLength(1);
		expect(failure.message).toMatch(/plate\.typ:2:\d+/);
	});

	it('prints the warnings a pass carries, and fails on them under --strict', async () => {
		const at = await starter(['#set text(font: "Nonesuch Sans")']);
		const { stdout } = await quillmark(['check'], at);
		expect(stdout).toMatch(
			/pass {2}letter@0\.1\.0 \(empty, blank, example\)\n {2}.*nonesuch sans/i
		);
		expect(stdout).toMatch(/plate\.typ:2:\d+/);
		// The file may be in the quill already, under the family Typst files it as.
		expect(stdout).toMatch(/hint: .*`roboto`/);
		// Every document compiles one plate: its warning prints once.
		expect(stdout.match(/nonesuch sans/gi)).toHaveLength(1);

		const failure = await refused(['check', '--strict'], at);
		expect(failure.message).toContain('FAIL  letter@0.1.0 — warnings under --strict');
	});

	it('names each field a repeated warning is about', async () => {
		const at = await starter([
			'#for field in ("sender", "recipient") { qm.warn(field, "Too odd.") }'
		]);
		const { stdout } = await quillmark(['check'], at);
		expect(stdout.match(/Too odd/g)).toHaveLength(1);
		expect(stdout).toMatch(/Too odd.*\n +at document\.sender\n +at document\.recipient\n/);
	});

	it('counts a repeated warning past the fields it names', async () => {
		const rows = Array.from({ length: 40 }, (_, i) => ({
			...said('warning', 'typst::plate_warning', 'Bad digit.'),
			path: `document.rows[${i}]`
		}));
		const [text, ...rest] = printed(rows, await formatter());
		expect(rest).toEqual([]);
		expect(text).toContain('\n  at document.rows[1]\n');
		expect(text).not.toContain(rows.at(-1)!.path);
		expect(text).toMatch(/\n {2}40 times; --json lists each$/);
	});
});

describe('quillmark init', () => {
	it('lays a lone quill named after its directory, which passes the gate and builds', async () => {
		const parent = await temp.dir();
		const { stdout } = await quillmark(['init', 'My Letters', '--json'], parent);
		const at = join(parent, 'My Letters');
		expect((JSON.parse(stdout) as { next: string }).next).toBe(
			'npx quillmark serve "My Letters" --watch --open'
		);
		expect((await readdir(at)).sort()).toEqual(['Quill.yaml', 'plate.typ']);
		expect(await readFile(join(at, 'Quill.yaml'), 'utf8')).toMatch(/^ {2}name: my_letters$/m);

		const checked = await quillmark(['check'], at);
		expect(checked.stdout).toContain('pass  my_letters@0.1.0 (empty, blank, example)');

		await quillmark(['build', 'My Letters'], parent);
		const { quills } = JSON.parse(
			await readFile(join(parent, 'dist', 'quiver', 'quiver.json'), 'utf8')
		) as { quills: { name: string; version: string }[] };
		expect(quills.map((q) => `${q.name}@${q.version}`)).toEqual(['my_letters@0.1.0']);
	});

	it('lays a quill at quills/<name>/<x.y.z>/ named and versioned after the path, which the folder gates', async () => {
		const parent = await temp.dir();
		const { stdout } = await quillmark(['init', 'quills/memo/0.0.1', '--json'], parent);
		expect(JSON.parse(stdout)).toMatchObject({ name: 'memo', version: '0.0.1' });
		const yaml = await readFile(join(parent, 'quills', 'memo', '0.0.1', 'Quill.yaml'), 'utf8');
		expect(yaml).toMatch(/^ {2}name: memo$/m);
		expect(yaml).toMatch(/^ {2}version: 0\.0\.1$/m);

		const checked = await quillmark(['check'], parent);
		expect(checked.stdout).toContain('pass  memo@0.0.1');
	});

	it('refuses a directory that already holds a quill, before writing anything', async () => {
		const at = await temp.dir();
		await writeFile(join(at, 'Quill.yaml'), 'quill:\n');
		expect((await refused(['init'], at)).message).toMatch(/Quill\.yaml already exists/);
		expect(await readdir(at)).toEqual(['Quill.yaml']);
	});
});

describe('quillmark render', () => {
	const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

	/** The paths a render printed, one per line. */
	const written = (stdout: string): string[] => stdout.split('\n').filter((line) => line !== '');

	it("writes the quill's example to the file -o names, its extension picking the format", async () => {
		const source = await temp.collection();
		const { stdout } = await quillmark(['render', 'showcase', '-o', 'pages/out.png'], source);
		const files = written(stdout);
		expect(files.length).toBeGreaterThan(1);
		expect(files.map((f) => f.replace(/-\d+\.png$/, ''))).toEqual(
			files.map(() => join('pages', 'out'))
		);
		for (const file of files)
			expect((await readFile(join(source, file))).subarray(0, 4)).toEqual(PNG);
	});

	it('names the file after the quill, or beside the document, without -o', async () => {
		const source = await temp.collection();
		const blank = await quillmark(['render', 'usaf_memo', '--blank'], source);
		expect(written(blank.stdout)).toEqual(['usaf_memo.pdf']);

		await mkdir(join(source, 'drafts'));
		await writeFile(
			join(source, 'drafts', 'memo.md'),
			'~~~\n$quill: usaf_memo\n~~~\n\nBody text.\n'
		);
		const doc = await quillmark(['render', 'drafts/memo.md', '-f', 'docx'], source);
		expect(written(doc.stdout)).toEqual([join('drafts', 'memo.docx')]);
		expect(
			(await readFile(join(source, 'drafts', 'memo.docx'))).subarray(0, 2).toString('latin1')
		).toBe('PK');
		expect((await readFile(join(source, 'usaf_memo.pdf'), 'latin1')).startsWith('%PDF')).toBe(true);
	});

	it('writes a render with no -o into the out/ of the quill it runs inside, and an explicit -o where it names', async () => {
		const source = await temp.collection();
		const memo = join(source, 'quills', 'usaf_memo', '0.0.0');
		const quill = join(await temp.dir(), 'memo');
		await cp(memo, quill, { recursive: true });
		const before = await readdir(quill);

		const { stdout } = await quillmark(['render', '--blank', '--json'], quill);
		const report = JSON.parse(stdout) as Report;
		expect(report.files).toEqual([join('out', basename(report.files[0]!))]);
		expect(existsSync(join(quill, report.files[0]!))).toBe(true);
		expect((await readdir(quill)).filter((entry) => entry !== 'out')).toEqual(before);

		await quillmark(['render', '--blank', '-o', 'kept.pdf'], quill);
		expect(existsSync(join(quill, 'kept.pdf'))).toBe(true);
	});

	it('writes one artifact to stdout under -o -', async () => {
		const source = await temp.collection();
		const { stdout } = await quillmark(
			['render', 'usaf_memo', '--blank', '-o', '-'],
			source,
			'latin1'
		);
		expect(stdout.startsWith('%PDF')).toBe(true);
	});

	it('refuses a wrong invocation with exit 2, before writing anything', async () => {
		const source = await temp.collection();
		const before = await readdir(source);
		for (const [args, said] of [
			[['render', 'showcase', '-f', 'docx', '-o', 'x.pdf'], /disagrees/],
			[['render', 'showcase', '-o', 'quills'], /is a directory/],
			[['render', 'quills/showcase/1.0.0/Quill.yaml'], /-o names the file/]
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

	it('adopts a project where it stands, and the render it prints next writes the Word file', async () => {
		const project = join(await temp.dir(), 'paper');
		await mkdir(project);
		await writeFile(join(project, 'main.typ'), '= A Paper\n\nThe sum $a^2 + b^2 = c^2$.\n');

		const adopted = await quillmark(['adopt', 'main.typ', '--json'], project);
		const { next } = JSON.parse(adopted.stdout) as { next: string };
		expect(next).toBe('npx quillmark render -f docx');

		const [npx, bin, ...args] = next.split(' ');
		expect([npx, bin]).toEqual(['npx', 'quillmark']);
		await quillmark([...args], project);
		expect((await readFile(join(project, 'out', 'paper.docx'))).subarray(0, 2)).toEqual(ZIP);
	});
});

describe('the bin given no verb it has', () => {
	it('prints usage for help, and refuses the rest as an invocation', async () => {
		const at = await temp.dir();
		expect((await quillmark(['--help'], at)).stdout).toMatch(/Usage:/);
		const option = await refused(['render', '-x'], at);
		expect(option.message).toContain('error: quillmark render takes no -x');
		// `toString` is on every object, so a dispatch reading the prototype chain would call it.
		expect((await refused(['toString'], at)).message).toMatch(/no verb "toString"/);
		const verb = await refused(['validate', 'letter', '--json'], at);
		expect(verb.code).toBe(2);
		expect((JSON.parse(verb.stdout) as Report).ok).toBe(false);
	});
});

describe('quillmark schema', () => {
	it("prints the quill's schema and nothing else, for a quill or a document of one", async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'memo.md'), '~~~\n$quill: usaf_memo\n~~~\n');
		const [named, document] = await Promise.all(
			['usaf_memo', 'memo.md'].map((word) => quillmark(['schema', word], source))
		);
		const schema = JSON.parse(named!.stdout) as { properties: Record<string, unknown> };
		expect(Object.keys(schema.properties)).toContain('fields');
		expect(document!.stdout).toBe(named!.stdout);

		const report = await quillmark(['schema', 'usaf_memo', '--json'], source);
		expect(JSON.parse(report.stdout)).toEqual({ ok: true, files: [], diagnostics: [], schema });
	});
});

describe('quillmark docs', () => {
	it('lists the guide and the site pages, and prints one whole', async () => {
		const at = await temp.dir();
		const { stdout } = await quillmark(['docs'], at);
		const listed = [...stdout.matchAll(/^ {2}(\S+) /gm)].map((m) => m[1]);
		expect(listed).toContain('README');

		for (const [name, path] of [
			['make-quill', '../skill/make-quill.md'],
			['app-config', '../skill/reference/app-config.md']
		] as const) {
			expect(listed, name).toContain(name);
			const page = await quillmark(['docs', name], at);
			const file = fileURLToPath(new URL(path, import.meta.url));
			expect(page.stdout, name).not.toContain('<!-- birdorbs');
			const text = await readFile(file, 'utf8');
			const [title] = text.split('\n');
			expect(page.stdout.split('\n')[0], name).toBe(title);
			expect(text.endsWith(page.stdout.slice(title!.length).trimStart()), name).toBe(true);
		}
	});
});

describe('how a flag is spelled', () => {
	it('reads a value joined by an equals sign, and refuses a flag the verb would ignore', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'joined');
		await quillmark(['pack', `--out=${out}`], source);
		expect(existsSync(join(out, 'quiver.json'))).toBe(true);
		expect((await refused(['build', '-o'], source)).message).toContain('-o takes a value');
		expect((await refused(['serve', '-o', 'dist'], source)).message).toMatch(/takes no -/);
	});
});
