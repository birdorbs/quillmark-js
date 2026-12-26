// @vitest-environment jsdom
// The editor's verbs as a host drives them: through `bind:this`, by `CardId` for a card and
// `DocPath` for a place, with the `onChange` a click reports.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { flushSync, tick } from 'svelte';
import type { Document, Quill } from '@quillmark/wasm';
import { addrForFieldPath } from '$lib/core/address.js';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { humanize } from '$lib/visual/structure';
import { cut, example } from '../helpers/fixtures.js';
import {
	caret,
	field,
	leaf,
	mountEditor,
	openField,
	press,
	settle,
	type,
	unmountAll,
	washHost
} from '../helpers/surface.svelte.js';

const q = cut(
	['authors', 'signature_block', 'keywords', 'font_size', 'issued', 'tracking_id'],
	['section', 'note']
);

afterEach(() => {
	unmountAll();
	vi.restoreAllMocks();
});

const slots = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>('.qm-card-slot')];
const leafKeys = (slot: HTMLElement) =>
	[...slot.querySelectorAll('[data-leaf-key]')].map((e) => e.getAttribute('data-leaf-key'));

describe('the card verbs', () => {
	it('insert, move, retype and remove, all reported as the click is', () => {
		const doc = example(q);
		const { target, editor, changes } = mountEditor(q, doc);
		// The example holds one card per declared kind; the verbs are asserted
		// against that count rather than a number pinned to the fixture's inventory.
		const seeded = slots(target).length;
		expect(seeded).toBeGreaterThan(0);
		const newId = `c${seeded}`;

		// The insert hands back the key, which is what a host tracking the new card
		// needs and the only thing the click path had no way to give it.
		const id = editor.insertCard('section');
		flushSync();
		expect(id).toBe(newId);
		expect(slots(target)).toHaveLength(seeded + 1);
		expect(changes.at(-1)).toEqual({
			source: 'structure',
			cardId: newId,
			path: `cards.section[${seeded}]`,
			op: { op: 'insert', at: seeded }
		});

		editor.moveCard(id!, -1);
		flushSync();
		expect(changes.at(-1)).toEqual({
			source: 'structure',
			cardId: newId,
			path: `cards.section[${seeded - 1}]`,
			op: { op: 'move', from: seeded, to: seeded - 1 }
		});
		expect(leafKeys(slots(target)[seeded - 1])).toContain(`${newId}:$body`);

		editor.setKind(id!, 'note');
		flushSync();
		expect(changes.at(-1)?.cardId).toBe(newId);

		editor.removeCard(id!);
		flushSync();
		expect(changes.at(-1)).toEqual({
			source: 'structure',
			cardId: newId,
			path: undefined,
			op: { op: 'remove', at: seeded - 1 }
		});
		expect(slots(target)).toHaveLength(seeded);
		expect(leafKeys(slots(target)[0])).toContain('c0:$body');
	});

	it('inserts at a given index, and clamps one outside the stack', () => {
		const { target, editor } = mountEditor(q, example(q));
		const seeded = slots(target).length;

		const first = editor.insertCard('section', 0);
		flushSync();
		expect(leafKeys(slots(target)[0])).toContain(`${first}:$body`);

		// Past the end lands at the end rather than throwing or dropping the card.
		const last = editor.insertCard('section', 99);
		flushSync();
		expect(leafKeys(slots(target)[seeded + 1])).toContain(`${last}:$body`);
	});

	it('focuses a leaf by its path', async () => {
		const { target, editor } = mountEditor(q, example(q));

		await editor.focusField('cards.section[0].body');
		await tick();

		const focused = document.activeElement;
		expect(slots(target)[0].contains(focused)).toBe(true);
		expect(focused?.closest('[data-leaf-key]')?.getAttribute('data-leaf-key')).toBe('c0:$body');
	});
});

/** Exactly two cards of `kind`, the smallest stack a reorder is visible in. */
function twoCards(q: Quill, kind: string): Document {
	const doc = q.seedDocument();
	for (let i = doc.cardCount - 1; i >= 0; i--) doc.removeCard(i);
	for (const at of [0, 1]) {
		const card = q.seedCard(kind, doc.seedOverlay(kind));
		if (!card) throw new Error(`fixture drift: the quill seeds no ${kind} card`);
		doc.unchecked.insertCard(card, at);
	}
	return doc;
}
const twoSections = (q: Quill): Document => twoCards(q, 'section');

