/**
 * The deploy layout `build` lays, and the refusals around it.
 *
 * Getting the layout subtly wrong is silent: a client laid over the wrong tree loads the
 * wrong quiver, or none, and says so only in a browser.
 *
 * The client is a stand-in throughout except where the shipped one is the subject. The
 * layout is indifferent to what the client contains, so a suite that waited on a Vite
 * build to prove that would be paying seconds for nothing.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { cp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, parse } from 'node:path';
import { CLIENT } from '../src/quill/paths.js';
import {
	assertClient,
	assertSafeOut,
	draftsLeftOut,
	layOut,
	stamp,
	type Page,
	type Source
} from '../src/app/lay.js';
import { MARK, assertClearable, wroteUnmarked } from '../src/app/out.js';
import { layFile } from '../src/app/single.js';
import { scratch } from './helpers/collection.js';

const temp = scratch('quillmark-deploy-');
afterEach(() => temp.cleanup());

const CLIENT_HTML =
	'<!doctype html><html lang="en"><head><title>Quillmark</title></head><body><div id="app"></div></body></html>';

/** The page a deployer lays with no app.yaml and no theme. */
const PAGE: Page = {
	name: 'forms',
	named: false,
	authorControls: false,
	documents: true,
	links: [],
	theme: ''
};

/** A client of the shape `vite build` produces: an `index.html` and its assets. */
async function stubClient(): Promise<string> {
	const at = await temp.dir();
	await writeFile(join(at, 'index.html'), CLIENT_HTML);
	await mkdir(join(at, 'assets'), { recursive: true });
	await writeFile(join(at, 'assets', 'index.js'), '// the client');
	return at;
}

/** The refs a laid quiver holds. */
async function packed(out: string): Promise<string[]> {
	const { quills } = JSON.parse(await readFile(join(out, 'quiver', 'quiver.json'), 'utf8')) as {
		quills: Array<{ name: string; version: string; bundle: string }>;
	};
	for (const { bundle } of quills) expect(existsSync(join(out, 'quiver', bundle))).toBe(true);
	return quills.map((q) => `${q.name}@${q.version}`);
}

/** A copy of the reference `quills/` folder, as a source. */
const quills = async (): Promise<Source> => ({ kind: 'quills', root: await temp.collection() });

