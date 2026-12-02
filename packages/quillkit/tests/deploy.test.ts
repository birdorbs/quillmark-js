/**
 * The deploy layout each target lays, and the refusals around it.
 *
 * Getting the layout subtly wrong is silent: a client laid over the wrong tree loads the
 * wrong quiver, or none, and says so only in a browser.
 *
 * The client is a stand-in throughout except where the shipped one is the subject. The
 * layout is indifferent to what the client contains, so a suite that waited on a Vite
 * build to prove that would be paying seconds for nothing.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { STUDIO } from '../src/paths.js';
import { CLIENTS, SITE, TARGETS, assertClient, assertSafeOut, layOut } from '../src/deploy.js';
import { scratch } from './helpers/collection.js';

const temp = scratch('quillkit-deploy-');
afterEach(() => temp.cleanup());

/** A client of the shape `vite build` produces: an `index.html` and its assets. */
async function stubClient(): Promise<string> {
	const at = await temp.dir();
	await writeFile(join(at, 'index.html'), '<!doctype html><div id="app"></div>');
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

describe('the targets', () => {
	it('lays the quiver alone for the quiver target', async () => {
		const out = join(await temp.dir(), 'dist');
		await layOut({ target: 'quiver', root: await temp.collection(), out });

		expect(await readdir(out)).toEqual(['quiver']);
		expect((await packed(out)).length).toBeGreaterThan(0);
	});

	it('lays the client at the root and the quiver beneath it for studio', async () => {
		const out = join(await temp.dir(), 'dist');
		await layOut({
			target: 'studio',
			root: await temp.collection(),
			out,
			client: await stubClient()
		});

		expect(existsSync(join(out, 'index.html'))).toBe(true);
		expect(existsSync(join(out, 'assets', 'index.js'))).toBe(true);
		// Where the client looks: `new URL('quiver/', document.baseURI)`.
		expect((await packed(out)).length).toBeGreaterThan(0);
	});

	it("names the site after the source's package.json, else its directory", async () => {
		const root = await temp.collection();
		const site = async (): Promise<unknown> => {
			const out = join(await temp.dir(), 'dist');
			await layOut({ target: 'studio', root, out, client: await stubClient() });
			return JSON.parse(await readFile(join(out, SITE), 'utf8'));
		};

		expect(await site()).toEqual({ name: basename(root) });
		await writeFile(
			join(root, 'package.json'),
			JSON.stringify({ name: '@office/forms', description: 'The forms.' })
		);
		expect(await site()).toEqual({ name: '@office/forms', description: 'The forms.' });
	});

	it('packs the draft space only when asked', async () => {
		// The fixture's `usaf_memo` is `0.0.0`, under quiver's floor.
		const refs = async (drafts?: boolean): Promise<string[]> => {
			const out = join(await temp.dir(), 'dist');
			await layOut({ target: 'quiver', root: await temp.collection(), out, drafts });
			return packed(out);
		};

		expect(await refs()).not.toContain('usaf_memo@0.0.0');
		expect(await refs(true)).toContain('usaf_memo@0.0.0');
	});
});

describe('owning the output', () => {
	it('clears it: a previous generation does not bleed through', async () => {
		const out = join(await temp.dir(), 'dist');
		await mkdir(out, { recursive: true });
		await writeFile(join(out, 'stale.txt'), 'from a previous build');
		await layOut({
			target: 'studio',
			root: await temp.collection(),
			out,
			client: await stubClient()
		});

		expect(existsSync(join(out, 'stale.txt'))).toBe(false);
	});

	it('refuses before it deletes', async () => {
		const out = await temp.dir();
		await writeFile(join(out, 'keep.txt'), 'still here');
		const client = await stubClient();
		await rm(join(client, 'index.html'));

		await expect(
			layOut({ target: 'studio', root: await temp.collection(), out, client })
		).rejects.toThrow(/No client/);
		await expect(
			layOut({ target: 'studio', root: out, out, client: await stubClient() })
		).rejects.toThrow(/Refusing to build/);
		expect(existsSync(join(out, 'keep.txt'))).toBe(true);
	});

	it('refuses a quiver the packer refuses before it deletes, for every target', async () => {
		const root = await temp.collection();
		const out = join(await temp.dir(), 'dist');
		await layOut({ target: 'studio', root, out, client: await stubClient() });
		const before = await packed(out);
		await mkdir(join(root, 'quills', 'showcase', 'bad'), { recursive: true });
		await writeFile(join(root, 'quills', 'showcase', 'bad', 'Quill.yaml'), '');

		for (const target of TARGETS) {
			const client = CLIENTS[target] && (await stubClient());
			await expect(layOut({ target, root, out, client })).rejects.toThrow(
				/non-canonical version directory/
			);
		}
		expect(await packed(out)).toEqual(before);
		expect(existsSync(join(out, 'index.html'))).toBe(true);
		expect(existsSync(`${out}.quiver`)).toBe(false);
	});

	it('refuses an out that holds the quiver or the working directory, and allows one inside the quiver', () => {
		expect(() => assertSafeOut('/work/quiver', '/work')).toThrow(/the quiver/);
		expect(() => assertSafeOut('/work/quiver', '/work/quiver')).toThrow(/the quiver/);
		expect(() => assertSafeOut('/elsewhere', process.cwd())).toThrow(/the working directory/);
		expect(() => assertSafeOut('/elsewhere', join(process.cwd(), '..'))).toThrow(
			/the working directory/
		);
		expect(() => assertSafeOut('/work/quiver', '/work/quiver/dist')).not.toThrow();
	});

	it('refuses a client carrying a quiver of its own', async () => {
		// It would occupy the URL the laid one is served from.
		const dist = await stubClient();
		await mkdir(join(dist, 'quiver'), { recursive: true });
		expect(() => assertClient(dist)).toThrow(/shadow/);
	});
});

describe('the client this package carries', () => {
	// The one place the real client is the subject. `vite build` writes it beside the
	// compiled bin, which `npm run build` does and the gate runs before the suite.
	it('is built, and carries no quiver', async () => {
		expect(
			existsSync(join(STUDIO, 'index.html')),
			`no client at ${STUDIO}: run \`npm run build -w packages/quillkit\``
		).toBe(true);
		// Built, not the tree it is built from: source names `/main.ts`, and a build
		// rewrites it to the emitted bundle.
		expect(await readFile(join(STUDIO, 'index.html'), 'utf8')).not.toContain('/main.ts');
		expect(() => assertClient(STUDIO)).not.toThrow();
	});
});
