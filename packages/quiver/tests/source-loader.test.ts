import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, rename, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { scanSourceQuiver, readQuillTree } from '../src/source-loader.js';
import { scratch } from './helpers/scratch.js';
import { SAMPLE_FIXTURE } from './helpers/fixtures.js';

const temp = scratch('quiver-source-');
afterEach(() => temp.cleanup());

async function buildMinimalQuiver(
	root: string,
	opts: {
		quills?: Array<{ name: string; version: string; hasQuillYaml?: boolean }>;
		noQuillsDir?: boolean;
	} = {}
): Promise<void> {
	await mkdir(root, { recursive: true });

	if (!opts.noQuillsDir) {
		const quillsDir = join(root, 'quills');
		await mkdir(quillsDir, { recursive: true });

		for (const { name, version, hasQuillYaml = true } of opts.quills ?? []) {
			const versionDir = join(quillsDir, name, version);
			await mkdir(versionDir, { recursive: true });
			if (hasQuillYaml) {
				await writeFile(join(versionDir, 'Quill.yaml'), `name: ${name}\n`);
			}
			await writeFile(join(versionDir, 'template.typ'), '// content\n');
		}
	}
}

describe('scanSourceQuiver', () => {
	it('scans sample fixture: catalog has memo with [1.1.0, 1.0.0] descending', async () => {
		const catalog = await scanSourceQuiver(SAMPLE_FIXTURE);
		expect(catalog.get('memo')).toEqual(['1.1.0', '1.0.0']);
	});

	it("throws quiver_invalid for non-canonical version dir '1.0' (missing patch)", async () => {
		const root = await temp.dir();
		await buildMinimalQuiver(root, {
			quills: [{ name: 'myquill', version: '1.0' }]
		});

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid' })
		);
	});

	// --- Missing Quill.yaml ---

	it('throws quiver_invalid when Quill.yaml is missing in a version dir', async () => {
		const root = await temp.dir();
		await buildMinimalQuiver(root, {
			quills: [{ name: 'myquill', version: '1.0.0', hasQuillYaml: false }]
		});

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid' })
		);
	});

	// --- Missing quills/ directory ---

	it('returns an empty catalog when quills/ is empty', async () => {
		const root = await temp.dir();
		await buildMinimalQuiver(root);

		const catalog = await scanSourceQuiver(root);
		expect(catalog.size).toBe(0);
	});

	it('throws transport_error when quills/ is absent', async () => {
		// The path does not point to a quiver at all, which is a missing-path condition
		// rather than a structural violation within one. Contrast: a missing Quill.yaml
		// inside a version dir is quiver_invalid.
		const root = await temp.dir();
		await buildMinimalQuiver(root, { noQuillsDir: true });
		await writeFile(join(root, 'Quiver.yaml'), 'name: test\n');

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({
				code: 'transport_error',
				message: expect.stringContaining('quills/')
			})
		);
	});
});

describe('the quill-name charset', () => {
	it('admits the quill-name rule', async () => {
		const root = await temp.dir();
		await buildMinimalQuiver(root, { quills: [{ name: 'my_quill2', version: '1.0.0' }] });

		const catalog = await scanSourceQuiver(root);
		expect([...catalog.keys()]).toEqual(['my_quill2']);
	});

	it.each(['My-Memo', 'my quill', 'my.quill'])(
		'refuses the name %s, naming its directory',
		async (name) => {
			const root = await temp.dir();
			await buildMinimalQuiver(root, { quills: [{ name, version: '1.0.0' }] });

			await expect(scanSourceQuiver(root)).rejects.toThrow(
				expect.objectContaining({
					code: 'quiver_invalid',
					message: expect.stringContaining(`directory "${name}"`)
				})
			);
		}
	);

	it('ignores a stray directory holding no quill, whatever its name', async () => {
		// The row is what has to be addressable; a `.cache` beside the quills is not one.
		const root = await temp.dir();
		await buildMinimalQuiver(root, { quills: [{ name: 'memo', version: '1.0.0' }] });
		await mkdir(join(root, 'quills', '.cache'), { recursive: true });

		const catalog = await scanSourceQuiver(root);
		expect([...catalog.keys()]).toEqual(['memo']);
	});
});

describe('readQuillTree', () => {
	it('reads nested files with forward-slash POSIX paths', async () => {
		const root = await temp.dir();
		await mkdir(join(root, 'subdir'), { recursive: true });
		await writeFile(join(root, 'Quill.yaml'), 'name: x\n');
		await writeFile(join(root, 'subdir', 'asset.svg'), '<svg/>');

		const tree = await readQuillTree(root);
		expect(tree.has('subdir/asset.svg')).toBe(true);
		expect(tree.has('Quill.yaml')).toBe(true);
	});

	it("leaves out what Quillmark's directory loader does", async () => {
		const root = await temp.dir();
		await writeFile(join(root, 'Quill.yaml'), 'name: x\n');
		for (const dir of ['.git', 'target', 'node_modules', 'out', 'assets/target'])
			await mkdir(join(root, dir), { recursive: true });
		for (const file of [
			'.git/HEAD',
			'target/x',
			'node_modules/x',
			'out/paper.pdf',
			'assets/target/x',
			'assets/.gitignore'
		])
			await writeFile(join(root, file), 'x');

		expect([...(await readQuillTree(root)).keys()].sort()).toEqual([
			'Quill.yaml',
			'assets/target/x'
		]);
	});

	it('refuses a file over the bundle budget by name, before reading it', async () => {
		const root = await temp.dir();
		await writeFile(join(root, 'Quill.yaml'), 'name: x\n');
		await mkdir(join(root, 'media'));
		// Sparse: the walk must refuse it from its size, never reading 600 MiB.
		await writeFile(join(root, 'media', 'clip.mp4'), '');
		await truncate(join(root, 'media', 'clip.mp4'), 600 * 1024 * 1024);

		await expect(readQuillTree(root)).rejects.toThrow(
			expect.objectContaining({
				code: 'quiver_invalid',
				message: expect.stringContaining('"media/clip.mp4"')
			})
		);
	});

	it('leaves out what quill.exclude lists, never reading it', async () => {
		const root = await temp.dir();
		await writeFile(join(root, 'Quill.yaml'), 'quill:\n  exclude: ["*.mp4", "drafts/"]\n');
		await writeFile(join(root, 'plate.typ'), 'x');
		await mkdir(join(root, 'drafts'));
		await writeFile(join(root, 'drafts', 'old.typ'), 'x');
		await writeFile(join(root, 'clip.mp4'), '');
		await truncate(join(root, 'clip.mp4'), 600 * 1024 * 1024);

		expect([...(await readQuillTree(root)).keys()].sort()).toEqual(['Quill.yaml', 'plate.typ']);
	});

	it('throws transport_error when directory does not exist', async () => {
		await expect(readQuillTree('/nonexistent/path/quill')).rejects.toThrow(
			expect.objectContaining({ code: 'transport_error' })
		);
	});
});

