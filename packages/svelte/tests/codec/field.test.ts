// @vitest-environment jsdom
// The standalone prose leaf: the caret survives own-edits through the PM StepMap; an external
// content change re-hydrates and the leaf's own edit does not; a narrowed field holds over a
// value upstream's one-line rule refuses, and releases once it fits.
import { describe, it, expect, beforeEach } from 'vitest';
import { EditorView } from 'prosemirror-view';
import { Selection, TextSelection } from 'prosemirror-state';
import { createField, pmToContent } from '$lib/core/codec';
import type { FieldController } from '$lib/core/codec';
import type { Content, Document } from '@quillmark/wasm';
import { undo } from 'prosemirror-history';
import {
	mount,
	quill,
	example,
	normalize,
	md,
	viewOf,
	press,
	literal,
	withUnknownIsland
} from './_util.js';

describe('field-level reconciliation', () => {
	let doc: Document;
	beforeEach(() => {
		doc = example();
	});

	it('applyExternal re-hydrates on a foreign edit; own edit does not', () => {
		const field = createField({
			doc,
			quill: quill(),
			addr: { field: 'title' },
			container: mount()
		});
		const view = viewOf(field);

		// The field's own edit: applyExternal must not re-hydrate (no divergence).
		view.dispatch(view.state.tr.insertText('Q', 1));
		const afterOwn = view.state.doc;
		field.applyExternal();
		expect(view.state.doc).toBe(afterOwn); // same state object → no re-hydrate

		// A foreign edit straight to the content (another source), then applyExternal.
		doc.apply({ field: 'title' }, { steps: [{ splice: { at: 0, insert: 'EXT ' } }] });
		field.applyExternal();
		expect(view.state.doc.textContent.startsWith('EXT ')).toBe(true);
		expect((field.getContent() as { text: string }).text.startsWith('EXT ')).toBe(true);
		field.destroy();
	});

	it('lands a remote edit as one step outside history, the caret mapped through its delta', () => {
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		const view = viewOf(field);
		field.setCaret(4);
		view.dispatch(view.state.tr.insertText('mine', view.state.selection.head));
		const delta = { ops: [{ insert: 'theirs ' }] };
		doc.apply({}, { steps: [{ splice: { at: 0, insert: 'theirs ' } }] });
		const mounted = view.state;
		field.applyExternal(delta);
		expect(view.state).not.toBe(mounted);
		expect(field.selectionRange()).toEqual({ from: 15, to: 15 });
		undo(view.state, view.dispatch);
		const text = field.getContent().text;
		expect(text.startsWith('theirs ')).toBe(true);
		expect(text.includes('mine')).toBe(false);
		field.destroy();
	});

	it('gives a block an Enter opens the id the store minted for it', () => {
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		const view = viewOf(field);
		const nodeIds = (): unknown[] => {
			const ids: unknown[] = [];
			view.state.doc.descendants((node) => {
				const leaf = node.isTextblock || node.type.name === 'horizontal_rule';
				if (node.type.name === 'island_block') ids.push(node.attrs.block);
				else if (leaf) ids.push(node.attrs.id);
				else return true;
				return false;
			});
			return ids;
		};
		const stored = () => field.getContent().blocks.map((b) => b.id);
		const before = stored();
		field.setCaret(4);
		press(view, 'Enter');
		const after = stored();
		expect(after.length).toBe(before.length + 1);
		expect(nodeIds()).toEqual(after);
		field.destroy();
	});
});

