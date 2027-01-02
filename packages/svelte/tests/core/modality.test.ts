// @vitest-environment jsdom
import { it, expect, afterEach } from 'vitest';
import { focusModality } from '$lib/core/modality.js';

let release: (() => void) | undefined;
afterEach(() => {
	release?.();
	document.body.replaceChildren();
});

const press = (el: Element): boolean =>
	el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
const key = (el: Element, k: string): boolean =>
	el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

it('marks a press anywhere in the document, keeps it through typing, and clears it on a Tab that moves the focus or a key on a button', () => {
	const root = document.createElement('div');
	const outside = document.createElement('button');
	document.body.append(root, outside);
	release = focusModality(root);

	expect(root.hasAttribute('data-qm-pointer')).toBe(false);
	press(outside);
	expect(root.hasAttribute('data-qm-pointer')).toBe(true);
	key(root, 'a');
	key(root, 'Enter');
	expect(root.hasAttribute('data-qm-pointer')).toBe(true);
	key(root, 'Tab');
	key(root, 'a');
	outside.focus();
	expect(root.hasAttribute('data-qm-pointer')).toBe(true);
	outside.blur();
	key(root, 'Tab');
	outside.focus();
	expect(root.hasAttribute('data-qm-pointer')).toBe(false);

	const button = root.appendChild(document.createElement('button'));
	press(button);
	key(button, 'Shift');
	expect(root.hasAttribute('data-qm-pointer')).toBe(true);
	key(button, 'Enter');
	expect(root.hasAttribute('data-qm-pointer')).toBe(false);

	press(root);
	release();
	release = undefined;
	expect(root.hasAttribute('data-qm-pointer')).toBe(false);
	press(root);
	expect(root.hasAttribute('data-qm-pointer')).toBe(false);
});
