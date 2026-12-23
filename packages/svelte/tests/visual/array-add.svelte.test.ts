// @vitest-environment jsdom
// Where a list's add chip stands and when its count draws. The chip stands under the
// rows, where the row it adds lands, and in the same place while the list holds none; the
// count draws from the cap's last quarter, and always at the cap, where it says why the
// chip is disabled.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { quillFromYaml } from '../helpers/fixtures.js';
import { field, mountEditor, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const MAX = 8;

const QUILL_YAML = `quill:
  name: adds
  version: 1.0.0
  backend: typst
  description: A capped list.
typst:
  plate_file: plate.typ
schema:
  main:
    fields:
      flags:
        type: array
        max: ${MAX}
        items:
          type: boolean
`;

function open(held: number): HTMLElement {
	const q = quillFromYaml(QUILL_YAML);
	const flags = held ? `flags: [${Array(held).fill('false').join(', ')}]` : 'flags: []';
	const doc = q.parse(['~~~', '$quill: adds@1.0.0', '$kind: main', flags, '~~~', ''].join('\n'));
	return field(mountEditor(q, doc).target, 'Flags');
}
const chip = (scope: HTMLElement) => scope.querySelector<HTMLButtonElement>('.qm-add-el')!;
const count = (scope: HTMLElement) => scope.querySelector('.qm-array-count');

describe('the add chip', () => {
	it('stands under the rows, empty or not, and stays there on the first add', () => {
		const flags = open(0);
		expect(chip(flags).closest('.qm-array-foot')).not.toBeNull();
		chip(flags).click();
		flushSync();
		const foot = chip(flags).closest('.qm-array-foot');
		expect(foot).not.toBeNull();
		const rows = flags.querySelector('.qm-array-rows')!;
		expect(rows.compareDocumentPosition(foot!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('is in no box until the list holds a row, a box being where a value goes', () => {
		const flags = open(0);
		expect(chip(flags).closest('.qm-tile')).toBeNull();
		chip(flags).click();
		flushSync();
		expect(chip(flags).closest('.qm-tile')).not.toBeNull();
	});
});

describe('the count', () => {
	it('is absent short of the cap’s last quarter', () => {
		const flags = open(MAX - MAX / 4 - 1);
		expect(count(flags)).toBeNull();
		expect(chip(flags).hasAttribute('aria-describedby')).toBe(false);
	});

	it('draws in the cap’s last quarter and at the cap, describing the chip', () => {
		for (const held of [MAX - MAX / 4, MAX]) {
			const flags = open(held);
			expect(count(flags)).not.toBeNull();
			expect(chip(flags).getAttribute('aria-describedby')).toBe(count(flags)!.id);
			unmountAll();
		}
	});
});
