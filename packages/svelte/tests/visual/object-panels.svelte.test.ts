// @vitest-environment jsdom
// A card kind declaring no `ui.groups` draws each top-level object as a panel.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { cut } from '../helpers/fixtures.js';
import { mountEditor, settle, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['title', 'contact'], ['credits']);

afterEach(unmountAll);

// A seed carries one card of each declared kind, after `document`.
function credits() {
	const doc = q.seedDocument();
	const at = doc.cards.findIndex((c) => c.kind === 'credits');
	const mounted = mountEditor(q, doc);
	const card = mounted.target.querySelectorAll<HTMLElement>('.qm-card')[at + 1];
	return { q, mounted, card, at };
}

const headers = (card: HTMLElement) => [
	...card.querySelectorAll<HTMLButtonElement>('.qm-group-header')
];

function panel(card: HTMLElement, label: string): HTMLElement {
	return headers(card)
		.find((h) => h.textContent?.includes(label))!
		.closest<HTMLElement>('.qm-group')!;
}

describe('a card grouped by top-level objects', () => {
	it('opens one panel at a time, and closes the open one on its own header', () => {
		const { card } = credits();
		const expanded = () => headers(card).map((h) => h.getAttribute('aria-expanded'));
		headers(card)[1].click();
		flushSync();
		expect(expanded()).toEqual(['false', 'true']);
		headers(card)[1].click();
		flushSync();
		expect(expanded()).toEqual(['false', 'false']);
	});

	it('flags a closed panel holding a diagnostic, and links the message once open', () => {
		const doc = q.seedDocument();
		const at = doc.cards.findIndex((c) => c.kind === 'credits');
		const { target } = mountEditor(q, doc, {
			diagnostics: [
				{
					severity: 'error',
					code: 'validation::type_mismatch',
					path: `cards.credits[${at}].rights.holder`,
					message: 'holder is wrong'
				}
			]
		});
		const card = target.querySelectorAll<HTMLElement>('.qm-card')[at + 1];
		const rights = panel(card, 'Rights');
		expect(rights.querySelector('.qm-group-flag')).not.toBeNull();
		expect(panel(card, 'Publisher').querySelector('.qm-group-flag')).toBeNull();

		rights.querySelector<HTMLButtonElement>('.qm-group-header')!.click();
		flushSync();
		expect(rights.querySelector('.qm-group-flag')).toBeNull();
		const list = rights.querySelector<HTMLElement>('.qm-diag-list')!;
		const control = list.parentElement!.querySelector<HTMLElement>('[aria-invalid="true"]')!;
		expect(control.getAttribute('aria-errormessage')).toBe(list.id);
		expect(control.getAttribute('aria-describedby')?.split(' ')).toContain(list.id);
	});

	it('opens a closed panel for a landing on a property inside it', async () => {
		const { mounted, card, at } = credits();
		await mounted.editor.focusField(`cards.credits[${at}].rights.holder`);
		await settle();
		const rights = panel(card, 'Rights');
		expect(rights.querySelector('.qm-group-header')?.getAttribute('aria-expanded')).toBe('true');
		expect(rights.querySelector<HTMLElement>('.qm-group-panel')?.inert).toBe(false);
		expect(rights.querySelector('[data-qm-prop="holder"]')?.contains(document.activeElement)).toBe(
			true
		);
		expect(mounted.errors).toHaveLength(0);
		expect(
			panel(card, 'Publisher').querySelector('.qm-group-header')?.getAttribute('aria-expanded')
		).toBe('false');
	});
});