// An address is positional, so after a move the one a host captured names the other card, while
// `cardId` still names the one that moved. The commit-error map keys on it too.
describe('a reorder through the card control', () => {
	/** Focus a card's body leaf where PM listens: on the view's own element, and focus
	 *  does not bubble. */
	function focusBody(slot: HTMLElement): void {
		slot
			.querySelector('[data-leaf-key$="$body"] .ProseMirror')!
			.dispatchEvent(new FocusEvent('focus'));
		flushSync();
	}
	function moveDown(slot: HTMLElement): void {
		slot.querySelectorAll<HTMLButtonElement>('.qm-card-reorder button')[1].click();
		flushSync();
	}
	const refusal = (slot: HTMLElement) => slot.querySelector<HTMLElement>('.qm-diag-line');

	it('moves the key with the card and leaves the address behind', () => {
		const { target, changes, active } = mountEditor(q, twoSections(q));
		expect(slots(target)).toHaveLength(2);

		focusBody(slots(target)[0]);
		const captured = active.at(-1)!;
		expect(captured).toEqual({ field: 'cards.section[0].body', cardId: 'c0' });

		moveDown(slots(target)[0]);
		// The path names the card, not the body leaf inside it: a card op is about the card.
		expect(changes.at(-1)).toEqual({
			source: 'structure',
			cardId: 'c0',
			path: 'cards.section[1]',
			op: { op: 'move', from: 0, to: 1 }
		});

		const after = slots(target);
		const staleIndex = addrForFieldPath(captured.field)!.card as number;
		expect(leafKeys(after[staleIndex])).toContain('c1:$body');
		expect(leafKeys(after[1])).toContain(`${captured.cardId}:$body`);
	});

	it('keeps the focus on a move button that reaches its edge, inert and out of the tab order', () => {
		const { target, changes } = mountEditor(q, twoSections(q));
		const moveUp = slots(target)[1].querySelector<HTMLButtonElement>('.qm-card-reorder button')!;
		moveUp.focus();
		moveUp.click();
		flushSync();
		expect(slots(target)[0].contains(moveUp)).toBe(true);
		expect(document.activeElement).toBe(moveUp);
		expect(moveUp.getAttribute('aria-disabled')).toBe('true');
		expect(moveUp.tabIndex).toBe(-1);

		const moves = changes.length;
		moveUp.click();
		flushSync();
		expect(changes).toHaveLength(moves);
	});

	it('carries a refused commit with the card, not with the index', () => {
		// `credits` carries the fixture's card-side `integer` (`rights.year`), whose input
		// hands an entry outside its grammar to the writer, which refuses it.
		const q = cut(['title'], ['section', 'credits']);
		const { target } = mountEditor(q, twoCards(q, 'credits'));

		const wants = DEFAULT_VISUAL_STRINGS.diagTypeMismatch('integer');
		const year = [...slots(target)[0].querySelectorAll('label')].find(
			(l) => l.textContent?.trim() === 'Year'
		)!;
		type(document.getElementById(year.htmlFor) as HTMLInputElement, '20x6');
		expect(refusal(slots(target)[0])?.textContent).toContain(wants);
		expect(refusal(slots(target)[1])).toBeNull();

		moveDown(slots(target)[0]);
		const after = slots(target);
		expect(refusal(after[0])).toBeNull();
		expect(refusal(after[1])?.textContent).toContain(wants);
		expect(leafKeys(after[1])).toContain('c0:edition');
	});
});

