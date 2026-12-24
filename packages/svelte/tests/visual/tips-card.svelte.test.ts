// @vitest-environment jsdom
// The tips card as a reader pages it: ‹ and › step through the set, › turns into the
// dismiss on the last tip, and a press that lands on it the moment it turned is the
// one meant for ›, so it is not taken as a dismissal that cannot be undone.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { MAIN_CARD_ADDR } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import { patchEditorExt } from '$lib/visual/ext.js';
import { tipsChannel } from '$lib/visual/tips.js';
import { cut } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['columns']);

afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

const TIPS = ['first', 'second', 'third'];

function open(tips = TIPS) {
	const doc = q.seedDocument();
	patchEditorExt(doc, MAIN_CARD_ADDR, { tips });
	const mounted = mountEditor(q, doc);
	const card = () => mounted.target.querySelector<HTMLElement>('.qm-tips');
	const button = (name: string) =>
		card()?.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`) ?? null;
	const press = (name: string) => {
		button(name)!.click();
		flushSync();
	};
	const channel = () =>
		tipsChannel((doc.getExt(MAIN_CARD_ADDR)?.editor as { tips?: unknown } | undefined)?.tips);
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

	it('turns › into the dismiss on the last tip, keeping the one button', () => {
		const { button, press } = open();
		const forward = button(S.tipsNext);
		press(S.tipsNext);
		press(S.tipsNext);
		expect(button(S.tipsNext)).toBeNull();
		expect(button(S.tipsDismiss)).toBe(forward);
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

	it('dismisses on Escape from any tip', () => {
		const { card, button, channel } = open();
		button(S.tipsNext)!.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
		);
		flushSync();
		expect(card()).toBeNull();
		expect(channel()).toEqual([]);
	});

	it('draws a lone tip with no stepping, its one button the dismiss', () => {
		const { card, button } = open(['only']);
		expect(button(S.tipsPrevious)).toBeNull();
		expect(card()?.querySelectorAll('button')).toHaveLength(1);
		expect(button(S.tipsDismiss)).not.toBeNull();
	});
});
