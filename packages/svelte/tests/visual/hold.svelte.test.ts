// @vitest-environment jsdom
// Which control a disclosure or a move offers as the anchor that keeps its line. jsdom lays nothing
// out, so where the anchor stands is stubbed.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { cut, example, quill } from '../helpers/fixtures.js';
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

/** What the window was asked to scroll by, trip by trip. */
function trips(): number[] {
	const seen: number[] = [];
	vi.spyOn(window, 'scrollBy').mockImplementation(((by: ScrollToOptions) => {
		seen.push(by.top ?? 0);
	}) as typeof window.scrollBy);
	return seen;
}

describe('the control a disclosure holds still', () => {
	it('is the section header pressed, whichever way the press leaves its section', () => {
		const q = quill('usaf_memo');
		const { target } = mountEditor(q, q.seedDocument());
		const headers = [
			...target.querySelector('.qm-card')!.querySelectorAll<HTMLElement>('.qm-group-header')
		];
		const seen = trips();
		// Each header stands 40px higher once a section over it has shut.
		for (const [i, h] of headers.entries())
			h.getBoundingClientRect = () => {
				const shut = headers.slice(0, i).every((o) => o.getAttribute('aria-expanded') !== 'true');
				return { top: shut ? i * 10 : i * 10 + 40 } as DOMRect;
			};
		headers[0].click();
		flushSync();
		if (headers[0].getAttribute('aria-expanded') !== 'true') headers[0].click();
		flushSync();
		seen.length = 0;

		headers[2].click();
		flushSync();
		expect(headers[2].getAttribute('aria-expanded')).toBe('true');
		expect(headers[0].getAttribute('aria-expanded')).toBe('false');
		expect(seen).toEqual([-40]);

		headers[2].click();
		flushSync();
		expect(headers[2].getAttribute('aria-expanded')).toBe('false');
		expect(seen).toEqual([-40]);
	});
});

describe('a second tap on the spot a section shut from', () => {
	it('opens no other section, where a tap elsewhere does', () => {
		const q = quill('usaf_memo');
		const { target } = mountEditor(q, q.seedDocument());
		const [first, second] = target
			.querySelector('.qm-card')!
			.querySelectorAll<HTMLElement>('.qm-group-header');
		const tap = (el: HTMLElement, clientX: number) => {
			el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX }));
			flushSync();
			return el.getAttribute('aria-expanded') === 'true';
		};
		if (first.getAttribute('aria-expanded') !== 'true') first.click();
		flushSync();

		expect(tap(first, 20)).toBe(false);
		expect(tap(second, 20)).toBe(false);
		expect(tap(second, 120)).toBe(true);
	});
});

describe('a card moved by its arrow', () => {
	const slots = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>('.qm-card-slot')];
	const down = (slot: HTMLElement) =>
		slot.querySelectorAll<HTMLElement>('.qm-card-reorder button')[1]!;
	const press = (el: HTMLElement, detail = 1) => {
		el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
		flushSync();
	};
	function three() {
		const q = cut(['authors'], ['section', 'note']);
		const mounted = mountEditor(q, example(q));
		while (slots(mounted.target).length < 3) {
			mounted.editor.insertCard('note');
			flushSync();
		}
		return mounted.target;
	}

	it('holds the arrow under the pointer, and not under a key', () => {
		const target = three();
		const seen = trips();
		const arrow = down(slots(target)[0]!);
		arrow.getBoundingClientRect = () =>
			({ top: slots(target).findIndex((s) => s.contains(arrow)) * 100 }) as DOMRect;
		press(arrow, 0);
		expect(seen).toEqual([]);
		press(arrow);
		expect(seen).toEqual([100]);
	});

	it('moves on at a second press where the card it passed took its place', () => {
		const target = three();
		const [moved, passed, last] = slots(target);
		press(down(moved!));
		press(down(passed!));
		expect(slots(target).slice(0, 3)).toEqual([passed, last, moved]);
	});
});