describe('the hold on a body over what no node holds', () => {
	const body = (doc: Document, holds: boolean[]) =>
		createField({
			doc,
			quill: quill(),
			addr: {},
			container: mount(),
			onHold: (held) => holds.push(held)
		});

	/** A body over `value` holds, and a keystroke dispatched on it leaves the stored body as
	 *  it was. */
	const held = (value: Content): void => {
		const doc = example();
		doc.replace({}, value);
		const before = JSON.stringify(doc.documentCard.body);
		const holds: boolean[] = [];
		const field = body(doc, holds);
		const view = viewOf(field);
		expect(holds).toEqual([true]);
		expect(view.editable).toBe(false);
		view.dispatch(view.state.tr.insertText('Z', Selection.atStart(view.state.doc).from));
		expect(JSON.stringify(doc.documentCard.body)).toBe(before);
		field.destroy();
	};

	it('edits over a font family, a table cell’s included, keeping the family', () => {
		for (const markdown of [
			'lead <qm-span family="Carlito">set</qm-span>',
			'lead\n\n| <qm-span family="Carlito">a</qm-span> |\n|---|\n| b |'
		]) {
			const doc = example();
			doc.replace({}, md(markdown));
			const families = JSON.stringify(doc.documentCard.body.islands);
			const holds: boolean[] = [];
			const field = body(doc, holds);
			const view = viewOf(field);
			expect(holds, markdown).toEqual([]);
			expect(view.editable).toBe(true);
			view.dispatch(view.state.tr.insertText('Z', 1));
			expect(doc.documentCard.body.text).toBe(md(`Z${markdown}`).text);
			expect(doc.documentCard.body.marks).toEqual(md(`Z${markdown}`).marks);
			expect(JSON.stringify(doc.documentCard.body.islands)).toBe(families);
			field.destroy();
		}
	});

	it('holds over an island of a type this build does not know', () => {
		held(withUnknownIsland('Kept here.'));
	});
});

describe('the hold on a narrowed field', () => {
	const STRUCTURED = md('- one\n- two\n\npara ![i](a.png)');
	/** The transaction a keystroke dispatches, at the first text position. */
	const keystroke = (view: EditorView) =>
		view.dispatch(view.state.tr.insertText('Z', Selection.atStart(view.state.doc).from));
	const leaf = (doc: Document, field: string, holds: boolean[], plaintext = false) =>
		createField({
			doc,
			quill: quill(),
			addr: { field },
			container: mount(),
			inline: true,
			plaintext,
			onHold: (held) => holds.push(held)
		});

	it('releases when the value an external write leaves is inline, and then commits', () => {
		const doc = example();
		doc.unchecked.storeField('colophon', STRUCTURED);
		const holds: boolean[] = [];
		const field = leaf(doc, 'colophon', holds);
		const view = viewOf(field);
		expect(holds).toEqual([true]);
		expect(view.editable).toBe(false);
		expect(view.state.doc.firstChild?.type.name).toBe('bullet_list');
		keystroke(view);
		expect(doc.getStored('colophon')).toEqual(STRUCTURED);

		quill().writer(doc).set('colophon', 'plain');
		field.applyExternal();
		expect(holds).toEqual([true, false]);
		expect(view.editable).toBe(true);
		keystroke(view);
		expect(field.getContent().text).toBe('Zplain');
		field.destroy();
	});
});

describe('text fields fire no markdown input rules', () => {
	// A `**x**` rule reaching a text field would apply a strong mark and eat the
	// delimiters its author is entitled to. `plaintextSchema` declares no mark types, so
	// the rule is never built (`markdownInputRules` guards each on its type). The rule is
	// triggered the way a keystroke does: via `handleTextInput` with the char that
	// completes the pattern.
	function fireClosingStar(view: EditorView): unknown {
		const pos = view.state.selection.head;
		// `handleTextInput(view, from, to, text, deflt)`; the input-rules plugin
		// never calls `deflt`, so a no-op tr satisfies the type.
		return view.someProp('handleTextInput', (f) => f(view, pos, pos, '*', () => view.state.tr));
	}

	it('a text field does NOT fire the strong rule — delimiters and no-marks survive', () => {
		const doc = example();
		const before = quill().reader(doc).get('subtitle') as string;
		const field = createField({
			doc,
			quill: quill(),
			addr: { field: 'subtitle' }, // a one-line `text`
			container: mount(),
			plaintext: true,
			inline: true
		});
		const view = viewOf(field);
		view.dispatch(view.state.tr.insertText('**x*', 1)); // literal; the closing `*` fires the rule
		expect(fireClosingStar(view)).toBeFalsy(); // no rule to match → not intercepted
		view.dispatch(view.state.tr.insertText('*', view.state.selection.head));
		// The literal string, the field's rest form: no mark had anywhere to land.
		expect(literal(doc.getStored('subtitle'))).toBe(`**x**${before}`);
		field.destroy();
	});
});

