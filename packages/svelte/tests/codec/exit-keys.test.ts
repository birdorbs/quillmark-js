// @vitest-environment jsdom
// The body's last link: Tab and Shift-Tab held where no surface took them, and Escape
// as the keyboard's way out. The held keys are driven through `bodyKeymap`, so the link is
// under test at its place in the chain; the way out through a mounted view's own keydown,
// since what it decides is whether the browser gets the key.
import { describe, it, expect, afterEach } from 'vitest';
import { EditorView } from 'prosemirror-view';
import { EditorState } from 'prosemirror-state';
import {
	DEFAULT_LEAVE_STRINGS,
	blockSchema,
	bodyKeymap,
	plainSchema,
	proseLeafPlugins
} from '$lib/core/codec';
import { startOf } from './_util.js';

const keys = bodyKeymap(blockSchema);
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

describe('Tab stays in the body', () => {
	it.each([
		['a paragraph', 'a', 0],
		['a heading', '# a', 0],
		['a paragraph under a heading', '# h\n\nb', 1]
	])('in %s, Tab and Shift-Tab are claimed and change nothing', (_name, markdown, index) => {
		const state = startOf(markdown, index);
		for (const key of ['Tab', 'Shift-Tab']) {
			let changed = false;
			expect(keys[key](state, () => (changed = true))).toBe(true);
			expect(changed).toBe(false);
		}
	});

	it('a plain leaf binds neither, its Tab being field navigation', () => {
		const plain = bodyKeymap(plainSchema);
		expect(plain['Tab']).toBeUndefined();
		expect(plain['Shift-Tab']).toBeUndefined();
	});
});

describe('Escape hands the next Tab to the browser', () => {
	const live: (() => void)[] = [];
	afterEach(() => live.splice(0).forEach((off) => off()));

	/** A focused body leaf over `markdown`, the caret in its `index`-th textblock. */
	function mounted(markdown: string, index = 0) {
		const at = startOf(markdown, index);
		const state = EditorState.create({
			doc: at.doc,
			selection: at.selection,
			plugins: proseLeafPlugins(blockSchema, { inline: false })
		});
		const host = document.body.appendChild(document.createElement('div'));
		const view = new EditorView(host, { state });
		view.focus();
		live.push(() => {
			view.destroy();
			host.remove();
		});
		const hint = host.querySelector<HTMLElement>('.qm-leave-hint')!;
		return { view, hint, doc: state.doc };
	}
	/** Press `key` on the view. True where the view left the key to the browser. */
	const left = (view: EditorView, key: string, init: KeyboardEventInit = {}): boolean =>
		view.dom.dispatchEvent(
			new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
		);

	it('names the way out in the editable’s description, and draws nothing', () => {
		const { view, hint } = mounted('a');
		expect(view.dom.getAttribute('aria-describedby')?.split(' ')).toContain(hint.id);
		expect(hint.textContent).toBe(DEFAULT_LEAVE_STRINGS.leaveHint);
		expect(hint.getAttribute('role')).toBeNull();
	});

	it('keeps the description beside the leaf’s own as an update rewrites them', () => {
		const { view, hint } = mounted('a');
		view.dom.setAttribute('aria-describedby', 'note');
		view.dispatch(view.state.tr.insertText('b'));
		expect(view.dom.getAttribute('aria-describedby')).toBe(`note ${hint.id}`);
	});

	it.each([
		['Tab', {}],
		['Shift-Tab', { shiftKey: true }]
	])('leaves %s to the browser after Escape, the focus kept until then', (_name, init) => {
		const { view, doc } = mounted('a');
		expect(left(view, 'Tab', init)).toBe(false);
		expect(left(view, 'Escape')).toBe(false);
		expect(view.hasFocus()).toBe(true);
		expect(left(view, 'Shift', init)).toBe(true);
		expect(left(view, 'Tab', init)).toBe(true);
		expect(view.state.doc.eq(doc)).toBe(true);
	});

	it('stops a held-down Shift-Tab at the top level', () => {
		const held = mounted('- a', 0);
		expect(left(held.view, 'Tab', { shiftKey: true, repeat: true })).toBe(false);
		expect(held.view.state.doc.eq(held.doc)).toBe(true);
		const { view, doc } = mounted('- a', 0);
		expect(left(view, 'Tab', { shiftKey: true })).toBe(false);
		expect(view.state.doc.eq(doc)).toBe(false);
	});

	it('hands Tab back to the body on any other key, and on a blur', () => {
		const typed = mounted('a');
		left(typed.view, 'Escape');
		left(typed.view, 'ArrowRight');
		expect(left(typed.view, 'Tab')).toBe(false);

		const blurred = mounted('a');
		left(blurred.view, 'Escape');
		blurred.view.dom.dispatchEvent(new FocusEvent('blur'));
		expect(left(blurred.view, 'Tab')).toBe(false);
	});
});