describe('the symlink refusal', () => {
	/** A quiver holding one quill, plus `secret.txt` beside the root for a link to reach. */
	async function quiverWithOutsideFile(): Promise<{ root: string; secret: string }> {
		const base = await temp.dir();
		const root = join(base, 'quiver');
		await buildMinimalQuiver(root, { quills: [{ name: 'memo', version: '1.0.0' }] });
		const secret = join(base, 'secret.txt');
		await writeFile(secret, 'SECRET\n');
		return { root, secret };
	}

	it('passes over a link in the tree rather than reading what it points at', async () => {
		// Followed, the target is quill content: the backend can typeset it and
		// `build` packs it into the published artifact.
		const { root, secret } = await quiverWithOutsideFile();
		const quillDir = join(root, 'quills', 'memo', '1.0.0');
		await symlink(secret, join(quillDir, 'stolen.txt'));
		await symlink(dirname(secret), join(quillDir, 'linked'));

		const tree = await readQuillTree(quillDir);
		expect(tree.has('stolen.txt')).toBe(false);
		expect([...tree.keys()].some((path) => path.startsWith('linked/'))).toBe(false);
	});

	it('refuses a linked quill directory at the scan', async () => {
		const { root } = await quiverWithOutsideFile();
		await symlink(join(root, 'quills', 'memo'), join(root, 'quills', 'alias'));

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid' })
		);
	});

	it('refuses a linked version directory at the scan', async () => {
		const { root } = await quiverWithOutsideFile();
		const memo = join(root, 'quills', 'memo');
		await symlink(join(memo, '1.0.0'), join(memo, '2.0.0'));

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid' })
		);
	});

	it('refuses a linked quills/, which is what says the path is a quiver at all', async () => {
		// Followed, the quiver's whole catalog comes from a tree it does not hold.
		const { root } = await quiverWithOutsideFile();
		const outside = join(root, '..', 'elsewhere');
		await rename(join(root, 'quills'), outside);
		await symlink(outside, join(root, 'quills'));

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid' })
		);
	});

	it('refuses a linked Quill.yaml sentinel at the rung that reads it', async () => {
		// `readQuillTree` refuses it too, but from `build`/`getQuill` and naming a
		// different rung than the one that let it through.
		const { root, secret } = await quiverWithOutsideFile();
		const sentinel = join(root, 'quills', 'memo', '1.0.0', 'Quill.yaml');
		await rm(sentinel);
		await symlink(secret, sentinel);

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid' })
		);
	});
});

describe('a quill sits where its Quill.yaml says', () => {
	async function seat(root: string, dir: string, ver: string, quillYaml: string) {
		await buildMinimalQuiver(root);
		const versionDir = join(root, 'quills', dir, ver);
		await mkdir(versionDir, { recursive: true });
		await writeFile(join(versionDir, 'Quill.yaml'), quillYaml);
	}

	it('admits a quill whose name and version match its path', async () => {
		const root = await temp.dir();
		await seat(root, 'memo', '1.2.0', 'quill:\n  name: memo\n  version: "1.2.0"\n');

		const catalog = await scanSourceQuiver(root);
		expect(catalog.get('memo')).toEqual(['1.2.0']);
	});

	it('refuses a two-segment quill.version, even under its x.y.0 directory', async () => {
		const root = await temp.dir();
		await seat(root, 'memo', '1.2.0', 'quill:\n  name: memo\n  version: "1.2"\n');

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({
				code: 'quiver_invalid',
				message: expect.stringContaining('"1.2"')
			})
		);
	});

	it('refuses a quill.name that disagrees with its directory', async () => {
		const root = await temp.dir();
		await seat(root, 'memo', '1.0.0', 'quill:\n  name: letter\n  version: "1.0.0"\n');

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({
				code: 'quiver_invalid',
				message: expect.stringMatching(/"letter"/)
			})
		);
	});

	it('reads an unquoted quill.version as written', async () => {
		const root = await temp.dir();
		await seat(root, 'memo', '1.0.0', 'quill:\n  name: memo\n  version: 1.2\n');

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid', message: expect.stringMatching(/"1.2"/) })
		);
	});

	it('refuses a quill.version that disagrees with its directory', async () => {
		const root = await temp.dir();
		await seat(root, 'memo', '1.1.0', 'quill:\n  name: memo\n  version: "1.0.0"\n');

		await expect(scanSourceQuiver(root)).rejects.toThrow(
			expect.objectContaining({ code: 'quiver_invalid', message: expect.stringMatching(/"1.0.0"/) })
		);
	});
});