describe('the layout', () => {
	it('lays the client at the root and the packed quills beneath it', async () => {
		const out = join(await temp.dir(), 'dist');
		await layOut({ source: await quills(), out, page: PAGE, client: await stubClient() });

		expect(existsSync(join(out, 'index.html'))).toBe(true);
		expect(existsSync(join(out, 'assets', 'index.js'))).toBe(true);
		// Where the client looks: `new URL('quiver/', document.baseURI)`.
		expect((await packed(out)).length).toBeGreaterThan(0);
	});

	it('lays one quill, its directory or its .quill, as a quiver of one', async () => {
		const root = await temp.collection();
		const memo = join(root, 'quills', 'usaf_memo', '0.0.0');
		const out = join(await temp.dir(), 'dist');
		await layOut({
			source: { kind: 'quill', path: memo },
			out,
			page: PAGE,
			client: await stubClient()
		});
		expect(await packed(out)).toEqual(['usaf_memo@0.0.0']);

		const file = join(await temp.dir(), 'memo.quill');
		const { bundle } = JSON.parse(await readFile(join(out, 'quiver', 'quiver.json'), 'utf8'))
			.quills[0] as { bundle: string };
		await cp(join(out, 'quiver', bundle), file);
		const again = join(await temp.dir(), 'dist');
		await layOut({
			source: { kind: 'quill', path: file },
			out: again,
			page: PAGE,
			client: await stubClient()
		});
		expect(await packed(again)).toEqual(['usaf_memo@0.0.0']);
	});

	it('stamps the name, the description and the author switch into the page, and lays the theme beside it', async () => {
		const out = join(await temp.dir(), 'dist');
		const theme = ':root { --qm-accent: teal; }\n';
		await layOut({
			source: await quills(),
			out,
			page: {
				name: 'Forms & "notes" $& $\'',
				description: 'The <office> forms $`.',
				named: true,
				authorControls: true,
				documents: false,
				links: [{ label: 'Source & "notes"', href: 'https://example.org/?a=1&b=2' }],
				theme
			},
			client: await stubClient()
		});
		const html = await readFile(join(out, 'index.html'), 'utf8');
		expect(html).toContain('<title>Forms &amp; &quot;notes&quot; $&amp; $&#39;</title>');
		expect(html).toContain('<meta name="description" content="The &lt;office&gt; forms $`." />');
		expect(html).toContain(
			'<meta property="og:title" content="Forms &amp; &quot;notes&quot; $&amp; $&#39;" />'
		);
		expect(html).toContain('data-qm-name="Forms &amp; &quot;notes&quot; $&amp; $&#39;"');
		expect(html).toContain('data-qm-author="on"');
		expect(html).toContain('data-qm-documents="off"');
		expect(html).toContain(
			'data-qm-links="[{&quot;label&quot;:&quot;Source &amp; \\&quot;notes\\&quot;&quot;,&quot;href&quot;:&quot;https://example.org/?a=1&amp;b=2&quot;}]"'
		);
		expect(html).not.toContain('<script');
		// Last in the head, so the theme orders after the bundle's own sheet.
		expect(html.indexOf('href="./app.css"')).toBeLessThan(html.indexOf('</head>'));
		expect(html.slice(html.indexOf('href="./app.css"'), html.indexOf('</head>'))).not.toContain(
			'<link'
		);
		expect(await readFile(join(out, 'app.css'), 'utf8')).toBe(theme);
	});

	it('lays an empty theme where none is given, and refuses a client with nothing to stamp', async () => {
		const out = join(await temp.dir(), 'dist');
		await layOut({ source: await quills(), out, page: PAGE, client: await stubClient() });
		expect(await readFile(join(out, 'app.css'), 'utf8')).toBe('');
		const html = await readFile(join(out, 'index.html'), 'utf8');
		expect(html).toContain('data-qm-author="off"');
		expect(html).not.toContain('data-qm-links=');
		expect(html).not.toContain('data-qm-documents=');
		expect(() => stamp('<!doctype html><div></div>', PAGE)).toThrow(/stamp/);
	});

	it('packs the draft space only when asked', async () => {
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor.
		const refs = async (drafts?: boolean): Promise<string[]> => {
			const out = join(await temp.dir(), 'dist');
			await layOut({ source: await quills(), out, drafts, page: PAGE, client: await stubClient() });
			return packed(out);
		};

		expect(await refs()).not.toContain('usaf_memo@0.0.0');
		expect(await refs(true)).toContain('usaf_memo@0.0.0');
	});

	it('names the drafts a pack leaves out, and refuses a folder it would pack no quill from', async () => {
		const root = await temp.collection();
		expect(await draftsLeftOut(root, 'build', false)).toEqual(['usaf_memo@0.0.0']);
		expect(await draftsLeftOut(root, 'build', true)).toEqual([]);

		await rm(join(root, 'quills', 'showcase'), { recursive: true });
		await expect(draftsLeftOut(root, 'build', false)).rejects.toThrow(
			/no quills to build from .*: the one version there is a draft, .*Pass --drafts to build it\.$/
		);
		await expect(draftsLeftOut(root, 'serve', false, ', or --watch')).rejects.toThrow(
			/Pass --drafts to serve it, or --watch\.$/
		);
		expect(await draftsLeftOut(root, 'build', true)).toEqual([]);

		await rm(join(root, 'quills', 'usaf_memo'), { recursive: true });
		await expect(draftsLeftOut(root, 'build', true)).rejects.toThrow(
			/^there are no quills to build from \S+: no quill sits at quills\/<quill\.name>\/<quill\.version>\/$/
		);
	});
});

