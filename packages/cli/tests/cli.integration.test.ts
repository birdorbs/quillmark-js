/**
 * The bin, as an author reaches it in a quill or a `quills/` folder: what `check`, `init`,
 * `adopt`, `render`, `schema` and `docs` print, write and exit with. `cli.serve` holds the
 * verbs that lay or serve the app.
 */

import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { init } from '@quillmark/wasm';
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
		expect(report.diagnostics.map((d) => d.path)).toContain('main.nonesuch');
	});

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

	it('warns that a Quiver.yaml left beside quills/ is not read, in check, build and pack', async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'Quiver.yaml'), 'name: old\n');
		const { stdout } = await quillmark(['check', '--json'], source);
		const report = JSON.parse(stdout) as Report;
		expect(report.ok).toBe(true);
		expect(report.diagnostics).toContainEqual(
			expect.objectContaining({ severity: 'warning', code: 'check::quiver_yaml_unread' })
		);

		const strict = await refused(['check', '--strict', '--json'], source);
		expect(strict.code).toBe(1);
		expect((JSON.parse(strict.stdout) as Report).ok).toBe(false);

		const built = await quillmark(['build'], source);
		expect(built.stderr).toMatch(/warning: Quiver\.yaml is no longer read/);

		const out = join(await temp.dir(), 'packed');
		const packed = await quillmark(['pack', '-o', out, '--json'], source);
		expect((JSON.parse(packed.stdout) as Report).diagnostics).toContainEqual(
			expect.objectContaining({ severity: 'warning', code: 'pack::quiver_yaml_unread' })
		);
	});

	it('holds the app.yaml and app.css in the working directory to what serve refuses', async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'app.yaml'), 'name: Forms\nweb: { theme: app.css }\n');
		await writeFile(join(source, 'app.css'), ':root { --qm-accent: teal; }\n');
		await quillmark(['check'], source);

		await writeFile(join(source, 'app.css'), 'body { color: red; }\n');
		const theme = await refused(['check', '--json'], source);
		expect(theme.code).toBe(1);
		expect((JSON.parse(theme.stdout) as Report).diagnostics).toContainEqual(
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
	});

	it('finds the quill a document names from the working directory, inside that quill', async () => {
		const parent = await temp.dir();
		await quillmark(['init', 'lq'], parent);
		await writeFile(join(parent, 'my.md'), '~~~\n$quill: lq\n~~~\n');
		const quill = join(parent, 'lq');
		const checked = await quillmark(['check', '../my.md'], quill);
		expect(checked.stdout).toContain('1/1 passed');
		await quillmark(['render', '../my.md', '-o', join(parent, 'my.pdf')], quill);
		expect(existsSync(join(parent, 'my.pdf'))).toBe(true);
	});

	it('warns on a root example.md the quill does not read, and fails on it under --strict', async () => {
		const source = await temp.collection();
		await writeFile(
			join(source, 'quills', 'showcase', '1.0.0', 'example.md'),
			'~~~\n$quill: showcase\n~~~\n'
		);

		const { stdout } = await quillmark(['check', 'showcase'], source);
		expect(stdout).toMatch(/warning: the root `example\.md` is an ordinary file/);

		const failure = await refused(['check', 'showcase', '--strict'], source);
		expect(failure.message).toContain('FAIL  showcase@1.0.0 — warnings under --strict');
		expect(failure.code).toBe(1);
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

	it('checks every document named without a quill, one that does not parse included', async () => {
		const at = await starter([]);
		await writeFile(join(at, 'bad.md'), '~~~\n$quill: letter\ntitle: [unclosed\n~~~\n');
		await writeFile(join(at, 'good.md'), '~~~\n$quill: letter\n~~~\n\nBody.\n');
		const failure = await refused(['check', 'bad.md', 'good.md', '--json'], at);
		expect(failure.code).toBe(1);
		const report = JSON.parse(failure.stdout) as Report;
		expect(report.checked.map((c) => [c.what, c.ok])).toEqual([
			['bad.md', false],
			['good.md', true]
		]);
	});

	it('prints the warnings a pass carries, and fails on them under --strict', async () => {
		const at = await starter(['#set text(font: "Nonesuch Sans")']);
		const { stdout } = await quillmark(['check'], at);
		expect(stdout).toMatch(
			/pass {2}letter@0\.1\.0 \(empty, blank, example\)\n {2}.*nonesuch sans/i
		);
		expect(stdout).toMatch(/plate\.typ:2:\d+/);
		// Every document compiles one plate: its warning prints once.
		expect(stdout.match(/nonesuch sans/gi)).toHaveLength(1);

		const failure = await refused(['check', '--strict'], at);
		expect(failure.message).toContain('FAIL  letter@0.1.0 — warnings under --strict');
	});

	it('prints a warning repeated across the plate once, with its count, and --json each', async () => {
		const at = await starter([
			'#text(font: "no-such-family")[a]',
			'#text(font: "no-such-family")[b]',
			'#text(font: "no-such-family")[c]'
		]);
		const report = JSON.parse(
			(await quillmark(['render', '-o', 'x.pdf', '--json'], at)).stdout
		) as Report;
		const codes = report.diagnostics.map((d) => d.code);
		const repeated = codes.find((code, i) => codes.indexOf(code) !== i)!;
		const count = codes.filter((code) => code === repeated).length;
		expect(count).toBeGreaterThan(1);
		const { stderr } = await quillmark(['render', '-o', 'x.pdf'], at);
		expect(stderr.split(`(${repeated})`)).toHaveLength(2);
		expect(stderr).toContain(`${count} times`);
		const checked = await quillmark(['check'], at);
		expect(checked.stdout.split(`(${repeated})`)).toHaveLength(2);
	});

	it("prints an example's diagnostic with its hint", async () => {
		const at = await starter([]);
		const yaml = join(at, 'Quill.yaml');
		const declared = await readFile(yaml, 'utf8');
		await writeFile(yaml, declared.replace(/^( +example: )\d{4}-\d{2}-\d{2}$/m, '$1cheers'));

		const failure = await refused(['check'], at);
		expect(failure.message).toMatch(/FAIL {2}letter\n.*error: .* example /);
		expect(failure.message).toMatch(/^ +hint: /m);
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

	it('lays quills/<name> at a version directory, and warns of a quill that lacks one', async () => {
		const parent = await temp.dir();
		await quillmark(['init', 'quills/memo'], parent);
		expect(await readdir(join(parent, 'quills', 'memo'))).toHaveLength(1);

		const stray = join(parent, 'quills', 'stray');
		await mkdir(stray);
		await writeFile(join(stray, 'Quill.yaml'), 'quill:\n  name: stray\n  version: 0.2.0\n');
		const built = await quillmark(['build'], parent);
		expect(built.stderr).toContain(
			'quills/stray/Quill.yaml is skipped: it belongs in quills/stray/0.2.0/'
		);
	});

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
		const refuses = async (args: string[], said: string) => {
			const failure = await refused(args, at);
			expect(failure.message, args.join(' ')).toContain(said);
			expect(failure.code, args.join(' ')).toBe(2);
		};
		await refuses(['adopt'], 'no Quill.yaml here or above');
		await refuses(['adopt', 'missing.typ'], 'missing.typ is not a file');
		await refuses(['adopt', 'notes.md'], 'notes.md is not a Typst file');
		await writeFile(join(at, 'paper.typ'), 'Words.\n');
		await refuses(['adopt'], '`npx quillmark adopt paper.typ`');
		expect(existsSync(join(at, 'Quill.yaml'))).toBe(false);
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

	it('deletes no file, naming the ones beside its pages it did not write', async () => {
		const source = await temp.collection();
		const pages = join(source, 'pages');
		const to = (...args: string[]) => quillmark(['render', ...args, '-o', 'pages/out.png'], source);
		await mkdir(pages);

		const several = written((await to('showcase')).stdout);
		expect(several.length).toBeGreaterThan(1);
		const one = await to('usaf_memo', '--blank');
		expect(written(one.stdout)).toEqual([join('pages', 'out.png')]);
		expect((await readdir(pages)).sort()).toEqual(
			['out.png', ...several.map((f) => basename(f))].sort()
		);
		expect(one.stderr).toContain(`${several[0]} to ${several.at(-1)}`);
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

		const again = await quillmark(['adopt'], project);
		expect(again.stdout).toContain('wrote nothing');
	});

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

	it('names the broken plate from where the author stands, once', async () => {
		const at = await temp.dir();
		await mkdir(join(at, 'src'));
		await writeFile(join(at, 'src', 'main.typ'), '= A Paper\n');
		await quillmark(['adopt', 'src/main.typ'], at);
		await writeFile(join(at, 'src', 'main.typ'), '= A Paper\n#let x = (\n');

		const rendered = await refused(['render', 'src', '-o', 'paper.pdf'], at);
		expect(rendered.code).toBe(1);
		expect(rendered.message).toMatch(/^error: src\/main\.typ does not compile$/m);
		expect(rendered.message).toMatch(/--> src\/main\.typ:2:\d+/);

		const checked = await refused(['check', 'src'], at);
		expect(checked.message.match(/does not compile/g)).toHaveLength(1);
		expect(checked.message).toMatch(/--> src\/main\.typ:2:\d+/);

		const json = await refused(['render', 'src', '--json'], at);
		const [first] = (JSON.parse(json.stdout) as Report).diagnostics;
		expect(first!.file).toBe('main.typ');
	});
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
		await quillmark(['pack', `--out=${out}`], source);
		expect(existsSync(join(out, 'quiver.json'))).toBe(true);
	});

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
		const own = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
			version: string;
		};
		const { stdout } = await quillmark(['--version'], await temp.dir());
		expect(stdout.trim()).toBe(`quillmark ${own.version}`);
	});
});

describe('the bin asked for help', () => {
	it('prints usage and succeeds, with or without a verb', async () => {
		const at = await temp.dir();
		for (const args of [['--help'], ['help'], ['check', '--help'], ['serve', 'letter', '-h']]) {
			const { stdout } = await quillmark([...args], at);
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
			const { stdout } = await quillmark([...args], at);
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
		expect((JSON.parse(failure.stdout) as Report).ok).toBe(false);
	});

	it('refuses a name the verb table inherits as a verb it does not have', async () => {
		// `toString` is on every object, so a dispatch reading the prototype chain calls it
		// and dies of a TypeError where an author is owed the refusal.
		expect((await refused(['toString'], await temp.dir())).message).toMatch(/no verb "toString"/);
	});
});