// A document's scalar fields are its front matter, and the preview reports a region for
// them (`session.regions()` names `main.signature_block` beside `main.body`), so a
// landing that reached content leaves only covered the smaller half of the bridge.
describe('the landing verbs over a form control', () => {
	it('focuses a text field, revealing the collapsed group holding it', async () => {
		const { target, editor, errors } = mountEditor(q, example(q));

		// `meta` is not the initially-expanded group, so the control starts inside
		// an `inert` panel: the reveal is half of the landing, not a nicety.
		const header = [...target.querySelectorAll<HTMLElement>('.qm-group-header')].find((h) =>
			h.textContent?.includes('Metadata')
		);
		expect(header?.getAttribute('aria-expanded')).toBe('false');

		await editor.focusField('main.tracking_id');
		await tick();

		expect(header?.getAttribute('aria-expanded')).toBe('true');
		// The leaf the field's own label names, inside the panel the reveal opened: the
		// same place a click on that label lands, which is the point of the two reading
		// one function.
		const focused = document.activeElement as HTMLElement;
		expect(focused.classList.contains('ProseMirror')).toBe(true);
		const panel = document.getElementById(header!.getAttribute('aria-controls')!);
		expect(panel?.contains(focused)).toBe(true);
		const label = document.getElementById(focused.getAttribute('aria-labelledby') ?? '');
		expect(label?.textContent).toContain('Tracking id');
		expect(panel?.contains(label)).toBe(true);
		expect(errors).toHaveLength(0);
	});

	it('reveals, scrolls to and washes a field without focusing it', async () => {
		const { target, editor, errors } = mountEditor(q, example(q));
		const header = [...target.querySelectorAll<HTMLElement>('.qm-group-header')].find((h) =>
			h.textContent?.includes('Metadata')
		);
		// jsdom lays nothing out: every box stands below the window, so a reveal has to scroll down.
		const below = new DOMRect(0, window.innerHeight * 2, 100, 20);
		const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(below);
		const trips: ScrollToOptions[] = [];
		const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(((o: ScrollToOptions) => {
			trips.push(o);
		}) as typeof window.scrollBy);
		const before = document.activeElement;

		await editor.revealField('main.tracking_id');
		await tick();
		rect.mockRestore();
		scroll.mockRestore();

		expect(header?.getAttribute('aria-expanded')).toBe('true');
		expect(document.activeElement).toBe(before);
		expect(trips.some((t) => (t.top ?? 0) > 0)).toBe(true);
		expect(errors).toHaveLength(0);
	});

	it('reports the focused control as the active leaf, as a prose leaf reports', async () => {
		const { editor, active } = mountEditor(q, example(q));

		await editor.focusField('main.tracking_id');
		await tick();
		expect(active.at(-1)).toEqual({ field: 'main.tracking_id', cardId: 'main' });

		// An array of `richtext`: the element is a PM view with no controller of its own,
		// and the report is the wrapper's bubbling `focusin` like every other control's.
		await editor.focusField('main.keywords');
		await tick();
		expect(active.at(-1)).toEqual({ field: 'main.keywords[0]', cardId: 'main' });
	});

	it('lands a preview hit on a control by focusing it, placing no caret', async () => {
		const { editor, errors } = mountEditor(q, example(q));

		// A `pos` a control has no coordinate to spend: the field is revealed and
		// focused, which is the whole of what a click on plate-placed ink can mean.
		await editor.setCaret({ field: 'main.font_size', pos: 3 });
		await tick();

		expect(document.activeElement?.tagName).toBe('INPUT');
		expect(errors).toHaveLength(0);
	});
});

// An array element address (`main.keywords[0]`) is a granularity `Addr` cannot name
// and the registry is not keyed at: the ladder reads the trailing index segment under
// a field the schema declares an array, reveals the parent, and takes the row.
describe('a landing on an array element', () => {
	it('takes the row the address names rather than the first', async () => {
		const { editor, errors } = mountEditor(q, example(q));

		await editor.setCaret({ field: 'main.keywords[1]', pos: 4 });
		await tick();

		// The element's own accessible name is `label` + its 1-based index, so this
		// distinguishes the row from the one a bare `focusField` would land on.
		expect(document.activeElement?.getAttribute('aria-label')).toBe('Keywords 2');
		expect(errors).toHaveLength(0);
	});

	it('places the caret at the offset the compile resolved, inside the row', async () => {
		const { editor, errors } = mountEditor(q, example(q));

		// `keywords[0]` is `*Paper* handling`: 14 USV of content, the markup stripped.
		// USV 3 is inside the emphasized word, so a caret that landed on the row and
		// guessed would sit at 0 in some other text node.
		await editor.setCaret({ field: 'main.keywords[0]', pos: 3, granularity: 'cluster' });
		await tick();

		expect(document.activeElement?.getAttribute('aria-label')).toBe('Keywords 1');
		expect(caret()).toEqual({ text: 'Paper', offset: 3 });
		expect(errors).toHaveLength(0);
	});
});

