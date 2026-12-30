// @vitest-environment jsdom
// A `text` or `richtext` field declaring `max:` holds its value to the cap at every
// depth a prose leaf mounts, and near it a labelled one draws its count, which the leaf
// names as its description: the carrier of a keystroke the cap refuses.
import { describe, it, expect, afterEach } from 'vitest';
import type { Document } from '@quillmark/wasm';
import { core, quillFromYaml, literal } from '../helpers/fixtures.js';
import { field, leaf, mountEditor, paste, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const probe = () =>
	quillFromYaml(`quill:
  name: text_cap
  version: 1.0.0
  backend: typst
  description: Capped content fields at each depth.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      code:
        type: text
        max: 5
      note:
        type: text
      contact:
        type: object
        properties:
          zip:
            type: text
            max: 5
      tags:
        type: array
        items:
          type: richtext
          max: 3
`);
const load = (): Document =>
	core.Document.parse(['~~~', '$quill: text_cap@1.0.0', 'tags:', '  - ab', '~~~', ''].join('\n'));

const count = (scope: HTMLElement) => scope.querySelector('.qm-field-count')?.textContent;

describe('a field declaring max:', () => {
	it('lands a paste up to the cap and counts what it holds', () => {
		const doc = load();
		const mounted = mountEditor(probe(), doc);
		const code = field(mounted.target, 'Code');
		expect(count(code)).toBeUndefined();

		paste(leaf(code), 'abcdefgh');
		expect(literal(doc.getStored('code'))).toBe('abcde');
		expect(count(code)).toBe('5 / 5');

		paste(leaf(code), 'x');
		expect(literal(doc.getStored('code'))).toBe('abcde');

		const described = leaf(code).getAttribute('aria-describedby') ?? '';
		expect(described.split(' ').map((id) => document.getElementById(id)?.textContent)).toContain(
			'5 / 5'
		);
	});
});