describe('owning the output', () => {
	it('clears what it wrote: a previous generation does not bleed through', async () => {
		const out = join(await temp.dir(), 'dist');
		await layOut({ source: await quills(), out, page: PAGE, client: await stubClient() });
		expect(existsSync(join(out, MARK))).toBe(true);
		await writeFile(join(out, 'stale.txt'), 'from a previous build');
		await layOut({ source: await quills(), out, page: PAGE, client: await stubClient() });

		expect(existsSync(join(out, 'stale.txt'))).toBe(false);
		expect(existsSync(join(out, MARK))).toBe(true);
	});

	it('refuses a directory it did not write, naming what it holds and the switch, unless given it', async () => {
		const out = await temp.dir();
		await writeFile(join(out, 'notes.txt'), 'keep me');
		const lay = async (emptyOutDir: boolean) =>
			layOut({ source: await quills(), out, emptyOutDir, page: PAGE, client: await stubClient() });

		await expect(lay(false)).rejects.toThrow(/did not write \(notes\.txt\).*--empty-out-dir/);
		expect(await readFile(join(out, 'notes.txt'), 'utf8')).toBe('keep me');
		await lay(true);
		expect(existsSync(join(out, 'notes.txt'))).toBe(false);
		expect(existsSync(join(out, MARK))).toBe(true);
	});

	it('refuses a file where the out would be', async () => {
		const out = join(await temp.dir(), 'dist');
		await writeFile(out, 'not a directory');
		await expect(assertClearable(out, 'build', false)).rejects.toThrow(/it is a file/);
		await expect(assertClearable(out, 'build', true)).resolves.toBeUndefined();
	});

	it('clears a build, a single file or a pack an older quillmark wrote, with no mark', async () => {
		const site = join(await temp.dir(), 'dist');
		await layOut({ source: await quills(), out: site, page: PAGE, client: await stubClient() });
		await rm(join(site, MARK));
		await writeFile(join(site, 'assets', 'stale.js'), 'from a previous build');
		await writeFile(join(site, '.DS_Store'), '');
		await layOut({ source: await quills(), out: site, page: PAGE, client: await stubClient() });
		expect(existsSync(join(site, 'assets', 'stale.js'))).toBe(false);

		await rm(join(site, MARK));
		const pack = join(site, 'quiver');
		expect(await wroteUnmarked(pack, ['quiver.json'])).toBe(true);

		const single = await temp.dir();
		await writeFile(
			join(single, 'index.html'),
			'<html><head><script id="quillmark-files" type="application/octet-stream"></script></head></html>'
		);
		expect(await wroteUnmarked(single, ['index.html'])).toBe(true);
		expect(await wroteUnmarked(single, ['.DS_Store', 'index.html'])).toBe(true);
		await writeFile(join(single, 'index.html'), '<html><head></head></html>');
		expect(await wroteUnmarked(single, ['index.html'])).toBe(false);
		await expect(assertClearable(single, 'build', false)).rejects.toThrow(/did not write/);
	});

	it("refuses an unmarked site of the author's own over a pack, and a page beside a pack", async () => {
		const site = await temp.dir();
		await writeFile(join(site, 'index.html'), '<html></html>');
		await writeFile(join(site, 'style.css'), 'body {}');
		await layOut({
			source: await quills(),
			out: join(site, 'built'),
			page: PAGE,
			client: await stubClient()
		});
		await cp(join(site, 'built', 'quiver'), join(site, 'quiver'), { recursive: true });
		await rm(join(site, 'built'), { recursive: true });
		await expect(assertClearable(site, 'build', false)).rejects.toThrow(/style\.css/);

		await rm(join(site, 'style.css'));
		await cp(join(site, 'quiver'), site, { recursive: true });
		await rm(join(site, 'quiver'), { recursive: true });
		await expect(assertClearable(site, 'pack', false)).rejects.toThrow(/index\.html/);
	});

	it('refuses the filesystem root, the home directory and a repository root, whatever it is given', async () => {
		const repo = await temp.dir();
		await mkdir(join(repo, '.git'));
		await writeFile(join(repo, 'README.md'), 'a project');
		for (const [out, said] of [
			[parse(process.cwd()).root, /the filesystem root/],
			[homedir(), /your home directory/],
			[repo, /a repository's root/]
		] as const)
			for (const verb of ['build', 'pack'] as const)
				await expect(assertClearable(out, verb, true), out).rejects.toThrow(said);
		expect(existsSync(join(repo, 'README.md'))).toBe(true);
	});

	it('refuses a directory it did not write before it lays a single file', async () => {
		const out = await temp.dir();
		await writeFile(join(out, 'notes.txt'), 'keep me');
		await expect(
			layFile({ source: await quills(), out, page: PAGE, client: await temp.dir() })
		).rejects.toThrow(/--empty-out-dir/);
		expect(await readFile(join(out, 'notes.txt'), 'utf8')).toBe('keep me');
	});

	it('refuses before it deletes', async () => {
		const out = await temp.dir();
		await writeFile(join(out, 'keep.txt'), 'still here');
		const client = await stubClient();
		await rm(join(client, 'index.html'));

		await expect(layOut({ source: await quills(), out, page: PAGE, client })).rejects.toThrow(
			/No client/
		);
		await expect(
			layOut({ source: { kind: 'quills', root: out }, out, page: PAGE, client: await stubClient() })
		).rejects.toThrow(/Refusing to build/);
		expect(existsSync(join(out, 'keep.txt'))).toBe(true);
	});

	it('refuses a source the packer refuses before it deletes', async () => {
		const source = await quills();
		const out = join(await temp.dir(), 'dist');
		await layOut({ source, out, page: PAGE, client: await stubClient() });
		const before = await packed(out);
		const root = (source as { root: string }).root;
		await mkdir(join(root, 'quills', 'showcase', 'bad'), { recursive: true });
		await writeFile(join(root, 'quills', 'showcase', 'bad', 'Quill.yaml'), '');

		await expect(layOut({ source, out, page: PAGE, client: await stubClient() })).rejects.toThrow(
			/non-canonical version directory/
		);
		expect(await packed(out)).toEqual(before);
		expect(existsSync(join(out, 'index.html'))).toBe(true);
		expect(await readdir(dirname(out))).toEqual(['dist']);
	});

	it('leaves a directory beside the out as it stands', async () => {
		const out = join(await temp.dir(), 'dist');
		await mkdir(`${out}.quiver`);
		await writeFile(join(`${out}.quiver`, 'mine.txt'), 'mine');
		await layOut({ source: await quills(), out, page: PAGE, client: await stubClient() });
		expect(await readdir(`${out}.quiver`)).toEqual(['mine.txt']);
	});

	it('refuses an out that holds the source or the working directory, and allows one inside a quills/ root', () => {
		const at = (root: string): Source => ({ kind: 'quills', root });
		expect(() => assertSafeOut(at('/work/forms'), '/work')).toThrow(/the source/);
		expect(() => assertSafeOut(at('/work/forms'), '/work/forms')).toThrow(/the source/);
		expect(() => assertSafeOut(at('/elsewhere'), process.cwd())).toThrow(/the working directory/);
		expect(() => assertSafeOut(at('/elsewhere'), join(process.cwd(), '..'))).toThrow(
			/the working directory/
		);
		expect(() => assertSafeOut(at('/work/forms'), '/work/forms/dist')).not.toThrow();
	});

	it('refuses an out at or under quills/, and one that reaches the source through a link', async () => {
		const root = await temp.collection();
		const source: Source = { kind: 'quills', root };
		for (const out of ['quills', join('quills', 'showcase'), join('quills', 'new')])
			for (const verb of ['build', 'pack'] as const)
				expect(() => assertSafeOut(source, join(root, out), verb), out).toThrow(/the source/);
		const link = join(await temp.dir(), 'link');
		await symlink(root, link);
		expect(() => assertSafeOut(source, link)).toThrow(/the source/);
		expect(() => assertSafeOut(source, join(link, 'quills'))).toThrow(/the source/);
		expect(() => assertSafeOut(source, join(link, 'dist'))).not.toThrow();
	});

	it("refuses an out inside a quill's directory, which its next pack would carry", async () => {
		const quill = join(await temp.collection(), 'quills', 'showcase', '1.0.0');
		expect(() => assertSafeOut({ kind: 'quill', path: quill }, join(quill, 'dist'))).toThrow(
			/inside the quill/
		);
		expect(() =>
			assertSafeOut({ kind: 'quill', path: quill }, join(quill, 'out', 'dist'))
		).not.toThrow();
	});

	it('refuses a client carrying a quiver or an app.css of its own', async () => {
		// Either would occupy the URL the laid one is served from.
		for (const laid of ['quiver', 'app.css']) {
			const dist = await stubClient();
			await mkdir(join(dist, laid), { recursive: true });
			expect(() => assertClient(dist), laid).toThrow(/shadow/);
		}
	});
});

describe('the client this package carries', () => {
	// The one place the real client is the subject. `vite build` writes it beside the
	// compiled bin, which `npm run build` does and the gate runs before the suite.
	it('is built, and carries no quiver', async () => {
		expect(
			existsSync(join(CLIENT, 'index.html')),
			`no client at ${CLIENT}: run \`npm run build -w packages/cli\``
		).toBe(true);
		// Built, not the tree it is built from: source names `/main.ts`, and a build
		// rewrites it to the emitted bundle.
		expect(await readFile(join(CLIENT, 'index.html'), 'utf8')).not.toContain('/main.ts');
		expect(() => assertClient(CLIENT)).not.toThrow();
	});
});
