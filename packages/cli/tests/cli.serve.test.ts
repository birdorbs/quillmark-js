/** The bin's verbs that lay or serve the app and its quills: `build`, `pack` and `serve`. */

import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { init } from '@quillmark/wasm';
import { MARK } from '../src/app/out.js';
import { quillmark, refused, serving, stopServers, type Report } from './helpers/bin.js';
import { scratch } from './helpers/collection.js';

const temp = scratch('quillmark-cli-serve-');
/** For a server's own time to notice a save. */
const UNTIL = { timeout: 30_000, interval: 50 };
afterEach(async () => {
	stopServers();
	await temp.cleanup();
});

describe('a verb that writes a directory', () => {
	it('rebuilds over what it wrote, and refuses a directory it did not unless given --empty-out-dir', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'out');
		await mkdir(out);
		await writeFile(join(out, 'notes.txt'), 'keep me');
		for (const verb of [['build'], ['build', '--single-file'], ['pack']]) {
			const failure = await refused([...verb, '-o', out], source);
			expect(failure.message, verb.join(' ')).toMatch(/did not write \(notes\.txt\)/);
			expect(failure.message, verb.join(' ')).toMatch(/--empty-out-dir/);
			expect(failure.code, verb.join(' ')).toBe(2);
			expect(await readdir(out)).toEqual(['notes.txt']);
		}

		await quillmark(['build', '-o', out, '--empty-out-dir'], source);
		expect(existsSync(join(out, 'notes.txt'))).toBe(false);
		await quillmark(['build', '--single-file', '-o', out], source);
		expect((await readdir(out)).sort()).toEqual([MARK, 'index.html'].sort());
		await quillmark(['build', '-o', out], source);
		expect(existsSync(join(out, 'quiver', 'quiver.json'))).toBe(true);

		const packed = join(source, 'packed');
		await mkdir(packed);
		await writeFile(join(packed, 'notes.txt'), 'keep me');
		await quillmark(['pack', '-o', packed, '--empty-out-dir'], source);
		expect(existsSync(join(packed, 'notes.txt'))).toBe(false);
		await quillmark(['pack', '-o', packed], source);
		expect(await readdir(packed)).toEqual(expect.arrayContaining([MARK, 'quiver.json']));
	});

	it('refuses a folder of drafts alone, naming the way to take them, and leaves the last deploy', async () => {
		const source = await temp.collection();
		await quillmark(['build'], source);
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor, and `showcase` is not.
		await rm(join(source, 'quills', 'showcase'), { recursive: true });
		for (const [args, way] of [
			[['build'], /draft[^]*--drafts/],
			[['pack', '-o', 'packed'], /draft[^]*--drafts/],
			[['serve', '-p', '0'], /draft[^]*--drafts[^]*--watch/]
		] as const) {
			const empty = await refused(args, source);
			expect(empty.message, args[0]).toMatch(new RegExp(`no quills to ${args[0]}`));
			expect(empty.message, args[0]).toMatch(way);
			expect(empty.code, args[0]).toBe(1);
		}
		expect(existsSync(join(source, 'dist', 'quiver', 'quiver.json'))).toBe(true);
		expect(existsSync(join(source, 'packed'))).toBe(false);
	});
});

