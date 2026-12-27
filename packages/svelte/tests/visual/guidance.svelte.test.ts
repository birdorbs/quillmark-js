// @vitest-environment jsdom
// A described field’s glyph is out of the tab order, and `Mod-/` on the control raises the
// description it carries.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cut, example } from '../helpers/fixtures.js';
import { leaf, mountEditor, openField, press, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['contact', 'contributors']);

// A raise reads the trigger's target off its `::after`, which jsdom computes none of and
// says so on every call: the element's own style stands in.
beforeEach(() => {
	const real = window.getComputedStyle.bind(window);
	vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => real(el));
});
afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

const raised = (target: HTMLElement): HTMLElement[] => [
	...target.querySelectorAll<HTMLElement>('.qm-field-hint[aria-expanded="true"]')
];
const hintOf = (row: Element): HTMLElement => row.querySelector<HTMLElement>('.qm-field-hint')!;

/** The `contact` subform's `note` cell, whose description stands behind a glyph, its
 *  group opened. */
function contactNote(target: HTMLElement): { input: HTMLElement; hint: HTMLElement } {
	const contact = openField(target, q.schema.document, 'contact');
	const label = [...contact.querySelectorAll<HTMLLabelElement>('.qm-object .qm-field-label')].find(
		(l) => l.querySelector('span')?.textContent === 'Note'
	)!;
	return {
		input: leaf(label.closest<HTMLElement>('.qm-object-prop')!),
		hint: hintOf(label.parentElement!)
	};
}

describe('the guidance key', () => {
	it('raises the focused control’s own description, and lowers it again', () => {
		const { target } = mountEditor(q, example(q));
		const { input, hint } = contactNote(target);
		input.focus();

		press(input, '/', { ctrlKey: true });
		expect(raised(target)).toEqual([hint]);

		press(input, '/', { metaKey: true });
		expect(raised(target)).toEqual([]);
	});
});