describe('a verb handed a target the surface does not hold', () => {
	it('no-ops and reports target-unknown at dev, for a card and for a path', async () => {
		const { target, editor, changes, errors } = mountEditor(q, example(q));

		editor.removeCard('c99');
		editor.moveCard('c99', 1);
		const seeded = slots(target).length;
		editor.setKind('c99', 'section');
		await editor.focusField('main.no_such_field');
		flushSync();

		// Nothing moved and nothing was reported as a change: the document is untouched.
		expect(slots(target)).toHaveLength(seeded);
		expect(changes).toHaveLength(0);
		expect(errors.map((e) => e.code)).toEqual(Array(4).fill('target-unknown'));
		expect(errors.every((e) => e.severity === 'dev')).toBe(true);
		expect(errors.at(-1)?.path).toBe('main.no_such_field');
	});
});
const title = (slot: HTMLElement) => leaf(slot.querySelector<HTMLElement>('.qm-card-header')!);
const remove = (slot: HTMLElement) => slot.querySelector<HTMLButtonElement>('.qm-card-delete')!;

// A delete takes the node holding the focus with it, which leaves the focus on the page's
// body; the card beside it is where a keyboard user deleting a run of cards goes next.
describe('the focus a card delete held', () => {
	it('goes to the title of the card before it', async () => {
		const { target } = mountEditor(q, twoSections(q));
		const second = slots(target)[1];
		title(second).focus();
		remove(second).click();
		await settle();
		expect(document.activeElement).toBe(title(slots(target)[0]));
	});

	it('goes to the card that took the place of the first, and then to the add strip', async () => {
		const { target } = mountEditor(q, twoSections(q));
		title(slots(target)[0]).focus();
		remove(slots(target)[0]).click();
		await settle();
		expect(slots(target)).toHaveLength(1);
		expect(document.activeElement).toBe(title(slots(target)[0]));

		remove(slots(target)[0]).click();
		await settle();
		expect(slots(target)).toHaveLength(0);
		expect(document.activeElement?.classList.contains('qm-add-btn')).toBe(true);
	});
});

// The strip's add is a request to write in the card it makes. A host's `insertCard` is
// not: the host holds the focus it means to, and an insert behind it moves none.
describe('a card the add strip makes', () => {
	it('takes the focus at its first field, once the centring scroll has run', async () => {
		const { target } = mountEditor(q, twoSections(q));
		press([...target.querySelectorAll<HTMLElement>('.qm-add-btn')].at(-1)!, 'ArrowDown');
		const pick = [...document.querySelectorAll<HTMLElement>('.qm-menu-item')].find(
			(el) => el.textContent?.trim() === humanize('section')
		)!;
		pick.click();
		flushSync();

		const heading = field(slots(target)[2], 'Heading').querySelector('.ProseMirror');
		await vi.waitFor(() => expect(document.activeElement).toBe(heading));
		// The open menu locks the body's scroll and restores it on a timer that must not
		// outlive the environment.
		await new Promise((settled) => setTimeout(settled, 50));
	});
});

// A wash on its own marks a change that arrived from elsewhere, so the verb moves nothing.
describe('washField', () => {
	it('washes the field and leaves the caret where it was', async () => {
		const { target, editor, errors } = mountEditor(q, example(q));
		openField(target, q.schema.main, 'authors');
		const body = target.querySelector<HTMLElement>('[data-leaf-key$="$body"] [contenteditable]')!;
		body.focus();

		editor.washField('main.authors');
		await tick();

		expect(washHost(target)?.className).toContain('qm-array-rows');
		expect(document.activeElement).toBe(body);
		expect(errors).toHaveLength(0);
	});

	it('reports a path naming no field', () => {
		const { editor, errors } = mountEditor(q, example(q));

		editor.washField('main.nope');

		expect(errors.map((e) => e.code)).toEqual(['target-unknown']);
	});
});
