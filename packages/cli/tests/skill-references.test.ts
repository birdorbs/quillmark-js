/**
 * The pages the package ships for an agent building a quill (`skill/` and the site pages under
 * `skill/reference/`) and the Claude Code plugin's skills: every `npx quillmark` command they
 * spell names a verb and a `docs` page this quillmark has.
 */

import { describe, it, expect } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quillmark } from './helpers/bin.js';

describe('the commands the pages and the plugin spell', () => {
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
		const { stdout } = await quillmark(['docs'], SKILLS);
		const listed = [...stdout.matchAll(/^ {2}(\S+) /gm)].map((m) => m[1]);
		for (const name of named) expect(listed).toContain(name);
	});

	it('name verbs this quillmark has', async () => {
		const spelled = new Set(
			(await texts()).flatMap((text) =>
				[...text.matchAll(/npx quillmark(?:@[\w.]+)? ([a-z]+)/g)].map((m) => m[1]!)
			)
		);
		expect(spelled.size).toBeGreaterThan(0);
		const { stdout } = await quillmark(['--help'], SKILLS);
		for (const verb of spelled) expect(stdout, verb).toMatch(new RegExp(`^ {2}${verb}\\b`, 'm'));
	});
});
