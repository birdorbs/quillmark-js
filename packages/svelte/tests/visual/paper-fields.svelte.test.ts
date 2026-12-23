// @vitest-environment jsdom
// A paper's fields past its body: an array of `richtext` rows, each holding its equations and its
// references through an edit, a split and a join, and a `bibliography`, whose lines a one-line
// input would join.
import { describe, it, expect, afterEach } from 'vitest';
import { tick } from 'svelte';
import type { Content, Document } from '@quillmark/wasm';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import { field, mountEditor, press, settle, type, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const probe = () =>
	quillFromYaml(`quill:
  name: paper_fields
  version: 1.0.0
  backend: typst
  description: Index terms and a bibliography.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      terms:
        type: array
        items:
          type: richtext
      sources:
        type: bibliography
`);

function load(...terms: string[]): Document {
	const doc = core.Document.parse(['~~~', '$quill: paper_fields@1.0.0', '~~~', ''].join('\n'));
	doc.unchecked.storeField('terms', terms);
	return doc;
}

const stored = (doc: Document): string[] =>
	(doc.getStored('terms') as (Content | string)[]).map((row) =>
		typeof row === 'string' ? row : (core.exportMarkdown(row) as string).trim()
	);

const rows = (target: HTMLElement): HTMLElement[] => [
	...field(target, 'Terms').querySelectorAll<HTMLElement>('.ProseMirror')
];

describe('a richtext row', () => {
	it('joins the row under it with both rows’ equations', async () => {
		const doc = load('One $a$', 'Two $b$ [@smith]');
		const { target } = mountEditor(probe(), doc);
		press(rows(target)[1]!, 'Backspace');
		await tick();
		expect(stored(doc)).toEqual(['One $a$Two $b$ [@smith]']);
		expect(rows(target)[0]!.querySelectorAll('[data-qm-island]').length).toBe(3);
	});
});

it('a row’s citation draws by the bibliography, as the reader edits it', async () => {
	const { target } = mountEditor(probe(), load('Two [@roe]'));
	const drawn = () => rows(target)[0]!.querySelector('[data-qm-island="ref"]')!.textContent;
	expect(drawn()).toBe('[@roe]');
	const box = field(target, 'Sources').querySelector('textarea')!;
	type(box as unknown as HTMLInputElement, '@book{roe, author = {Roe, Ann}, year = 2020}');
	await tick();
	expect(drawn()).toBe('[Roe, 2020]');
});

describe('a bibliography', () => {
	it('keeps the lines typed into it', () => {
		const doc = load('One');
		const { target } = mountEditor(probe(), doc);
		const box = field(target, 'Sources').querySelector('textarea')!;
		const bib = '@book{roe,\n  title = {On Lines}\n}';
		type(box as unknown as HTMLInputElement, bib);
		expect(doc.getStored('sources')).toBe(bib);
	});

	const files = (...held: [string, string][]) =>
		held.map(([name, text]) =>
			Object.assign(new File([text], name), { text: () => Promise.resolve(text) })
		);
	const ROE = '@book{roe,\n  title = {On Lines}\n}';
	const DOE = '@misc{doe, title = {Two}}';

	it('adds a chosen file after what it holds', async () => {
		const doc = load('One');
		const { target } = mountEditor(probe(), doc);
		const scope = field(target, 'Sources');
		const box = scope.querySelector('textarea')!;
		expect(box.placeholder).toBe(S.bibliographyGhost);
		type(box as unknown as HTMLInputElement, ROE);
		const input = scope.querySelector<HTMLInputElement>('input[type="file"]')!;
		Object.defineProperty(input, 'files', { value: files(['b.bib', DOE], ['no.txt', 'no']) });
		input.dispatchEvent(new Event('change', { bubbles: true }));
		await settle();
		expect(doc.getStored('sources')).toBe(`${ROE}\n\n${DOE}\n`);
	});

	it('takes a dropped `.bib`, which the editor around it refuses', async () => {
		const doc = load('One');
		const { target } = mountEditor(probe(), doc);
		const box = field(target, 'Sources').querySelector('textarea')!;
		const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), {
			dataTransfer: { types: ['Files'], files: files(['b.bib', DOE]), dropEffect: 'copy' }
		});
		box.dispatchEvent(drop);
		await settle();
		expect(drop.defaultPrevented).toBe(true);
		expect(doc.getStored('sources')).toBe(`${DOE}\n`);
	});

	it('draws the engine’s warning about its text under itself', () => {
		const { target } = mountEditor(probe(), load('One'), {
			diagnostics: [
				{
					severity: 'warning',
					code: 'bibliography::invalid',
					message: 'Dropped one entry',
					path: 'main.sources'
				}
			]
		});
		const scope = field(target, 'Sources');
		const list = scope.querySelector('.qm-diag-list')!;
		expect(list.textContent).toContain('Dropped one entry');
		const box = scope.querySelector('textarea')!;
		expect(box.getAttribute('aria-describedby')?.split(' ')).toContain(list.id);
		expect(box.hasAttribute('aria-invalid')).toBe(false);
		expect(box.hasAttribute('aria-errormessage')).toBe(false);
	});
});
