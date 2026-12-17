/**
 * The pages the package ships for an agent building a quill (`skill/` and the site pages under
 * `skill/reference/`) and the Claude Code plugin's skills: every `npx quillmark` command they
 * spell names a verb and a `docs` page this quillmark has.
 */

import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

describe('the commands the pages and the plugin spell', () => {
	const BIN = fileURLToPath(new URL('../dist/bin/quillmark.js', import.meta.url));
	const SKILLS = fileURLToPath(new URL('../../../plugins/quillmark/skills/', import.meta.url));

	/** Every `.md` page in `dir`, relative to this file. */
	const pagesIn = async (dir: string) => {
		const at = fileURLToPath(new URL(dir, import.meta.url));
		const files = (await readdir(at)).filter((f) => f.endsWith('.md'));
		return Promise.all(files.map((f) => readFile(join(at, f), 'utf8')));
	};

	const texts = async () => [
		...(await pagesIn('../skill/')),
		...(await pagesIn('../skill/reference/')),
		...(await Promise.all(
			(await readdir(SKILLS)).map((skill) => readFile(join(SKILLS, skill, 'SKILL.md'), 'utf8'))
		))
	];

	it('name `docs` pages this quillmark prints', async () => {
		const named = new Set(
			(await texts()).flatMap((text) =>
				[...text.matchAll(/npx quillmark(?:@[\w.]+)? docs ([\w-]+)/g)].map((m) => m[1]!)
			)
		);
		expect(named.size).toBeGreaterThan(0);
		for (const name of named)
			await expect(
				promisify(execFile)(process.execPath, [BIN, 'docs', name]),
				name
			).resolves.toMatchObject({ stdout: expect.stringMatching(/^#{1,3} /) });
	});

	it('name verbs this quillmark has', async () => {
		const spelled = new Set(
			(await texts()).flatMap((text) =>
				[...text.matchAll(/npx quillmark(?:@[\w.]+)? ([a-z]+)/g)].map((m) => m[1]!)
			)
		);
		expect(spelled.size).toBeGreaterThan(0);
		const { stdout } = await promisify(execFile)(process.execPath, [BIN, '--help']);
		for (const verb of spelled) expect(stdout, verb).toMatch(new RegExp(`^ {2}${verb}\\b`, 'm'));
	});
});
