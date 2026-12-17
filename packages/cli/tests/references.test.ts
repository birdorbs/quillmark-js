/**
 * The engine's reference pages under `skill/reference/`: copied from the quillmark release
 * quillmark pins, by `scripts/references.mjs`, and changed only where a terminal cannot use
 * the site's markup. `--check` compares the bytes against the release in CI; this holds the
 * pin and the shape offline.
 */

import { describe, it, expect } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, PAGES, pinnedTag, stamp, transform } from '../../../scripts/references.mjs';

const page = (body: string) =>
	`---\ntitle: "A Page"\ndescription: "Said elsewhere."\n---\n\n${body}`;

describe('the copied pages', () => {
	it('are the pages the script copies, each stamped with the pinned release', async () => {
		expect((await readdir(OUT)).sort()).toEqual(PAGES.map((name) => `${name}.md`).sort());
		for (const name of PAGES) {
			const lines = (await readFile(join(OUT, `${name}.md`), 'utf8')).split('\n');
			expect(lines[0], name).toMatch(/^# \S/);
			expect(lines[2], name).toBe(stamp(pinnedTag(), name));
		}
	});
});

describe('a page as the terminal prints it', () => {
	it('takes its title from the front matter and its stamp under it', () => {
		expect(transform(page('Body.\n'), 'typst-backend', 'v1.2.3')).toBe(
			`# A Page\n\n${stamp('v1.2.3', 'typst-backend')}\n\nBody.\n`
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
					`[a](${PAGES[0]}.md#x)`,
					'[b](editor-regions.md#print-with-ink)',
					'[c](../authoring/card-yaml.md)',
					'[d](../schemas/quill.schema.json)',
					'[e](../migrations/index.md)',
					'[f](https://typst.app/)',
					'[g](#here)'
				].join('\n')
			),
			'typst-backend',
			'v1.2.3'
		);
		expect(out).toContain(`[a](${PAGES[0]}.md#x)`);
		expect(out).toContain('[b](https://quillmark.dev/quills/editor-regions/#print-with-ink)');
		expect(out).toContain('[c](https://quillmark.dev/authoring/card-yaml/)');
		expect(out).toContain('[d](https://quillmark.dev/schemas/quill.schema.json)');
		expect(out).toContain(
			'[e](https://github.com/birdorbs/quillmark/blob/v1.2.3/docs/migrations/index.md)'
		);
		expect(out).toContain('[f](https://typst.app/)');
		expect(out).toContain('[g](#here)');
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