describe('the mark chords', () => {
	// The keymap's toggles over a selection, pressed as the keyboard does; jsdom names no
	// platform, so `Mod` is Ctrl.
	const marksOf = (doc: Document): string[] =>
		((doc.getStored('colophon') as { marks?: { type: string }[] }).marks ?? []).map((m) => m.type);

	it('toggles strike on Mod-Shift-x and code on Mod-e', () => {
		const doc = example();
		const field = createField({
			doc,
			quill: quill(),
			addr: { field: 'colophon' },
			container: mount(),
			inline: true
		});
		const view = viewOf(field);
		view.dispatch(view.state.tr.insertText('word', 1));
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 5)));
		press(view, 'x', { ctrlKey: true, shiftKey: true });
		expect(marksOf(doc)).toEqual(['strike']);
		press(view, 'x', { ctrlKey: true, shiftKey: true });
		expect(marksOf(doc)).toEqual([]);
		press(view, 'e', { ctrlKey: true });
		expect(marksOf(doc)).toEqual(['code']);
		field.destroy();
	});

	it('commits every mark set over one range, in the order the store keeps', () => {
		const doc = example();
		const lost: string[] = [];
		const field = createField({
			doc,
			quill: quill(),
			addr: { field: 'colophon' },
			container: mount(),
			inline: true,
			onError: (e) => lost.push(e.code)
		});
		const view = viewOf(field);
		view.dispatch(view.state.tr.insertText('word', 1));
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 5)));
		const { strong, em, underline, strike, code } = view.state.schema.marks;
		// The schema's own order, which is not the store's for a pair like these first two.
		const set = [strong, em, underline, strike, code];
		for (const type of set) view.dispatch(view.state.tr.addMark(1, 5, type.create()));

		expect(lost).toEqual([]);
		expect(marksOf(doc)).toHaveLength(set.length);
		const projected = pmToContent(view.state.doc);
		expect(projected.marks).toEqual(normalize(projected).marks);
		// A later edit to the field still lands.
		view.dispatch(view.state.tr.insertText('!', 5));
		expect((doc.getStored('colophon') as { text: string }).text).toBe('word!');
		expect(lost).toEqual([]);
		field.destroy();
	});
});

describe('a default the leaf holds', () => {
	const said = (text: string) => ({
		text,
		blocks: [{ id: 'b0', kind: 'para' as const }]
	});

	it('is held unwritten, re-seated by a new one, and taken whole by the first edit', () => {
		const doc = example();
		const field = createField({
			doc,
			quill: quill(),
			addr: { field: 'colophon' },
			container: mount(),
			inline: true,
			fallback: said('Old')
		});
		const view = viewOf(field);
		expect(view.state.doc.textContent).toBe('Old');
		expect(view.dom.hasAttribute('data-default')).toBe(true);

		// A retype's new default re-seats the unset leaf, and writes nothing.
		field.setFallback(said('New'));
		expect(view.state.doc.textContent).toBe('New');
		expect(literal(doc.getStored('colophon'))).toBeUndefined();

		view.dispatch(view.state.tr.insertText('!', view.state.doc.content.size - 1));
		expect((doc.getStored('colophon') as { text: string }).text).toBe('New!');
		expect(view.dom.hasAttribute('data-default')).toBe(false);

		// A written leaf keeps what it holds whatever default arrives.
		field.setFallback(said('Other'));
		expect(view.state.doc.textContent).toBe('New!');
		field.destroy();
	});
});

describe('anchor insertion', () => {
	/** The `anchor` identity marks of the stored body content, `id` lifted out of `attrs`. */
	function bodyAnchors(doc: Document): { id: string; start: number; end: number }[] {
		return doc.documentCard.body.anchors ?? [];
	}

	it('a duplicate id is a no-op; removeAnchor drops the anchor', () => {
		const doc = example();
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		field.insertAnchor('a1', 3);
		field.insertAnchor('a1', 5); // same id → ignored (unique + invariant, 0.97 policy)
		expect(bodyAnchors(doc)).toHaveLength(1);
		field.removeAnchor('a1');
		expect(bodyAnchors(doc)).toHaveLength(0);
		field.destroy();
	});

	it('an anchor inside a wider deletion comes back at its own range, through two undos', () => {
		const doc = example();
		const field = createField({ doc, quill: quill(), addr: {}, container: mount() });
		const view = viewOf(field);
		const text = doc.documentCard.body.text;
		field.insertAnchor('a1', 2, 5);
		view.dispatch(view.state.tr.delete(2, 8));
		view.dispatch(view.state.tr.insertText('X', 1));
		expect(bodyAnchors(doc)).toEqual([]);
		undo(view.state, view.dispatch);
		expect(bodyAnchors(doc)).toEqual([]);
		undo(view.state, view.dispatch);
		expect(doc.documentCard.body.text).toBe(text);
		expect(bodyAnchors(doc)).toEqual([{ id: 'a1', start: 2, end: 5 }]);
		field.destroy();
	});
});