describe('quillmark build', () => {
	it('lays the app into dist/ at a quills/ folder, and where -o points', async () => {
		const source = await temp.collection();
		const { stdout } = await quillmark(['build'], source);
		expect(stdout.trim()).toBe('wrote dist');
		const html = await readFile(join(source, 'dist', 'index.html'), 'utf8');
		// No `app.yaml` name: the directory's is the tab's title, and the head shows none.
		expect(html).toContain(`<title>${basename(source)}</title>`);
		expect(html).not.toContain('data-qm-name=');
		expect(html).toContain('data-qm-author="off"');
		expect(existsSync(join(source, 'dist', 'app.css'))).toBe(true);

		const out = join(await temp.dir(), 'site');
		await quillmark(['build', 'showcase', '-o', out], source);
		const { quills } = JSON.parse(await readFile(join(out, 'quiver', 'quiver.json'), 'utf8')) as {
			quills: { name: string }[];
		};
		expect(quills.map((q) => q.name)).toEqual(['showcase']);
	});

	it("lays dist/ in a lone quill's out/, which the quill never carries", async () => {
		const source = await temp.collection();
		const quill = join(source, 'quills', 'showcase', '1.0.0');
		await quillmark(['build'], quill);
		expect(existsSync(join(quill, 'out', 'dist', 'index.html'))).toBe(true);
		expect(existsSync(join(quill, 'dist'))).toBe(false);

		const again = await quillmark(['pack', '--json'], quill);
		const [file] = (JSON.parse(again.stdout) as Report).files;
		const { Quill } = await init();
		const packed = Quill.fromBundle(new Uint8Array(await readFile(file!)));
		expect([...packed.toTree().keys()].some((name) => name.startsWith('out/'))).toBe(false);
		packed.free();
	});

	it('names the drafts it leaves out', async () => {
		const source = await temp.collection();
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor, and `showcase` is not.
		const mixed = await quillmark(['build'], source);
		expect(mixed.stderr).toMatch(/left out a draft, below 0\.1\.0: usaf_memo@0\.0\.0/);
		expect(mixed.stderr).toMatch(/--drafts/);
		const all = await quillmark(['build', '--drafts'], source);
		expect(all.stderr).not.toMatch(/left out/);
	});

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
		const shown = await quillmark(['pack'], quill);
		expect(shown.stdout).toMatch(
			/^wrote out\/showcase-1\.0\.0\.quill \(\d+ files?, [\d.]+ (B|kB|MB)\)$/m
		);
		const one = await quillmark(['pack', '--json'], quill);
		const report = JSON.parse(one.stdout) as Report;
		const file = join(quill, 'out', 'showcase-1.0.0.quill');
		expect(report.files).toEqual([file]);
		expect((await readFile(file)).subarray(0, 2).toString('latin1')).toBe('PK');

		const named = await quillmark(
			['pack', 'usaf_memo', '-o', join('unmade', 'memo.quill')],
			source
		);
		expect(existsSync(join(source, 'unmade', 'memo.quill'))).toBe(true);

		const out = join(await temp.dir(), 'packed');
		const all = await quillmark(['pack', '-o', out, '-D'], source);
		expect(all.stdout).toMatch(/\(2 quills, \d+ files, /);
		const { quills } = JSON.parse(await readFile(join(out, 'quiver.json'), 'utf8')) as {
			quills: { name: string; version: string; bundle: string }[];
		};
		expect(quills.map((q) => `${q.name}@${q.version}`).sort()).toEqual([
			'showcase@1.0.0',
			'usaf_memo@0.0.0'
		]);
		for (const { bundle } of quills) expect(existsSync(join(out, bundle))).toBe(true);
	});

	it('names the drafts it leaves out under --json', async () => {
		const source = await temp.collection();
		const out = join(await temp.dir(), 'packed');
		const { stdout } = await quillmark(['pack', '-o', out, '--json'], source);
		expect((JSON.parse(stdout) as Report).diagnostics).toEqual([
			expect.objectContaining({
				severity: 'warning',
				code: 'pack::drafts_left_out',
				message: expect.stringContaining('usaf_memo@0.0.0')
			})
		]);
	});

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
	it('serves the client at the root and every quill packed beneath it, drafts and author controls included', async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'app.yaml'), 'web: { author_controls: false }\n');
		const { url } = await serving(['serve', '--watch'], source);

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
	});

	it('serves one quill alone, and a .quill as it is', async () => {
		const source = await temp.collection();
		const refs = async (url: URL): Promise<string[]> => {
			const { quills } = (await (await fetch(new URL('quiver/quiver.json', url))).json()) as {
				quills: { name: string; version: string }[];
			};
			return quills.map((q) => `${q.name}@${q.version}`);
		};
		expect(await refs((await serving(['serve', '-w', 'usaf_memo'], source)).url)).toEqual([
			'usaf_memo@0.0.0'
		]);

		await quillmark(['pack', 'showcase', '-o', 'showcase.quill'], source);
		expect(await refs((await serving(['serve', '--watch', 'showcase.quill'], source)).url)).toEqual(
			['showcase@1.0.0']
		);
	});

	it('serves on where --open finds no browser to open', async () => {
		// An empty PATH is a machine with no opener, which is a CI runner's case.
		const { url } = await serving(['serve', '--watch', '--open'], await temp.collection(), {
			PATH: ''
		});
		expect((await fetch(url)).status).toBe(200);
	});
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

	it('answers on through a save, a quill that breaks and its fix, and stops on SIGTERM', async () => {
		const source = await temp.collection();
		const { url, child, said } = await serving(['serve', '--watch'], source);
		expect((await render(url, 'showcase')).status).toBe(200);

		// `showcase` sorts first, the quill a render worker loads as it starts.
		const yaml = join(source, 'quills', 'showcase', '1.0.0', 'Quill.yaml');
		const good = await readFile(yaml, 'utf8');
		await writeFile(yaml, `${good}broken: [\n`);
		await expect.poll(() => repacks(said()), UNTIL).toBe(1);
		expect((await render(url, 'usaf_memo')).status).toBe(200);

		await writeFile(yaml, good);
		await expect.poll(() => repacks(said()), UNTIL).toBe(2);
		expect((await render(url, 'showcase')).status).toBe(200);
		const health = await fetch(new URL('healthz', url), { signal: AbortSignal.timeout(5_000) });
		expect(await health.json()).toMatchObject({ ok: true });

		const exited = new Promise<number | null>((ok) => child.once('exit', ok));
		child.kill('SIGTERM');
		expect(await exited).toBe(0);
	});

	it("repacks on nothing written beside quills/ or into a quill's out/", async () => {
		const source = await temp.collection();
		const { url, said } = await serving(['serve', '--watch'], source);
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
		await expect.poll(() => repacks(said()), UNTIL).toBe(1);
	});
});

