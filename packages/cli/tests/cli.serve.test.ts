/** The bin's verbs that lay or serve the app and its quills: `build`, `pack` and `serve`. */

import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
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
		for (const verb of ['build', 'pack']) {
			const failure = await refused([verb, '-o', out], source);
			expect(failure.message, verb).toMatch(/did not write \(notes\.txt\)/);
			expect(failure.message, verb).toMatch(/--empty-out-dir/);
			expect(failure.code, verb).toBe(2);
			expect(await readdir(out)).toEqual(['notes.txt']);
		}

		await quillmark(['pack', '-o', out, '--empty-out-dir'], source);
		expect(existsSync(join(out, 'notes.txt'))).toBe(false);
		await quillmark(['pack', '-o', out], source);
		expect(await readdir(out)).toEqual(expect.arrayContaining([MARK, 'quiver.json']));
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
});

describe('quillmark pack', () => {
	it('packs one quill into a .quill in its out/, and a quills/ folder into the directory -o names', async () => {
		const source = await temp.collection();
		const quill = join(source, 'quills', 'showcase', '1.0.0');
		const one = await quillmark(['pack', '--json'], quill);
		const report = JSON.parse(one.stdout) as Report;
		const file = join(quill, 'out', 'showcase-1.0.0.quill');
		expect(report.files).toEqual([file]);
		expect((await readFile(file)).subarray(0, 2).toString('latin1')).toBe('PK');

		const out = join(await temp.dir(), 'packed');
		await quillmark(['pack', '-o', out, '-D'], source);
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
});

describe('quillmark serve --watch', () => {
	it('serves the client at the root and every quill packed beneath it, drafts and author controls included', async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'app.yaml'), 'web: { author_controls: false }\n');
		// An empty PATH is a machine with no browser for `--open`, which is a CI runner's case.
		const { url } = await serving(['serve', '--watch', '--open'], source, { PATH: '' });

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
});

describe('quillmark serve --watch over a running render worker', () => {
	const render = (url: URL, quill: string): Promise<Response> =>
		fetch(new URL('api/render', url), {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ quill, document: { fields: {} } }),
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

		expect((await fetch(new URL(asset!, url))).headers.get('cache-control')).toMatch(/immutable/);
		const catalog = await fetch(new URL('quiver/quiver.json', url));
		expect(catalog.headers.get('cache-control')).not.toMatch(/immutable|max-age=[1-9]/);
		const { quills } = (await catalog.json()) as { quills: { version: string }[] };
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor.
		expect(quills.map((q) => q.version)).not.toContain('0.0.0');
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

	it('finishes the renders in hand when it is told to stop', async () => {
		const source = await temp.collection();
		await writeFile(join(source, 'app.yaml'), 'limits: { workers: 1 }\n');
		const { url, child } = await serving(['serve'], source);
		const exited = new Promise((ok) => child.once('exit', ok));
		const asked = Array.from({ length: 4 }, () =>
			fetch(new URL('api/render', url), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ quill: 'showcase', document: { fields: {} } })
			}).then(async (res) => (await res.arrayBuffer(), res.status))
		);
		// One worker, so the rest are waiting or rendering once the first is answered.
		await Promise.race(asked);
		child.kill('SIGTERM');
		expect(await Promise.all(asked)).toEqual([200, 200, 200, 200]);
		expect(await exited).toBe(0);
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
});
