// @vitest-environment jsdom
// References across the cards of a document: what `@` lists of the other cards, the label a pick
// writes where the thing it names stands, the words a reference draws, and a copy's label.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync, tick } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { AllSelection, Selection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { DEFAULT_REF_STRINGS as S } from '$lib/core/codec';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import { type } from '../codec/_util.js';
import { activeView, mountInner, press, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const paper = quillFromYaml(`quill:
  name: treatise
  version: 1.0.0
  backend: typst
  description: Sections and theorems.
typst:
  plate_file: plate.typ
schema:
  document:
    title: {}
    body: {}
    fields:
      terms:
        type: array
        items:
          type: richtext
  section:
    title: {}
    body: {}
    fields:
      lead:
        type: richtext
  theorem:
    title: {}
    body: {}
  aside:
    body: {}
`);

const PAPER = `# section :: The law

## Setup

$$a+b$$ {#eq:1}

See x

# theorem :: Pythagoras

$$c$$ {#eq:1}

Proof

# aside ::

Nothing.`;

const SECTION = 'Section';
const THEOREM = 'Theorem';

const settle = async () => {
	for (let i = 0; i < 4; i++) {
		await tick();
		flushSync();
	}
};

async function open(markdown: string) {
	const doc: Document = core.Document.parse(
		`~~~yaml\n$quill: treatise@1.0.0\n~~~\n\n${markdown}\n`
	);
	const { target, editor, changes } = mountInner(paper, doc);
	await settle();
	const viewOf = (el: HTMLElement): EditorView => {
		el.focus();
		flushSync();
		return activeView(editor);
	};
	/** The body leaf of card `i`. */
	const body = (i: number): EditorView =>
		viewOf(target.querySelectorAll<HTMLElement>('.qm-body-leaf .ProseMirror')[i + 1]!);
	return {
		doc,
		editor,
		target,
		changes,
		viewOf,
		body,
		markdown: (i: number): string => (core.exportMarkdown(doc.card(i).body) as string).trim(),
		/** Type ` @query` at the end of card `i`'s body. */
		async at(i: number, query = ''): Promise<EditorView> {
			const view = body(i);
			view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
			type(view, ` @${query}`);
			await settle();
			return view;
		},
		rows: () =>
			[...document.querySelectorAll('.qm-trigger-menu button')].map((row) =>
				['name', 'detail', 'end'].map(
					(part) => row.querySelector(`.qm-trigger-${part}`)?.textContent?.trim() ?? ''
				)
			),
		drawn: () =>
			[...target.querySelectorAll('[data-qm-island="ref"]')].map((el) => el.textContent!.trim())
	};
}

describe('`@` in a card', () => {
	it('lists every card with a printed title and what each holds, by its card', async () => {
		const { at, rows } = await open(PAPER.replaceAll(' {#eq:1}', ''));
		await at(2);
		expect(
			rows().map(([name, ...rest]) => [rest[1] === S.refRowKind('equation') || name, ...rest])
		).toEqual([
			['The law', '', SECTION],
			['Setup', 'The law', S.refRowKind('section')],
			[true, 'The law', S.refRowKind('equation')],
			['Pythagoras', '', THEOREM],
			[true, 'Pythagoras', S.refRowKind('equation')]
		]);
	});

	it('lists its own first, and nothing whose label means another thing here', async () => {
		const { at, rows } = await open(PAPER);
		await at(1);
		expect(rows().map(([, detail, kind]) => [detail, kind])).toEqual([
			['', S.refRowKind('equation')],
			['', SECTION],
			['The law', S.refRowKind('section')],
			['', THEOREM]
		]);
	});
});

describe('a pick of another card’s', () => {
	it('labels the card, and the reference draws its title as it changes', async () => {
		const { at, doc, drawn, markdown, changes, target, viewOf } = await open(PAPER);
		press((await at(0, 'pyth')).dom, 'Enter');
		await settle();
		expect(doc.card(1).label).toBe('theorem:pythagoras');
		expect(markdown(0)).toMatch(/See x \[@theorem:pythagoras\]$/);
		expect(changes.map(({ path }) => path)).toContain('cards.theorem[1]');
		expect(drawn()).toEqual([S.refNamed(THEOREM, 'Pythagoras')]);
		const title = viewOf(
			[...target.querySelectorAll<HTMLElement>('.ProseMirror')].find(
				(el) => el.textContent === 'Pythagoras'
			)!
		);
		title.dispatch(title.state.tr.insertText('On ', 1));
		await settle();
		expect(drawn()).toEqual([S.refNamed(THEOREM, 'On Pythagoras')]);
	});

	it('labels what the card holds, past every label of the document', async () => {
		const { at, doc, markdown, body } = await open(
			PAPER.replace('Proof', 'Proof\n\n## Setup {#sec:setup}')
		);
		const view = await at(1, 'setup');
		press(view.dom, 'ArrowDown', { cancelable: true });
		press(view.dom, 'Enter');
		await settle();
		expect(markdown(0)).toContain('## Setup {#sec:setup-2}');
		expect(JSON.stringify(doc.card(1).body)).toContain('sec:setup-2');
	});

	it.each([
		['a card', 0, 'pyth', 'theorem:pythagoras'],
		['what a card holds', 2, 'setup', 'sec:setup']
	])(
		'is taken back with the label it gave %s, and made again with it',
		async (_, from, query, label) => {
			const { at, doc, editor } = await open(PAPER);
			const view = await at(from, query);
			const before = doc.toMarkdown();
			press(view.dom, 'Enter');
			await settle();
			const after = doc.toMarkdown();
			expect(after).toContain(`{#${label}}`);
			expect(after).toContain(`@${label}`);
			editor.undo();
			await settle();
			expect(doc.toMarkdown()).toBe(before);
			expect(document.activeElement).toBe(view.dom);
			editor.redo();
			await settle();
			expect(doc.toMarkdown()).toBe(after);
			expect(document.activeElement).toBe(view.dom);
		}
	);

	it('is undone leaving a heading its own steps to take back', async () => {
		const { at, body, doc, editor } = await open(PAPER.replace('Nothing.', ''));
		const start = doc.toMarkdown();
		type(body(2), '## Aims');
		await settle();
		press((await at(0, 'aims')).dom, 'Enter');
		await settle();
		expect(doc.toMarkdown()).toContain('## Aims {#sec:aims}');
		for (let i = 0; i < 8 && doc.toMarkdown() !== start; i++) {
			editor.undo();
			await settle();
		}
		expect(doc.toMarkdown()).toBe(start);
	});
});

describe('a reference', () => {
	it('names its own card’s holder of a label, else the first in the document', async () => {
		const { drawn } = await open(
			`# section :: One {#sec:a}

See @sec:b

# section :: Two

## Mine {#sec:b}

See @sec:b and @sec:a

# section :: Three {#sec:b}`
		);
		expect(drawn()).toEqual(
			[
				[S.refKind('section'), 'Mine'],
				[S.refKind('section'), 'Mine'],
				[SECTION, 'One']
			].map(([kind, name]) => S.refNamed(kind!, name!))
		);
	});

	it('typed out by a card’s label is one, with no bibliography', async () => {
		const { body, markdown } = await open('# theorem :: P {#thm:p}\n\nx\n\n# section :: Q\n\nSee');
		const view = body(1);
		view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
		type(view, ' [@thm:q] [@thm:p]');
		expect(markdown(1)).toBe('See \\[@thm:q\\] [@thm:p]');
	});
});

describe('a label copied into another card', () => {
	const from = '# section :: One\n\n## Work {#sec:work}\n\n# section :: Two\n\nx';

	it.each([
		['is dropped while its first holder stands', false, '## Work'],
		['stays where that was cut', true, '## Work {#sec:work}']
	])('%s', async (_, cut, lands) => {
		const { body, markdown } = await open(from);
		const one = body(0);
		const all = new AllSelection(one.state.doc);
		const { dom } = one.serializeForClipboard(all.content());
		if (cut) one.dispatch(one.state.tr.setSelection(all).deleteSelection());
		await settle();
		const two = body(1);
		two.dispatch(two.state.tr.setSelection(new AllSelection(two.state.doc)));
		two.pasteHTML(dom.innerHTML, new Event('paste') as ClipboardEvent);
		expect(markdown(1)).toBe(lands);
	});

	it('goes with a heading dragged there', async () => {
		const { body, markdown } = await open(from);
		const one = body(0);
		one.dispatch(one.state.tr.setSelection(new AllSelection(one.state.doc)));
		const data = new Map<string, string>();
		const dataTransfer = {
			files: [],
			get types() {
				return [...data.keys()];
			},
			clearData: () => data.clear(),
			setData: (kind: string, value: string) => void data.set(kind, value),
			getData: (kind: string) => data.get(kind) ?? ''
		};
		const fire = (view: EditorView, name: string, pos: number) => {
			view.posAtCoords = () => ({ pos, inside: -1 });
			view.dom.dispatchEvent(
				Object.assign(new Event(name, { bubbles: true, cancelable: true }), {
					dataTransfer,
					clientX: 0,
					clientY: 0
				})
			);
		};
		const two = body(1);
		fire(one, 'dragstart', 2);
		fire(two, 'drop', two.state.doc.content.size);
		await settle();
		expect(markdown(0)).toBe('');
		expect(markdown(1)).toContain('## Work {#sec:work}');
	});
});
