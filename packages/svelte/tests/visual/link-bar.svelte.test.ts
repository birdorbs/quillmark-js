// @vitest-environment jsdom
// The bar over a link the caret is in: its address, and the two buttons beside it.
import { afterEach, expect, it } from 'vitest';
import { FIELD_KEYS } from '$lib/core/codec/index.js';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings.js';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import { mountInner, press, settle, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const Q = quillFromYaml(`quill:
  name: link_probe
  version: 1.0.0
  backend: typst
  description: A body.
typst:
  plate_file: plate.typ
schema:
  document:
    body: {}
`);
const HREF = 'https://birdorbs.com/orders';

const surface = () => document.querySelector<HTMLElement>('.qm-format-popover');
const named = (label: string) => surface()!.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;

/** The caret at `pos` of `See our **orders** page`, the last two words but one a link. */
async function at(pos: number) {
	const doc = core.Document.parse(
		`~~~\n$quill: link_probe@1.0.0\n~~~\n\nSee [our **orders**](${HREF}) page\n`
	);
	const { editor } = mountInner(Q, doc);
	await editor.setCaret({ field: 'document.body', pos });
	await settle();
	const leaf = document.activeElement as HTMLElement;
	press(leaf, FIELD_KEYS.formatBar.split('-').at(-1)!, { altKey: true, cancelable: true });
	await settle();
	return { doc, leaf };
}

it('shows the address of the link the caret is in, and nothing outside one', async () => {
	await at(6);
	const address = surface()!.querySelector('a')!;
	expect(address.getAttribute('href')).toBe(HREF);
	expect(address.target).toBe('_blank');
	unmountAll();
	await at(1);
	expect(surface()).toBeNull();
});

it('takes the whole link off, and leaves its words', async () => {
	const { doc } = await at(6);
	named(S.linkUnlink).click();
	await settle();
	expect(doc.toMarkdown()).toContain('See our **orders** page');
});

it('edits the whole link from a caret in it', async () => {
	const { doc } = await at(6);
	named(S.linkEdit).click();
	await settle();
	const input = named(S.linkAddress) as HTMLInputElement;
	expect(input.value).toBe(HREF);
	input.value = 'birdorbs.com/new';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	input.form!.requestSubmit();
	await settle();
	expect(doc.toMarkdown()).toContain('See [our **orders**](https://birdorbs.com/new) page');
});
