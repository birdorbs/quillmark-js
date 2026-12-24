// @vitest-environment jsdom
// A top-level one-line field over a stored value its schema cannot hold is held: the first
// commit would store the value without its list and image. Every set of diagnostics routed to
// the field judges it again.
import { describe, it, expect, afterEach } from 'vitest';
import { isQuillmarkError, type Document } from '@quillmark/wasm';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import {
	field,
	heldNote,
	mountEditor,
	paste,
	type,
	unmountAll,
	type Mounted
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const YAML = `quill:
  name: inline_held
  version: 1.0.0
  backend: typst
  description: Narrowed and plain fields, at the top level and on a card.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      title:
        type: richtext
      line:
        type: text
        default: ""
      address:
        type: text
        shape: lines
        default: ""
      pages:
        type: integer
  note:
    fields:
      heading:
        type: richtext
`;
const probe = () => quillFromYaml(YAML);
const STRUCTURED = '- one\n- two\n\npara ![i](a.png)';
const load = (title: string, ...cards: string[]): Document =>
	core.Document.parse(
		[
			'~~~',
			'$quill: inline_held@1.0.0',
			`title: ${JSON.stringify(title)}`,
			'~~~',
			'',
			...cards.flatMap((heading) => [
				'~~~',
				'$kind: note',
				`heading: ${JSON.stringify(heading)}`,
				'~~~',
				''
			])
		].join('\n')
	);

const leafOf = (target: HTMLElement, label: string): HTMLElement =>
	field(target, label).querySelector<HTMLElement>('.ProseMirror')!;

/** Commit the number beside the fields: a revision, and so a re-validation. */
function revalidate(m: Mounted): void {
	type(field(m.target, 'Pages').querySelector<HTMLInputElement>('input')!, '7');
}

function expectHeld(leaf: HTMLElement): void {
	expect(leaf.getAttribute('contenteditable')).toBe('false');
	expect(leaf.getAttribute('role')).toBe('textbox');
	expect(leaf.getAttribute('aria-readonly')).toBe('true');
	expect(leaf.tabIndex).toBe(0);
	// Under the text it is about.
	expect(heldNote(leaf)?.previousElementSibling).toBe(leaf);
}

function expectStructure(leaf: HTMLElement): void {
	expect([...leaf.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['one', 'two']);
	expect(leaf.querySelector('[data-qm-island="image"]')).not.toBeNull();
}

describe('a top-level one-line richtext field over stored block content', () => {
	it('draws the list and the image read-only, where a paste lands nothing', () => {
		const doc = load(STRUCTURED);
		const mounted = mountEditor(probe(), doc);
		const leaf = leafOf(mounted.target, 'Title');

		expectHeld(leaf);
		expectStructure(leaf);
		paste(leaf, 'Z');
		expect(doc.getStored('title')).toBe(STRUCTURED);
		expect(mounted.changes).toEqual([]);
	});

	it('holds once a re-validation follows an external store write that gains structure', () => {
		const q = probe();
		const doc = load('plain');
		const mounted = mountEditor(q, doc);
		expect(leafOf(mounted.target, 'Title').getAttribute('contenteditable')).toBe('true');

		// The typed writer refuses the value outright; the store takes it verbatim, as the
		// source view and an import do.
		let refused: string | undefined;
		try {
			q.writer(doc).set('title', STRUCTURED);
		} catch (e) {
			refused = isQuillmarkError(e) ? e.diagnostics[0]?.code : undefined;
		}
		expect(refused).toBe('edit::field_not_single_line');
		doc.unchecked.storeField('title', STRUCTURED);
		revalidate(mounted);

		const leaf = leafOf(mounted.target, 'Title');
		expectHeld(leaf);
		expectStructure(leaf);
	});
});
