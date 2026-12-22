// @vitest-environment jsdom
// Writer-supplied images. With a host's store, an `image` field takes a
// picture into it and commits `{src, alt}`, its alt committing on `change` and dropped once
// emptied, and a pasted PNG lands in a block leaf as an image island under the key the store
// minted; without one, the field shows its key read only and a pasted file lands as nothing.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill, ResolvedField } from '@quillmark/wasm';
import type { AttachmentStore } from '$lib/core/codec/index.js';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import { quillFromYaml } from '../helpers/fixtures.js';
import { NodeSelection, TextSelection } from 'prosemirror-state';
import type { EditorError } from '$lib/core';
import {
	activeView,
	field,
	leaf,
	mountEditor,
	mountInner,
	press,
	settle,
	unmountAll
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const QUILL_YAML = `quill:
  name: pictured
  version: 1.0.0
  backend: typst
  description: One image field and a body.
typst:
  plate_file: plate.typ
schema:
  main:
    body: {}
    fields:
      photo:
        type: image
      story:
        type: object
        properties:
          portrait:
            type: image
          caption:
            type: text
      gallery:
        type: array
        items:
          type: image
`;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A store over a map, minting `img-{n}.png` per file it keeps. */
function memory(): AttachmentStore & { held: Map<string, Uint8Array> } {
	const held = new Map<string, Uint8Array>();
	return {
		held,
		async store() {
			const key = `img-${held.size + 1}.png`;
			held.set(key, PNG);
			return key;
		},
		async get(key) {
			return held.get(key);
		}
	};
}

let q: Quill;
let doc: Document;
let errors: EditorError[] = [];
function open(store?: AttachmentStore, md?: string): HTMLElement {
	q = quillFromYaml(QUILL_YAML);
	doc = md == null ? q.seedDocument() : q.parse(md);
	const mounted = mountEditor(q, doc, store ? { attachments: store } : {});
	errors = mounted.errors;
	return mounted.target;
}

/** A store that refuses every picture, as a host refuses one past its size. */
function refusing(): AttachmentStore {
	return {
		async store() {
			throw new Error('too large');
		},
		async get() {
			return undefined;
		}
	};
}
/** A store that keeps every picture under a string that is no attachment key. */
function stray(): AttachmentStore {
	return {
		async store() {
			return '../shot.png';
		},
		async get() {
			return undefined;
		}
	};
}
const answering = (...lines: string[]) =>
	['~~~', '$quill: pictured@1.0.0', '$kind: main', ...lines, '~~~', ''].join('\n');
const stored = (name: string): unknown =>
	q
		.reader(doc)
		.resolve()
		.main.fields.find((r: ResolvedField) => r.name === name)!.value;
const photo = (): unknown => stored('photo');

function choose(scope: HTMLElement, file: File): void {
	const input = scope.querySelector<HTMLInputElement>('input[type="file"]')!;
	Object.defineProperty(input, 'files', { value: [file], configurable: true });
	input.dispatchEvent(new Event('change', { bubbles: true }));
}
const button = (scope: HTMLElement, name: string) =>
	[...scope.querySelectorAll<HTMLButtonElement>('button')].find(
		(b) => b.textContent?.trim() === name
	);
const png = () => new File([PNG], 'shot.png', { type: 'image/png' });

describe('an image field', () => {
	it('takes a picture into the store and commits its key, then its alt', async () => {
		const store = memory();
		const scope = field(open(store), 'Photo');
		expect(button(scope, S.imageChoose)).toBeDefined();
		choose(scope, png());
		await settle();
		expect(photo()).toEqual({ src: 'img-1.png' });
		const alt = scope.querySelector<HTMLInputElement>('input[type="text"]')!;
		alt.value = '  A harbour at dusk ';
		alt.dispatchEvent(new Event('change', { bubbles: true }));
		flushSync();
		expect(photo()).toEqual({ src: 'img-1.png', alt: 'A harbour at dusk' });
		alt.value = '';
		alt.dispatchEvent(new Event('change', { bubbles: true }));
		flushSync();
		expect(photo()).toEqual({ src: 'img-1.png' });
	});

	it('keeps the alt across a replace, and remove unsets it', async () => {
		const store = memory();
		const scope = field(open(store, answering('photo:', '  src: a.png', '  alt: Kept')), 'Photo');
		choose(scope, png());
		await settle();
		expect(photo()).toEqual({ src: 'img-1.png', alt: 'Kept' });
		button(scope, S.imageRemove)!.click();
		flushSync();
		expect(doc.toMarkdown()).not.toContain('photo');
	});

	it('reads a bare key as its src, and says so where the store holds none', async () => {
		const scope = field(open(memory(), answering('photo: gone.png')), 'Photo');
		await settle();
		expect(button(scope, S.imageReplace)).toBeDefined();
		expect(scope.querySelector('.qm-image-note')?.textContent).toBe(S.imageMissing);
	});

	it('reports a picture the store refuses, and keeps its value', async () => {
		const scope = field(open(refusing(), answering('photo: a.png')), 'Photo');
		choose(scope, png());
		await settle();
		expect(errors.map((e) => e.code)).toEqual(['image-refused']);
		expect(photo()).toEqual({ src: 'a.png' });
	});

	it('reports a key that is no attachment key, and keeps its value', async () => {
		const scope = field(open(stray(), answering('photo: a.png')), 'Photo');
		choose(scope, png());
		await settle();
		expect(errors.map((e) => [e.code, e.severity])).toEqual([['image-key-invalid', 'dev']]);
		expect(photo()).toEqual({ src: 'a.png' });
	});

	it('takes a picture inside an object, keeping the cells beside it', async () => {
		const scope = field(open(memory(), answering('story:', '  caption: Kept')), 'Story');
		choose(scope, png());
		await settle();
		expect(stored('story')).toMatchObject({ portrait: { src: 'img-1.png' } });
		expect(doc.toMarkdown()).toContain('Kept');
		button(scope, S.imageRemove)!.click();
		flushSync();
		expect(doc.toMarkdown()).not.toContain('portrait');
	});

	it('takes a picture into a list of them', async () => {
		const scope = field(open(memory(), answering('gallery:', '  - src: a.png')), 'Gallery');
		choose(scope, png());
		await settle();
		expect(stored('gallery')).toEqual([{ src: 'img-1.png' }]);
	});

	it('reports a picture refused inside an object', async () => {
		const scope = field(open(refusing()), 'Story');
		choose(scope, png());
		await settle();
		expect(errors.map((e) => e.code)).toEqual(['image-refused']);
	});

	it('shows its key read only without a store', () => {
		const scope = field(open(undefined, answering('photo: a.png')), 'Photo');
		const input = scope.querySelector<HTMLInputElement>('input')!;
		expect([input.value, input.readOnly]).toEqual(['a.png', true]);
		expect(scope.querySelector('input[type="file"]')).toBeNull();
	});
});

/** A paste carrying `files`, and `html` beside them, as the DOM delivers one; jsdom implements
 *  no `DataTransfer`. */
function pasteFiles(el: HTMLElement, files: File[], html = ''): Event {
	const event = new Event('paste', { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'clipboardData', {
		value: {
			files,
			types: html ? ['text/html', 'Files'] : ['Files'],
			getData: (type: string) => (type === 'text/html' ? html : '')
		}
	});
	el.dispatchEvent(event);
	flushSync();
	return event;
}

describe('a pasted image', () => {
	it('lands in a block leaf as an image island under the key the store minted', async () => {
		const store = memory();
		const target = open(store);
		const body = leaf(target.querySelector<HTMLElement>('.qm-body-leaf')!);
		pasteFiles(body, [png()]);
		await settle();
		expect([...store.held.keys()]).toEqual(['img-1.png']);
		expect(doc.toMarkdown()).toContain('![](img-1.png)');
		const island = body.querySelector<HTMLElement>('[data-qm-island="image"]');
		expect(JSON.parse(island?.getAttribute('data-qm-island-props') ?? 'null')).toEqual({
			src: 'img-1.png',
			alt: ''
		});
	});

	it('lands beside HTML that only draws the picture', async () => {
		const store = memory();
		const target = open(store);
		const body = leaf(target.querySelector<HTMLElement>('.qm-body-leaf')!);
		pasteFiles(body, [png()], '<meta charset="utf-8"><img src="https://example.com/a.png">');
		await settle();
		expect(doc.toMarkdown()).toContain('![](img-1.png)');
	});

	it('leaves a paste whose HTML carries text to the text, as Excel and Word snapshot it', async () => {
		const store = memory();
		const target = open(store);
		const body = leaf(target.querySelector<HTMLElement>('.qm-body-leaf')!);
		pasteFiles(body, [png()], '<html><body><table><tr><td>Revenue</td></tr></table></body></html>');
		await settle();
		expect(store.held.size).toBe(0);
		expect(body.querySelector('[data-qm-island="image"]')).toBeNull();
		expect(doc.toMarkdown()).toContain('Revenue');
	});

	it('reports a picture the store refuses, and lands nothing', async () => {
		const target = open(refusing());
		const body = leaf(target.querySelector<HTMLElement>('.qm-body-leaf')!);
		pasteFiles(body, [png()]);
		await settle();
		expect(errors.map((e) => e.code)).toEqual(['image-refused']);
		expect(body.querySelector('[data-qm-island="image"]')).toBeNull();
		expect(doc.toMarkdown()).not.toContain('![');
	});

	it('lands nothing under a key that is no attachment key', async () => {
		const target = open(stray());
		const body = leaf(target.querySelector<HTMLElement>('.qm-body-leaf')!);
		pasteFiles(body, [png()]);
		await settle();
		expect(errors.map((e) => e.code)).toEqual(['image-key-invalid']);
		expect(body.querySelector('[data-qm-island="image"]')).toBeNull();
		expect(doc.toMarkdown()).not.toContain('![');
	});

	it('takes its alt text from the input Enter opens on the selected picture', async () => {
		const store = memory();
		q = quillFromYaml(QUILL_YAML);
		doc = q.parse(answering() + '\n![](img-1.png)\n');
		await store.store(png());
		const { target, editor } = mountInner(q, doc, { attachments: store });
		await editor.focusField('main.body');
		const view = activeView(editor);
		let at = -1;
		view.state.doc.descendants((node, pos) => {
			if (node.type.name === 'island_inline') at = pos;
		});
		view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
		flushSync();
		const input = target.querySelector<HTMLInputElement>('.qm-image-alt')!;
		expect(input.hidden).toBe(false);
		press(view.dom, 'Enter');
		expect(document.activeElement).toBe(input);
		input.value = ' A harbour ';
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		flushSync();
		expect(doc.toMarkdown()).toContain('![A harbour](img-1.png)');
		expect(document.activeElement).not.toBe(input);
	});

	it('lands where it was pasted while the writer types on', async () => {
		let answer: (key: string) => void = () => {};
		const slow: AttachmentStore = {
			store: () => new Promise<string>((ok) => (answer = ok)),
			get: async () => PNG
		};
		q = quillFromYaml(QUILL_YAML);
		doc = q.parse(answering() + '\nOne.\n');
		const { editor } = mountInner(q, doc, { attachments: slow });
		await editor.focusField('main.body');
		const view = activeView(editor);
		const end = view.state.doc.firstChild!.nodeSize - 1;
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)));
		pasteFiles(view.dom, [png()]);
		view.dispatch(view.state.tr.insertText(' Two.'));
		answer('img-1.png');
		await settle();
		expect(doc.toMarkdown()).toContain('One.![](img-1.png) Two.');
	});

	it('draws as a glyph of its line beside text, and as a block alone', async () => {
		const store = memory();
		await store.store(png());
		q = quillFromYaml(QUILL_YAML);
		doc = q.parse(answering() + '\nSee ![](img-1.png) here.\n');
		const { editor } = mountInner(q, doc, { attachments: store });
		await editor.focusField('main.body');
		const view = activeView(editor);
		const inline = () =>
			view.dom.querySelector('[data-qm-island="image"]')!.classList.contains('qm-image-inline');
		const picture = () => {
			let at = -1;
			view.state.doc.descendants((node, pos) => {
				if (node.type.name === 'island_inline') at = pos;
			});
			return at;
		};
		expect(inline()).toBe(true);
		const at = picture();
		const resolved = view.state.doc.resolve(at);
		view.dispatch(view.state.tr.delete(at + 1, resolved.end()).delete(resolved.start(), at));
		flushSync();
		expect(inline()).toBe(false);
		view.dispatch(view.state.tr.insertText('!', picture() + 1));
		flushSync();
		expect(inline()).toBe(true);
	});

	it('lands as nothing without a store', async () => {
		const target = open();
		const body = leaf(target.querySelector<HTMLElement>('.qm-body-leaf')!);
		pasteFiles(body, [png()]);
		await settle();
		expect(body.querySelector('[data-qm-island="image"]')).toBeNull();
	});
});