describe('createField accessible name (a11y follow-up)', () => {
	it('states a textbox as the leaf edits, one line taking its direction from its text', () => {
		const doc = example();
		const line = createField({
			doc,
			quill: quill(),
			addr: { field: 'title' },
			container: mount(),
			inline: true,
			label: 'Title'
		});
		const body = createField({ doc, quill: quill(), addr: {}, container: mount() });
		for (const [field, multiline, dir] of [
			[line, 'false', 'auto'],
			[body, 'true', null]
		] as const) {
			expect(viewOf(field).dom.getAttribute('role')).toBe('textbox');
			expect(viewOf(field).dom.getAttribute('aria-multiline')).toBe(multiline);
			expect(viewOf(field).dom.getAttribute('dir')).toBe(dir);
			field.destroy();
		}
	});
});

// The ghost is chrome: it decorates an empty leaf, never enters the document, and
// moves without an edit. `setPlaceholder` is what a retyped card uses to take its
// new kind's wording; the leaf is keyed by card id, so it cannot remount to pick
// one up.
describe('the empty-leaf ghost', () => {
	const ghostOf = (f: FieldController): string | null =>
		viewOf(f).dom.querySelector('.qm-prose-placeholder')?.getAttribute('data-placeholder') ?? null;

	/** A freshly added card's body: empty, which the seeded document body is not.
	 *  This is the very leaf the fallback exists for. */
	function emptyBodyDoc(): Document {
		const q = quill();
		const doc = example();
		const card = q.seedCard('note', doc.seedOverlay('note'));
		doc.unchecked.insertCard(card!, doc.cardCount);
		return doc;
	}
	/** The card just added: the last one, whatever the document held ahead of it. */
	const cardBody = (doc: Document) => ({ card: doc.cardCount - 1 });

	function emptyBody(doc: Document, placeholder?: string): FieldController {
		return createField({
			doc,
			quill: quill(),
			addr: cardBody(doc),
			container: mount(),
			placeholder
		});
	}

	it('decorates an empty leaf with the ghost, and no leaf without one', () => {
		const doc = emptyBodyDoc();
		expect(ghostOf(emptyBody(doc, 'Write…'))).toBe('Write…');
		expect(ghostOf(emptyBody(doc))).toBeNull();
		// Decoration only: a body that reads as empty stays empty in the store.
		expect(doc.cards.at(-1)!.body.text).toBe('');
	});
});

describe('an island edit on the op path', () => {
	const TABLE_MD = 'para\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\ntail';

	/** A body holding a block island between two paragraphs, mounted as a leaf. */
	function tableBody(doc: Document): FieldController {
		doc.replace({}, md(TABLE_MD));
		return createField({ doc, quill: quill(), addr: {}, container: mount() });
	}

	/** The block island node's PM position in `view`'s current doc. */
	function islandPos(view: EditorView): number {
		let pos = -1;
		view.state.doc.descendants((node, at) => {
			if (node.type.name === 'island_block') pos = at;
			return pos < 0;
		});
		if (pos < 0) throw new Error('no island node in the leaf');
		return pos;
	}

	it('deleting a block island and undoing it re-places the slot, keeping the anchors', () => {
		const doc = example();
		const field = tableBody(doc);
		const view = viewOf(field);
		field.insertAnchor('a1', 2);
		view.dispatch(view.state.tr.delete(islandPos(view), islandPos(view) + 1));
		expect(doc.documentCard.body.islands ?? []).toHaveLength(0);
		undo(view.state, view.dispatch);
		// The island comes back with its id, and the field's anchor is still there.
		expect(doc.documentCard.body.text).toBe(md(TABLE_MD).text);
		expect(doc.documentCard.body.islands?.map((i) => i.id)).toEqual(['isl-0']);
		expect(doc.documentCard.body.anchors?.map((a) => a.id)).toEqual(['a1']);
		field.destroy();
	});
});
