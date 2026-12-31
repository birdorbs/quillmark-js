// @vitest-environment jsdom
// The empty page under a document that ends in its body.
import { it, expect, afterEach } from 'vitest';
import { quillFromYaml } from '../helpers/fixtures.js';
import { leaf, mountEditor, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const yaml = (kinds = '') => `quill:
  name: note
  version: 1.0.0
  backend: typst
  description: A body with nothing after it.
typst:
  plate_file: plate.typ
schema:
  document:
    body: {}
${kinds}`;

const rest = (target: HTMLElement) => target.querySelector<HTMLElement>('.qm-body-rest');

it('takes a press to the end of the body, and is not there above an add', () => {
	const q = quillFromYaml(yaml());
	const doc = q.parse('~~~yaml\n$quill: note\n~~~\n\nFirst line.\n\nLast line.\n');
	const { target } = mountEditor(q, doc);
	rest(target)!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
	expect(document.activeElement).toBe(leaf(target));
	const { anchorNode, anchorOffset } = getSelection()!;
	expect(anchorNode?.textContent?.slice(0, anchorOffset)).toBe('Last line.');

	const more = quillFromYaml(yaml('  entry:\n    body: {}\n'));
	expect(rest(mountEditor(more, more.seedDocument()).target)).toBeNull();
});
