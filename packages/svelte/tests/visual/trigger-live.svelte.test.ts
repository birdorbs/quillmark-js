// @vitest-environment jsdom
// A trigger menu's highlight moves while the caret stays in the text, so the region beside
// it is what a screen reader hears of the move. Driven on `TriggerMenu`, mounted bare over a
// menu state the test steps the way the leaf's keymap does.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import TriggerMenu from '$lib/visual/TriggerMenu.svelte';
import { DEFAULT_SLASH_STRINGS as S, type RangeAnchor } from '$lib/core/codec';

// jsdom lays nothing out, so it has no `scrollIntoView` for the highlight's follow.
beforeAll(() => {
	Element.prototype.scrollIntoView ??= () => {};
});

const mounted: (() => void)[] = [];
afterEach(() => {
	for (const off of mounted.splice(0)) off();
});

function menu() {
	let state = $state.raw<ComponentProps<typeof TriggerMenu>['menu']>(undefined);
	const target = document.createElement('div');
	document.body.appendChild(target);
	const app = mount(TriggerMenu, {
		target,
		props: {
			get menu() {
				return state;
			},
			leaf: () => undefined,
			label: S.slashLabel,
			position: S.slashPosition,
			onPick: () => {},
			onPoint: () => {}
		}
	});
	flushSync();
	mounted.push(() => {
		void unmount(app);
		target.remove();
	});
	const live = target.querySelector('[aria-live="polite"]')!;
	return {
		live,
		set(names: string[], index = 0) {
			state = names.length
				? {
						rows: names.map((name) => ({ id: name, name })),
						index,
						anchor: null as unknown as RangeAnchor
					}
				: undefined;
			flushSync();
		}
	};
}

describe('a trigger menu’s live region', () => {
	it('is mounted empty before the menu opens, so its first words are announced', () => {
		const m = menu();
		expect(m.live.textContent).toBe('');
	});

	it('speaks the highlighted row and its place as the index moves, and falls silent on close', () => {
		const m = menu();
		const items = ['heading', 'list', 'table'];
		m.set(items);
		expect(m.live.textContent).toBe(S.slashPosition('heading', 1, 3));
		m.set(items, 2);
		expect(m.live.textContent).toBe(S.slashPosition('table', 3, 3));
		m.set([]);
		expect(m.live.textContent).toBe('');
	});
});
