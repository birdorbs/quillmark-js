/**
 * quillmark.dev's pages under `skill/reference/`: copied from one commit of quillmark's `main`
 * by `scripts/references.mjs`, and changed only where a terminal cannot use the site's markup.
 * `--check` compares the bytes against that commit in CI; this holds the shape offline.
 */

import { describe, it, expect } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, PAGES, stamp, stampedCommit, transform } from '../../../scripts/references.mjs';

const page = (body: string) =>
	`---\ntitle: "A Page"\ndescription: "Said elsewhere."\n---\n\n${body}`;

describe('the copied pages', () => {
	it('are the pages the script copies, each stamped with one commit', async () => {
		const names = Object.keys(PAGES);
		expect((await readdir(OUT)).sort()).toEqual(names.map((name) => `${name}.md`).sort());
		const commit = stampedCommit();
		for (const name of names) {
			const lines = (await readFile(join(OUT, `${name}.md`), 'utf8')).split('\n');
			expect(lines[0], name).toMatch(/^# \S/);
			expect(lines[2], name).toBe(stamp(commit, name));
		}
	});
});

describe('a page as the terminal prints it', () => {
	it('takes its title from the front matter, its stamp under it, then its description', () => {
		expect(transform(page('Body.\n'), 'typst-backend', 'v1.2.3')).toBe(
			`# A Page\n\n${stamp('v1.2.3', 'typst-backend')}\n\n> Said elsewhere.\n\nBody.\n`
		);
	});

	it('turns an aside into a bold lead', () => {
		const out = transform(
			page(':::caution[Static forms only]\nNo continuation page.\n:::\n\n:::note\nA note.\n:::\n'),
			'acroform-backend',
			'v1.2.3'
		);
		expect(out).toContain('\n**Static forms only.** No continuation page.\n');
		expect(out).toContain('\n**Note.** A note.\n');
		expect(out).not.toContain(':::');
	});

	it('keeps a link to a copied page relative and sends any other to the site', () => {
		const out = transform(
			page(
				[
					'[a](quill-yaml-reference.md#x)',
					'[b](claude-code.md#from-a-typst-template)',
					'[c](../integration/llm.md)',
					'[h](../app/deploy.mdx#a-server)',
					'[d](../schemas/quill.schema.json)',
					'[e](../migrations/index.md)',
					'[f](https://typst.app/)',
					'[g](#here)'
				].join('\n')
			),
			'typst-backend',
			'v1.2.3'
		);
		expect(out).toContain('[a](quill-yaml-reference.md#x)');
		expect(out).toContain('[b](https://quillmark.dev/quills/claude-code/#from-a-typst-template)');
		expect(out).toContain('[c](https://quillmark.dev/integration/llm/)');
		expect(out).toContain('[h](app-deploy.md#a-server)');
		expect(out).toContain('[d](https://quillmark.dev/schemas/quill.schema.json)');
		expect(out).toContain(
			'[e](https://github.com/birdorbs/quillmark/blob/v1.2.3/docs/migrations/index.md)'
		);
		expect(out).toContain('[f](https://typst.app/)');
		expect(out).toContain('[g](#here)');
	});

	it('turns a tab into a bold label and refuses any other component', () => {
		const tabs = [
			"import { Tabs, TabItem } from '@astrojs/starlight/components';",
			'',
			'<Tabs>',
			'<TabItem label="Netlify">',
			'',
			'Commit it.',
			'',
			'</TabItem>',
			'</Tabs>'
		].join('\n');
		const out = transform(page(tabs), 'app-deploy', 'v1.2.3');
		expect(out).toContain('\n**Netlify**\n\nCommit it.\n');
		expect(out).not.toMatch(/import|<\/?Tab/);
		expect(() => transform(page('<LiveQuill />\n'), 'app', 'v1.2.3')).toThrow(/component/);
	});

	it('leaves code as it is', () => {
		const code =
			'```md\n[x](editor-regions.md)\n:::note\n```\n\nInline `![a](square.png)` stays.\n';
		expect(transform(page(code), 'typst-backend', 'v1.2.3')).toContain(code);
	});

	it('refuses a page with no front matter', () => {
		expect(() => transform('# Bare\n', 'typst-backend', 'v1.2.3')).toThrow(/front matter/);
	});
});
