/**
 * `adopt`, over a Typst Universe served from memory: the quill it lays is one the gate
 * passes, and it carries what the project reaches and nothing it does not.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDraft } from '@quillmark/quiver/node';
import { adopt } from '../src/quill/adopt.js';
import { gate } from './helpers/verbs.js';
import { layStarter } from '../src/quill/starter.js';
import { untar } from '../src/quill/tar.js';
import { scratch } from './helpers/collection.js';
import { tarball, universe, type Package } from './helpers/universe.js';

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
	it('lays a Universe template as a quill the gate passes, with the packages it reaches', async () => {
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
	});

	it('names and versions a quill laid at <name>/<x.y.z>/ after the path, and by --name over it', async () => {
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
	});

	it('adopts a local project where it stands, carrying only the Typst faces it sets text in', async () => {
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
	});

	it('tops up a quill run again, keeping its Quill.yaml and everything already in it', async () => {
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
	});

	it('writes nothing for a project that does not render', async () => {
		const cwd = await temp.dir();
		await writeFile(join(cwd, 'main.typ'), '#import "missing.typ": x\n');
		await expect(adopt({ source: 'main.typ', cwd, fetch: SERVED })).rejects.toThrow(
			/does not render/
		);
		expect(await readdir(cwd)).toEqual(['main.typ']);
	});
});

describe('untar', () => {
	it('refuses an archive that names a file outside itself', () => {
		expect(() => untar(tarball({ '../escaped.typ': 'x' }))).toThrow(/outside itself/);
	});
});
