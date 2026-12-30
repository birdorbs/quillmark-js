// @vitest-environment jsdom
// What a glide leaves behind. jsdom lays nothing out and plays no animation, so where the parts
// stand is stubbed and `animate` hands back a run the test can see end.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { glide, still } from '../../src/lib/visual/glide.js';

afterEach(() => {
	document.body.replaceChildren();
	delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

/** Two sections in a row, the first open: its fields stand under it and the second under those. */
function row(): { root: HTMLElement; groups: HTMLElement[]; runs: Animation[] } {
	const host = document.createElement('div');
	host.setAttribute('data-qm-root', '');
	host.style.setProperty('--_qm-duration-slow', '1s');
	const root = document.createElement('div');
	host.append(root);
	document.body.append(host);
	const groups = [0, 1].map(() => {
		const group = document.createElement('div');
		const head = document.createElement('div');
		head.className = 'qm-group-head';
		const panel = document.createElement('div');
		panel.className = 'qm-group-panel';
		group.append(head, panel);
		root.append(group);
		const open = (): boolean => group.classList.contains('qm-open');
		const top = (): number => (group === root.firstElementChild || !isOpen(root) ? 0 : 3);
		head.getBoundingClientRect = () => ({ left: 0, top: top(), height: 1, width: 1 }) as DOMRect;
		panel.getBoundingClientRect = () =>
			({ left: 0, top: top() + 1, height: open() ? 2 : 0, width: 1 }) as DOMRect;
		group.getBoundingClientRect = () => ({ left: 0, top: top(), height: 1, width: 1 }) as DOMRect;
		return group;
	});
	groups[0].classList.add('qm-open');
	root.getBoundingClientRect = () => ({ left: 0, top: 0, height: 4, width: 9 }) as DOMRect;
	const runs: Animation[] = [];
	HTMLElement.prototype.animate = function () {
		const run = { cancel: vi.fn(), finished: new Promise(() => {}) } as unknown as Animation;
		runs.push(run);
		return run;
	};
	return { root, groups, runs };
}
const isOpen = (root: HTMLElement): boolean =>
	root.firstElementChild!.classList.contains('qm-open');
const marks = (root: HTMLElement): string => root.outerHTML;

describe('a glide', () => {
	it('writes nothing to the sections, and ends when told to', () => {
		const { root, groups, runs } = row();
		let after = '';
		glide(root, () => {
			groups[0].classList.remove('qm-open');
			after = marks(root);
		});
		expect(runs.length).toBeGreaterThan(0);
		expect(marks(root)).toBe(after);

		still(root);
		for (const run of runs) expect(run.cancel).toHaveBeenCalled();
	});

	it('ends the one before it', () => {
		const { root, groups, runs } = row();
		glide(root, () => groups[0].classList.remove('qm-open'));
		const first = [...runs];
		glide(root, () => groups[0].classList.add('qm-open'));
		for (const run of first) expect(run.cancel).toHaveBeenCalled();
	});

	it('makes the change where nothing can move', () => {
		const { root, groups, runs } = row();
		root.parentElement!.style.removeProperty('--_qm-duration-slow');
		glide(root, () => groups[0].classList.remove('qm-open'));
		expect(isOpen(root)).toBe(false);
		expect(runs).toEqual([]);
	});
});
