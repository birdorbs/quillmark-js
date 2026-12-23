// @vitest-environment jsdom
// A paper's fields past its body: an array of `richtext` rows, each holding its equations and its
// references through an edit, a split and a join, and a `bibliography`, whose lines a one-line
// input would join.
import { describe, it, expect, afterEach } from 'vitest';
import { tick } from 'svelte';
import type { Content, Document } from '@quillmark/wasm';
import type { ReviewEvent } from '$lib/visual';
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

/** A paste into the box a bibliography takes its works by, which is its last. */
function paste(scope: HTMLElement, text: string): void {
	const box = [...scope.querySelectorAll('textarea')].at(-1)!;
	box.value = text;
	box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
}

it('a row’s citation draws by the bibliography, as the reader edits it', async () => {
	const { target } = mountEditor(probe(), load('Two [@roe]'));
	const drawn = () => rows(target)[0]!.querySelector('[data-qm-island="ref"]')!.textContent;
	expect(drawn()).toBe('[@roe]');
	paste(field(target, 'Sources'), '@book{roe, author = {Roe, Ann}, year = 2020}');
	await tick();
	expect(drawn()).toBe('[Roe, 2020]');
});

describe('a bibliography', () => {
	const ROE = '@book{roe,\n  title = {On Lines},\n  author = {Roe, Ann}\n}';
	const DOE = '@misc{doe, title = {Two}}';
	const NOTES = '@string{pub = {Press}}\n% kept\n';

	const file = (name: string, text: string) =>
		Object.assign(new File([text], name), { text: () => Promise.resolve(text) });

	function open(source?: string) {
		const doc = load('One');
		if (source !== undefined) doc.unchecked.storeField('sources', source);
		const { target } = mountEditor(probe(), doc);
		const scope = field(target, 'Sources');
		return {
			scope,
			stored: () => doc.getStored('sources'),
			names: () =>
				[...scope.querySelectorAll('.qm-bib-words')].map((n) =>
					n.textContent!.replace(/\s+/g, ' ').trim()
				),
			button: (name: string) =>
				[...scope.querySelectorAll('button')].find(
					(b) => (b.getAttribute('aria-label') ?? b.textContent!).trim() === name
				)!,
			async choose(...files: File[]) {
				const input = scope.querySelector<HTMLInputElement>('input[type="file"]')!;
				Object.defineProperty(input, 'files', { value: files, configurable: true });
				input.dispatchEvent(new Event('change', { bubbles: true }));
				await settle();
			}
		};
	}

	it('lists its works by name, and adds a pasted one after them', async () => {
		const { scope, stored, names, button } = open(ROE);
		expect(names()).toEqual(['Roe On Lines']);
		button(S.arrayAddTo('Sources')).click();
		await settle();
		paste(scope, DOE);
		await settle();
		expect(stored()).toBe(`${ROE}\n\n${DOE}\n`);
		expect(names()).toEqual(['Roe On Lines', 'Two']);
	});

	it('keeps a text that names no work in the box, and says so', async () => {
		const { scope, stored } = open();
		paste(scope, 'Roe, A. (2020). On Lines.');
		await tick();
		expect(stored()).toBeUndefined();
		expect(scope.querySelector('textarea')!.value).toBe('Roe, A. (2020). On Lines.');
		expect(scope.querySelector('[role="status"]')!.textContent).toBe(S.bibliographyRefused);
	});

	it('shows a stored text that names no work, and lets it be cleared', async () => {
		const { scope, stored } = open('On Lines');
		const box = scope.querySelector('textarea')!;
		expect(box.value).toBe('On Lines');
		type(box as unknown as HTMLInputElement, '');
		await tick();
		expect(stored()).toBeUndefined();
	});

	it('waits for Add on what is typed', async () => {
		const { scope, stored, button } = open();
		type(scope.querySelector('textarea') as unknown as HTMLInputElement, DOE);
		await tick();
		expect(stored()).toBeUndefined();
		button(S.arrayAdd).click();
		await settle();
		expect(stored()).toBe(`${DOE}\n`);
	});

	it('adds from a file only the works it does not hold, as one step', async () => {
		const { scope, stored, choose } = open(ROE);
		await choose(file('b.bib', `${ROE}\r\n${DOE}`));
		const added = `${ROE}\n\n${DOE}\n`;
		expect(stored()).toBe(added);
		await choose(file('b.bib', DOE));
		expect(stored()).toBe(added);
		expect(scope.querySelector('[role="status"]')!.textContent).toBe(S.bibliographyHeld);
		press(scope.querySelector<HTMLElement>('.qm-bib-summary')!, 'z', { ctrlKey: true });
		await tick();
		expect(stored()).toBe(ROE);
	});

	it('edits and removes one work, and leaves the rest of the source as it was', async () => {
		const { scope, stored, names, button } = open(`${NOTES}${ROE}\n\n${DOE}`);
		scope.querySelectorAll<HTMLElement>('.qm-bib-summary')[0]!.click();
		await tick();
		const text = scope.querySelector<HTMLTextAreaElement>('.qm-bib-source')!;
		type(text as unknown as HTMLInputElement, ROE.slice(0, -1));
		await tick();
		expect(names()).toHaveLength(2);
		type(text as unknown as HTMLInputElement, ROE.replace('Lines', 'Edges'));
		await tick();
		expect(names()[0]).toBe('Roe On Edges');
		expect(stored()).toBe(`${NOTES}${ROE.replace('Lines', 'Edges')}\n\n${DOE}`);
		button(S.arrayRowAction(S.arrayRemove, 'Roe')).click();
		await settle();
		expect(stored()).toBe(`${NOTES}${DOE}`);
	});

	const rowAt = (scope: HTMLElement, k: number) =>
		scope.querySelectorAll<HTMLElement>('.qm-bib-summary')[k]!;
	const source = (scope: HTMLElement) =>
		scope.querySelector<HTMLTextAreaElement>('.qm-bib-source') as unknown as HTMLInputElement;
	const box = (scope: HTMLElement) =>
		scope.querySelector<HTMLTextAreaElement>('.qm-bib-box textarea') as unknown as HTMLInputElement;

	it('keeps a text of no works under the works a file adds', async () => {
		const { stored, choose } = open(NOTES);
		await choose(file('b.bib', DOE));
		expect(stored()).toBe(`${NOTES.trimEnd()}\n\n${DOE}\n`);
	});

	it('keeps what is typed in the box while the list changes around it', async () => {
		const { scope, button, choose } = open(ROE);
		button(S.arrayAddTo('Sources')).click();
		await settle();
		type(box(scope), '@book{half');
		rowAt(scope, 0).click();
		await tick();
		rowAt(scope, 0).click();
		await tick();
		expect(box(scope).value).toBe('@book{half');
		await choose(file('b.bib', DOE));
		expect(box(scope).value).toBe('@book{half');
	});

	it('puts a removed work back after another was edited', async () => {
		const { scope, stored, names, button } = open(`${ROE}\n\n${DOE}`);
		button(S.arrayRowAction(S.arrayRemove, 'Roe')).click();
		await settle();
		rowAt(scope, 0).click();
		await tick();
		type(source(scope), DOE.replace('Two', 'Three'));
		document.querySelector<HTMLButtonElement>('.qm-toast-action')!.click();
		await settle();
		expect(names()).toEqual(['Roe On Lines', 'Three']);
		expect(stored()).toBe(`${ROE}\n\n${DOE.replace('Two', 'Three')}`);
	});

	it('keeps the row of a work whose text is broken or cleared', async () => {
		const { scope, stored, names, button } = open(`${ROE}\n\n${DOE}\n`);
		rowAt(scope, 0).click();
		await tick();
		type(source(scope), ROE.slice(0, -1));
		(source(scope) as unknown as HTMLElement).dispatchEvent(new Event('blur'));
		await tick();
		expect(source(scope)).not.toBeNull();
		type(source(scope), 'roe');
		(source(scope) as unknown as HTMLElement).dispatchEvent(new Event('blur'));
		await tick();
		expect(names()).toEqual(['roe', 'Two']);
		button(S.arrayRowAction(S.arrayRemove, 'Two')).click();
		await settle();
		expect(names()).toEqual(['roe']);
		const text = source(scope);
		type(text, '');
		await tick();
		expect(stored()).toBeUndefined();
		expect(source(scope)).toBe(text);
	});

	it('adds the files it can read beside a folder', async () => {
		const { stored, choose } = open();
		const folder = Object.assign(new File([], 'refs'), { text: () => Promise.reject(new Error()) });
		await choose(folder, file('b.bib', DOE));
		expect(stored()).toBe(`${DOE}\n`);
	});

	it('answers a proposal with a change to the list it shows', async () => {
		const doc = load('One');
		doc.unchecked.storeField('sources', ROE);
		const events: ReviewEvent[] = [];
		const { target } = mountEditor(probe(), doc, {
			review: [{ id: 'p', field: doc.pathFor('sources'), before: ROE, after: `${ROE}\n\n${DOE}` }],
			onReview: (e) => events.push(e)
		});
		await settle();
		const scope = field(target, 'Sources');
		scope.querySelector<HTMLElement>('.qm-bib-remove')!.click();
		await settle();
		expect(doc.getStored('sources')).toBe(DOE);
		expect(scope.querySelectorAll('.qm-bib-row')).toHaveLength(1);
		expect(events).toEqual([{ id: 'p', action: 'dismiss' }]);
	});

	it('takes a dropped file, which the editor around it refuses', async () => {
		const { scope, stored } = open();
		const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), {
			dataTransfer: { types: ['Files'], files: [file('b.bib', DOE)], dropEffect: 'copy' }
		});
		scope.querySelector('textarea')!.dispatchEvent(drop);
		await settle();
		expect(drop.defaultPrevented).toBe(true);
		expect(stored()).toBe(`${DOE}\n`);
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
