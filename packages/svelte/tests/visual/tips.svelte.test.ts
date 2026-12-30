// @vitest-environment jsdom
// The tips channel: the markdown the card paints, the write that clears it, and the card. A
// press that lands on the dismiss the moment › turned into it is the one meant for ›.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { DOCUMENT_CARD_ADDR } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import { renderTip, tipsChannel } from '$lib/visual/tips.js';
import { patchEditorExt } from '$lib/visual/ext.js';
import { cut, quill as fixture } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const quill = fixture();

/** Render one tip and read back its HTML. */
function html(markdown: string): string {
	const host = document.createElement('div');
	host.appendChild(renderTip(markdown));
	return host.innerHTML;
}

describe('renderTip', () => {
	it('does not carry raw HTML through', () => {
		// markdown → Content → typed PM nodes → toDOM: the source never becomes
		// markup, so this is not the injection seam an `{@html}` would be.
		const out = html('<img src=x onerror="alert(1)">');
		expect(out).not.toContain('<img');
		expect(out).not.toContain('onerror');
	});

	it('draws a link the mark refuses as inert text', () => {
		// The card paints outside a `contenteditable`, so an href is a plain click away, and the tip
		// is the document's own. The refused value rides on the span under a `data-` name.
		for (const scheme of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>']) {
			const el = document.createElement('div');
			el.innerHTML = html(`See [docs](${scheme})`);
			expect(el.querySelector('a')).toBe(null);
			expect(el.querySelector('[href]')).toBe(null);
			expect(el.textContent).toBe('See docs');
		}
	});
});

describe('patchEditorExt', () => {
	it('preserves sibling namespaces', () => {
		// Another consumer's `$ext` slot is not collateral.
		const doc = quill.seedDocument();
		doc.storeExt(DOCUMENT_CARD_ADDR, { ...doc.getExt(DOCUMENT_CARD_ADDR), other: { keep: 1 } });
		patchEditorExt(doc, DOCUMENT_CARD_ADDR, { tips: ['x'] });
		patchEditorExt(doc, DOCUMENT_CARD_ADDR, { tips: undefined });
		expect(doc.documentCard.ext).toEqual({ other: { keep: 1 } });
	});

	it('takes the namespace, and `$ext` with it, once the last key drops', () => {
		const doc = quill.seedDocument();
		patchEditorExt(doc, DOCUMENT_CARD_ADDR, { tips: ['x'] });
		patchEditorExt(doc, DOCUMENT_CARD_ADDR, { tips: undefined });
		expect(doc.documentCard.ext).toBeUndefined();
	});
});

afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

const TIPS = ['first', 'second', 'third'];

function open(tips = TIPS) {
	const q = cut(['columns']);
	const doc = q.seedDocument();
	patchEditorExt(doc, DOCUMENT_CARD_ADDR, { tips });
	const mounted = mountEditor(q, doc);
	const card = () => mounted.target.querySelector<HTMLElement>('.qm-tips');
	const button = (name: string) =>
		card()?.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`) ?? null;
	const press = (name: string) => {
		button(name)!.click();
		flushSync();
	};
	const channel = () =>
		tipsChannel((doc.getExt(DOCUMENT_CARD_ADDR)?.editor as { tips?: unknown } | undefined)?.tips);
	return { card, button, press, channel };
}

describe('the tips card', () => {
	it('steps both ways, with ‹ disabled on the first tip', () => {
		const { card, button, press } = open();
		expect(card()?.textContent).toContain('first');
		expect(button(S.tipsPrevious)?.disabled).toBe(true);
		press(S.tipsNext);
		expect(card()?.textContent).toContain('second');
		expect(button(S.tipsPrevious)?.disabled).toBe(false);
		press(S.tipsPrevious);
		expect(card()?.textContent).toContain('first');
	});

	it('ignores the press that lands on the dismiss as it appears, then takes one', () => {
		let now = 1000;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		const { card, press, channel } = open();
		press(S.tipsNext);
		press(S.tipsNext);
		press(S.tipsDismiss);
		expect(card()).not.toBeNull();
		expect(channel()).toEqual(TIPS);

		now += 10_000;
		press(S.tipsDismiss);
		expect(card()).toBeNull();
		expect(channel()).toEqual([]);
	});
});