describe('quillmark serve', () => {
	it('serves the app as a static host does, with no drafts and no author controls', async () => {
		const source = await temp.collection();
		const { url } = await serving(['serve'], source);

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
	});

	it('reads app.yaml: the name, the drafts, the theme and the author switch', async () => {
		const source = await temp.collection();
		await writeFile(
			join(source, 'app.yaml'),
			'name: Office forms\ndrafts: true\nweb: { author_controls: true }\n'
		);
		await writeFile(join(source, 'app.css'), ':root { --qm-accent: teal; }\n');
		const { url } = await serving(['serve'], source);
		const html = await (await fetch(url)).text();
		expect(html).toContain('<title>Office forms</title>');
		expect(html).toContain('data-qm-author="on"');
		expect(await (await fetch(new URL('app.css', url))).text()).toContain('teal');
		const { quills } = (await (await fetch(new URL('quiver/quiver.json', url))).json()) as {
			quills: { version: string }[];
		};
		expect(quills.map((q) => q.version)).toContain('0.0.0');
	});

	it('serves a directory pack wrote, as it is', async () => {
		const source = await temp.collection();
		const packed = join(await temp.dir(), 'packed');
		await quillmark(['pack', '-o', packed], source);
		const { url } = await serving(['serve', packed], source);
		expect((await fetch(new URL('quiver/quiver.json', url))).status).toBe(200);
	});

	it('refuses to start when a quill does not load, a theme it does not take, and a public address it was given no name for', async () => {
		const source = await temp.collection();
		const packed = join(await temp.dir(), 'packed');
		await quillmark(['pack', '-o', packed], source);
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
	});

	it('names --port when its port is taken', async () => {
		const source = await temp.collection();
		const { port } = (await serving(['serve'], source)).url;
		const failure = await refused(['serve', '-p', port], source);
		expect(failure.message).toContain(`port ${port} is in use: pass --port <n>`);
		expect(failure.code).toBe(1);
	});

	it('warns that it has no authentication on a public address', async () => {
		const source = await temp.collection();
		const { said } = await serving(
			['serve', '--host', '0.0.0.0', '--allow-host', 'forms.test'],
			source
		);
		await expect.poll(said, UNTIL).toMatch(/no authentication/);
	});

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
