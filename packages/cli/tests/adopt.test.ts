/**
 * `adopt`, over a Typst Universe served from memory: the quill it lays is one the gate
 * passes, and it carries what the project reaches and nothing it does not.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { mkdir, readFile, readdir, truncate, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDraft, readQuillTree } from '@quillmark/quiver/node';
import { adopt } from '../src/quill/adopt.js';
import { Usage } from '../src/quill/target.js';
import { gate } from './helpers/verbs.js';
import { layStarter } from '../src/quill/starter.js';
import { render } from '../src/render.js';
import { quillAtPath } from '../src/quill/target.js';
import { untar } from '../src/quill/tar.js';
import { fetchBytes } from '../src/quill/universe.js';
import { scratch } from './helpers/collection.js';
import { tarball, universe, type Package } from './helpers/universe.js';

const RENDER_MS = 120_000;

const temp = scratch('quillmark-adopt-');
afterEach(() => temp.cleanup());

const LETTER: Package = {
	name: 'plain-letter',
	version: '1.2.0',
	license: 'MIT',
	authors: ['Dwight Space <dwight@example.com>'],
	template: { path: 'template', entrypoint: 'main.typ' },
	files: {
		'lib.typ': '#import "@preview/rule-kit:0.3.0": rule\n#let letter(body) = { rule(); body }\n',
		'template/main.typ':
			'#import "@preview/plain-letter:1.2.0": letter\n#show: letter\nDear reader.\n'
	}
};
const RULE_KIT: Package = {
	name: 'rule-kit',
	version: '0.3.0',
	license: 'MIT',
	files: { 'lib.typ': '#let rule() = line(length: 100%)\n' }
};
const SERVED = universe([LETTER, { ...LETTER, version: '1.0.0' }, RULE_KIT]);

const families = async (quill: string): Promise<string> =>
	(await readdir(join(quill, 'assets/fonts'))).join(' ');

describe('adopt', () => {
	it(
		'lays a Universe template as a quill the gate passes, with the packages it reaches',
		async () => {
			const cwd = await temp.dir();
			await layStarter(cwd);
			const out = `quills/plain_letter/0.1.0`;
			const adopted = await adopt({ source: '@preview/plain-letter', out, cwd, fetch: SERVED });

			expect(adopted.source).toBe('@preview/plain-letter:1.2.0');
			expect(adopted.packages.map((p) => p.spec)).toEqual([
				'@preview/plain-letter:1.2.0',
				'@preview/rule-kit:0.3.0'
			]);
			expect(adopted.quill.path).toBe(out);
			expect(isDraft(adopted.quill.version)).toBe(false);
			const yaml = await readFile(join(cwd, out, 'Quill.yaml'), 'utf8');
			expect(yaml).toContain('author: "Dwight Space"');
			expect(yaml).toContain(`license: "${LETTER.license}"`);

			const { fail, said } = await gate(cwd, { strict: true });
			expect(fail, said.join('\n')).toBe(0);
		},
		RENDER_MS
	);

	it(
		'lays a Universe template named with no directory in a new one named after the quill',
		async () => {
			const cwd = await temp.dir();
			const adopted = await adopt({ source: '@preview/plain-letter', cwd, fetch: SERVED });
			expect(adopted.quill.path).toBe('plain_letter');
			for (const file of ['Quill.yaml', 'main.typ'])
				expect(existsSync(join(cwd, 'plain_letter', file))).toBe(true);
			await expect(adopt({ source: '@preview/plain-letter', cwd, fetch: SERVED })).rejects.toThrow(
				/not empty/
			);
		},
		RENDER_MS
	);

	it(
		'names and versions a quill laid at <name>/<x.y.z>/ after the path, and by --name over it',
		async () => {
			const cwd = await temp.dir();
			const lay = async (out: string, name?: string) =>
				(await adopt({ source: '@preview/plain-letter', out, name, cwd, fetch: SERVED })).quill;
			expect(await lay('quills/cv/0.3.0')).toMatchObject({ name: 'cv', version: '0.3.0' });
			expect(await lay('quills/note/0.3.0', 'mine')).toMatchObject({
				name: 'mine',
				version: '0.3.0'
			});
			const yaml = await readFile(join(cwd, 'quills/cv/0.3.0/Quill.yaml'), 'utf8');
			expect(yaml).toMatch(/^ {2}name: "cv"\n {2}version: 0\.3\.0$/m);
		},
		RENDER_MS
	);

	it(
		'lays every source at the version directory quills/<name> lacks, which the folder gates',
		async () => {
			const cwd = await temp.dir();
			await mkdir(join(cwd, 'paper'));
			await writeFile(join(cwd, 'paper/main.typ'), 'Plain words.\n');
			const { quill } = await adopt({
				source: '@preview/plain-letter',
				out: 'quills/letter',
				cwd,
				fetch: SERVED
			});
			expect(quill).toMatchObject({ name: 'letter', path: join('quills/letter', quill.version) });
			await adopt({ source: 'paper/main.typ', out: 'quills/paper', cwd, fetch: SERVED });
			await adopt({
				source: '@preview/plain-letter',
				cwd: join(cwd, 'quills'),
				fetch: SERVED
			});

			const { fail, said } = await gate(cwd, { strict: true });
			expect(fail, said.join('\n')).toBe(0);
			expect((await readdir(join(cwd, 'quills'))).sort()).toEqual([
				'letter',
				'paper',
				'plain_letter'
			]);
		},
		RENDER_MS
	);

	it(
		'copies a quill to quills/<name> under the version its Quill.yaml declares',
		async () => {
			const cwd = await temp.dir();
			const from = await adopt({
				source: '@preview/plain-letter',
				out: 'letter/0.3.0',
				cwd,
				fetch: SERVED
			});
			const { quill } = await adopt({
				source: from.quill.path,
				out: 'quills/letter',
				cwd,
				fetch: SERVED
			});
			expect(quill.path).toBe(join('quills/letter', from.quill.version));
		},
		RENDER_MS
	);

	it(
		'names a project standing at <Name>/<x.y.z>/ after its folder in snake_case, and refuses that folder as an -o',
		async () => {
			const cwd = await temp.dir();
			await mkdir(join(cwd, 'My-Thesis/1.2.0'), { recursive: true });
			await writeFile(join(cwd, 'My-Thesis/1.2.0/main.typ'), 'Plain words.\n');
			const laid = adopt({
				source: '@preview/plain-letter',
				out: 'My-Letter/1.2.0',
				cwd,
				fetch: SERVED
			});
			await expect(laid).rejects.toThrow(Usage);
			await expect(laid).rejects.toThrow(/my_letter.*--name/);
			const { quill } = await adopt({
				source: 'main.typ',
				cwd: join(cwd, 'My-Thesis/1.2.0'),
				fetch: SERVED
			});
			expect(quill).toMatchObject({ name: 'my_thesis', version: '1.2.0', path: '.' });
		},
		RENDER_MS
	);

	it(
		'adopts a local project where it stands, carrying only the Typst faces it sets text in',
		async () => {
			const cwd = await temp.dir();
			const prose = join(cwd, 'prose');
			const maths = join(cwd, 'maths');
			for (const dir of [prose, maths]) await mkdir(dir);
			await writeFile(join(prose, 'main.typ'), 'Plain words.\n');
			await writeFile(join(maths, 'main.typ'), 'Words and $ x^2 $.\n');

			await adopt({ source: 'prose/main.typ', cwd, fetch: SERVED });
			const adopted = await adopt({ source: 'maths/main.typ', cwd, fetch: SERVED });

			expect(adopted.quill.name).toBe('maths');
			expect(await readFile(join(maths, 'main.typ'), 'utf8')).toBe('Words and $ x^2 $.\n');
			expect(await families(prose)).toContain('LibertinusSerif');
			expect(await families(prose)).not.toContain('NewCMMath');
			expect(await families(maths)).toContain('NewCMMath');
		},
		RENDER_MS
	);

	it(
		'tops up a quill run again, keeping its Quill.yaml and everything already in it',
		async () => {
			const cwd = await temp.dir();
			await writeFile(join(cwd, 'main.typ'), 'Plain words.\n');
			await adopt({ source: 'main.typ', cwd, fetch: SERVED });

			const yaml = (await readFile(join(cwd, 'Quill.yaml'), 'utf8')).replace(
				/description: .*/,
				'description: "Mine now."'
			);
			await writeFile(join(cwd, 'Quill.yaml'), yaml);
			const own = join(cwd, 'packages', 'own-kit-1.0.0');
			await mkdir(own, { recursive: true });
			await writeFile(
				join(own, 'typst.toml'),
				'[package]\nnamespace = "local"\nname = "own-kit"\nversion = "1.0.0"\nentrypoint = "lib.typ"\n'
			);
			await writeFile(join(own, 'lib.typ'), '#let mine = [Mine.]\n');
			await writeFile(join(cwd, 'assets', 'fonts', 'Mine.otf'), 'not a font');
			await writeFile(
				join(cwd, 'main.typ'),
				'#import "@preview/rule-kit:0.3.0": rule\n#import "@local/own-kit:1.0.0": mine\n#rule()\nPlain words. #mine\n'
			);

			const asked: string[] = [];
			const counted: typeof SERVED = (url) => (asked.push(url), SERVED(url));
			const again = await adopt({ cwd: join(cwd, 'assets'), fetch: counted });
			expect(again.quill.path).toBe('..');
			expect(again.packages.map((p) => p.spec)).toEqual(['@preview/rule-kit:0.3.0']);
			expect(again.files.map((f) => f.split('/').slice(1, 3).join('/'))).toEqual([
				'packages/rule-kit-0.3.0',
				'packages/rule-kit-0.3.0'
			]);
			expect(await readFile(join(cwd, 'Quill.yaml'), 'utf8')).toBe(yaml);
			expect(await readFile(join(own, 'lib.typ'), 'utf8')).toBe('#let mine = [Mine.]\n');
			expect(await families(cwd)).toContain('Mine.otf');

			asked.length = 0;
			const settled = await adopt({ source: 'main.typ', cwd, fetch: counted });
			expect(settled.files).toEqual([]);
			expect(asked).toEqual([]);
		},
		RENDER_MS
	);

	it(
		'holds a run on an adopted quill to its own plate and name',
		async () => {
			const cwd = await temp.dir();
			await writeFile(join(cwd, 'main.typ'), 'Plain words.\n');
			await writeFile(join(cwd, 'other.typ'), 'Other words.\n');
			await adopt({ source: 'main.typ', cwd, fetch: SERVED });
			await expect(adopt({ source: 'other.typ', cwd, fetch: SERVED })).rejects.toThrow(
				/names main\.typ as the plate, not other\.typ/
			);
			await expect(adopt({ name: 'renamed', cwd, fetch: SERVED })).rejects.toThrow(
				/named "\w+" by its Quill\.yaml/
			);
		},
		RENDER_MS
	);

	it(
		'writes no quill.exclude of its own, so a PDF beside the plate is part of the quill',
		async () => {
			const cwd = await temp.dir();
			await writeFile(join(cwd, 'main.typ'), 'Plain words.\n');
			await writeFile(join(cwd, 'paper.pdf'), 'a compiled copy');

			await adopt({ source: 'main.typ', cwd, fetch: SERVED });
			expect(await readFile(join(cwd, 'Quill.yaml'), 'utf8')).not.toContain('exclude');
			expect([...(await readQuillTree(cwd)).keys()]).toContain('paper.pdf');
		},
		RENDER_MS
	);

	it(
		'refuses a file too large for a quill by name, saying to move it out',
		async () => {
			const cwd = await temp.dir();
			await writeFile(join(cwd, 'main.typ'), 'Plain words.\n');
			await writeFile(join(cwd, 'talk.mp4'), '');
			await truncate(join(cwd, 'talk.mp4'), 600 * 1024 * 1024);

			const refused = await adopt({ source: 'main.typ', cwd, fetch: SERVED }).catch(
				(err: Error) => err
			);
			expect(refused).toBeInstanceOf(Usage);
			expect((refused as Error).message).toMatch(/^talk\.mp4 is 600 MiB.*move talk\.mp4 out/);
			expect(existsSync(join(cwd, 'Quill.yaml'))).toBe(false);
		},
		RENDER_MS
	);

	it(
		"refuses a --name other than an adopted quill's as a usage error",
		async () => {
			const cwd = await temp.dir();
			await writeFile(join(cwd, 'main.typ'), 'Plain words.\n');
			await adopt({ source: 'main.typ', name: 'paper', cwd, fetch: SERVED });

			const refused = await adopt({ name: 'other', cwd, fetch: SERVED }).catch((err: Error) => err);
			expect(refused).toBeInstanceOf(Usage);
		},
		RENDER_MS
	);

	it('refuses a project holding packages/ and no Quill.yaml', async () => {
		const cwd = await temp.dir();
		await writeFile(join(cwd, 'main.typ'), 'Plain words.\n');
		await mkdir(join(cwd, 'packages'));
		await expect(adopt({ source: 'main.typ', cwd, fetch: SERVED })).rejects.toThrow(
			/holds packages\/ and no Quill\.yaml/
		);
		await expect(adopt({ cwd, fetch: SERVED })).rejects.toThrow(/`npx quillmark adopt main\.typ`/);
		expect(existsSync(join(cwd, 'Quill.yaml'))).toBe(false);
	});

	it(
		'carries the TeX Gyre families a template names',
		async () => {
			const cwd = await temp.dir();
			await writeFile(
				join(cwd, 'main.typ'),
				'#set text(font: "TeX Gyre Termes")\n#show raw: set text(font: "TeX Gyre Cursor")\nWords and `code`.\n'
			);
			const adopted = await adopt({ source: 'main.typ', cwd, fetch: SERVED });
			expect(await families(cwd)).toContain('texgyretermes');
			expect(await families(cwd)).toContain('texgyrecursor');
			expect(adopted.warnings.map((w) => w.message).join('\n')).not.toMatch(/unknown font family/);
		},
		RENDER_MS
	);

	it(
		'carries New Computer Modern as a face the Word file embeds',
		async () => {
			const cwd = await temp.dir();
			await writeFile(
				join(cwd, 'main.typ'),
				'#set text(font: "New Computer Modern")\nWords, *bold* and _italic_.\n'
			);
			await adopt({ source: 'main.typ', cwd, fetch: SERVED });
			const { diagnostics } = await render({
				quill: quillAtPath('.', cwd),
				blank: false,
				out: 'main.docx',
				fonts: [],
				cwd
			});
			expect(diagnostics.map((d) => d.code)).not.toContain('docx::font_not_embedded');
		},
		RENDER_MS
	);

	it(
		'writes nothing for a project that does not render',
		async () => {
			const cwd = await temp.dir();
			await writeFile(join(cwd, 'main.typ'), '#import "missing.typ": x\n');
			await expect(adopt({ source: 'main.typ', cwd, fetch: SERVED })).rejects.toThrow(
				/does not render/
			);
			expect(await readdir(cwd)).toEqual(['main.typ']);
		},
		RENDER_MS
	);

	it(
		'says to move up a main file that reads above its own directory',
		async () => {
			const cwd = await temp.dir();
			await mkdir(join(cwd, 'src'));
			await writeFile(join(cwd, 'lib.typ'), '#let t = [Title]\n');
			await writeFile(join(cwd, 'src', 'main.typ'), '#import "../lib.typ": t\n#t\n');
			await expect(adopt({ source: 'src/main.typ', cwd, fetch: SERVED })).rejects.toThrow(
				/the quill is src, the main file's directory: move main\.typ up/
			);
			expect(await readdir(join(cwd, 'src'))).toEqual(['main.typ']);
		},
		RENDER_MS
	);

	it(
		'tops up a quill whose plate reads its data through the helper',
		async () => {
			const cwd = await temp.dir();
			await layStarter(cwd);
			await writeFile(
				join(cwd, 'plate.typ'),
				`${await readFile(join(cwd, 'plate.typ'), 'utf8')}\n#import "@preview/rule-kit:0.3.0": *\n`
			);
			const topped = await adopt({ cwd, fetch: SERVED });
			expect(topped.packages.length).toBeGreaterThan(0);
		},
		RENDER_MS
	);

	it('refuses a library and a workspace export', async () => {
		const cwd = await temp.dir();
		await expect(
			adopt({ source: '@preview/rule-kit', out: 'x', cwd, fetch: SERVED })
		).rejects.toThrow(/is a library/);
		await writeFile(join(cwd, 'main.typ'), '#import "@local/quillmark-helper:0.1.0": data\n');
		await expect(adopt({ source: 'main.typ', cwd, fetch: SERVED })).rejects.toThrow(
			/workspace export/
		);
		expect(existsSync(join(cwd, 'Quill.yaml'))).toBe(false);
	});
});

describe('fetchBytes', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it('names NODE_USE_ENV_PROXY where HTTPS_PROXY is set and the fetch fails, and not once it is set', async () => {
		vi.stubGlobal('fetch', () => Promise.reject(new TypeError('fetch failed')));
		vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:3128');
		vi.stubEnv('NODE_USE_ENV_PROXY', '');
		await expect(fetchBytes('https://packages.typst.org/x')).rejects.toThrow(
			/HTTPS_PROXY is set, .*NODE_USE_ENV_PROXY=1/
		);
		vi.stubEnv('NODE_USE_ENV_PROXY', '1');
		await expect(fetchBytes('https://packages.typst.org/x')).rejects.toThrow(
			/^could not reach https:\/\/packages\.typst\.org\/x$/
		);
	});
});

describe('untar', () => {
	it('refuses an archive that names a file outside itself', () => {
		expect(() => untar(tarball({ '../escaped.typ': 'x' }))).toThrow(/outside itself/);
	});
});
