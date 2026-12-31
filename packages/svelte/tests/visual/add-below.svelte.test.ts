// @vitest-environment jsdom
// The add of every kind of list: one quiet `+ Add`, below the box it adds to.
import { describe, it, expect, afterEach } from 'vitest';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import { fieldTitle } from '$lib/visual/structure';
import { cut, example, quillFromYaml } from '../helpers/fixtures.js';
import { mountEditor, openField, settle, unmountAll } from '../helpers/surface.svelte.js';

const NAMES = ['errata', 'contributors', 'checks', 'appendices'];
const q = cut(NAMES);

afterEach(unmountAll);

/** The add named for `list` under `scope`, which stands in no box of the list's own. */
function expectBelow(scope: HTMLElement, list: string): void {
	const add = [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
		(b) => b.getAttribute('aria-label') === S.arrayAddTo(list)
	);
	expect(add?.textContent?.trim()).toBe(`+ ${S.arrayAdd}`);
	const box = add!.parentElement!.previousElementSibling!;
	expect(box.classList.contains('qm-tile')).toBe(true);
	expect(box.contains(add!)).toBe(false);
}

describe('the add of a list', () => {
	it.each(NAMES)('stands below the box of %s', (name) => {
		const target = mountEditor(q, example(q)).target;
		const title = fieldTitle(name, q.schema.document.fields[name]!);
		expectBelow(openField(target, q.schema.document, name), title);
	});

	it('reads the same in a list inside a list, whose name it keeps for a screen reader', async () => {
		const appendices = openField(
			mountEditor(q, example(q)).target,
			q.schema.document,
			'appendices'
		);
		appendices.querySelector<HTMLElement>('.qm-element-summary')!.click();
		await settle();
		const { entries } = q.schema.document.fields.appendices!.items!.properties!;
		expectBelow(appendices, fieldTitle('entries', entries!));
	});

	it('stands below the references', async () => {
		const paper = quillFromYaml(`quill:
  name: paper
  version: 1.0.0
  backend: typst
  description: A document with a bibliography.
typst:
  plate_file: plate.typ
schema:
  document:
    bibliography: {}
    fields: {}
`);
		const doc = paper.seedDocument();
		doc.setBibliography('@book{roe, title = {Kerning}}');
		const { target } = mountEditor(paper, doc);
		target.querySelector<HTMLElement>('.qm-bib-button')!.click();
		await settle();
		expectBelow(target, S.bibliographyLabel);
	});
});
