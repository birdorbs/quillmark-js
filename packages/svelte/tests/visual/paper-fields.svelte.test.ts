// @vitest-environment jsdom
// A paper's fields past its body: an array of `richtext` rows, each holding its equations and its
// references through an edit, a split and a join, and its bibliography, a pill that opens a dialog.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { tick } from 'svelte';
import { Selection } from 'prosemirror-state';
import type { Content, Document } from '@quillmark/wasm';
import { proposalsBetween, type ReviewEvent } from '$lib/visual';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import { bibEntries } from '$lib/core/codec/bibtex';
import { runRefRow } from '$lib/core/codec/refs';
import { type as typeText } from '../codec/_util.js';
import {
	field,
	mountEditor,
	mountInner,
	press,
	settle,
	type,
	unmountAll
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const YAML = `quill:
  name: paper_fields
  version: 1.0.0
  backend: typst
  description: Index terms and a bibliography.
typst:
  plate_file: plate.typ
schema:
  document:
    bibliography:
      description: The works cited.
    fields:
      terms:
        type: array
        items:
          type: richtext
`;
const probe = () => quillFromYaml(YAML);
const cardsProbe = () =>
	quillFromYaml(`${YAML}  section:
    title:
    body:
    fields: {}
`);

function load(...terms: string[]): Document {
	const doc = core.Document.parse(['~~~', '$quill: paper_fields@1.0.0', '~~~', ''].join('\n'));
	doc.unchecked.storeField('terms', terms);
	return doc;
}

const stored = (doc: Document): string[] =>
	(doc.getStored('terms') as (Content | string)[]).map((row) =>
		typeof row === 'string' ? row : (core.exportMarkdown(row) as string).trim()
	);

const rows = (target: HTMLElement): HTMLElement[] => [
	...field(target, 'Terms').querySelectorAll<HTMLElement>('.ProseMirror')
];

describe('a richtext row', () => {
	it('joins the row under it with both rows’ equations', async () => {
		const doc = load('One $a$', 'Two $b$ [@smith]');
		const { target } = mountEditor(probe(), doc);
		press(rows(target)[1]!, 'Backspace');
		await tick();
		expect(stored(doc)).toEqual(['One $a$Two $b$ [@smith]']);
		expect(rows(target)[0]!.querySelectorAll('[data-qm-island]').length).toBe(3);
	});
});

/** A paste into the box a bibliography takes its works by, which is its last. */
function paste(scope: HTMLElement, text: string): void {
	const box = [...scope.querySelectorAll('textarea')].at(-1)!;
	box.value = text;
	box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
}

describe('a bibliography', () => {
	const ROE = '@book{roe,\n  title = {On Lines},\n  author = {Roe, Ann}\n}';
	const DOE = '@misc{doe, title = {Two}}';
	const NOTES = '@string{pub = {Press}}\n% kept\n';

	const file = (name: string, text: string) =>
		Object.assign(new File([text], name), { text: () => Promise.resolve(text) });

	const line = (scope: HTMLElement) => scope.querySelector<HTMLButtonElement>('.qm-bib-pill')!;

	function open(source?: string) {
		const doc = load('One');
		if (source !== undefined) doc.setBibliography(source);
		const { target } = mountEditor(probe(), doc);
		const scope = field(target, S.bibliographyLabel);
		line(scope).click();
		return {
			scope,
			stored: () => doc.bibliography,
			names: () =>
				[...scope.querySelectorAll('.qm-bib-row .qm-bib-words')].map((n) =>
					n.textContent!.replace(/\s+/g, ' ').trim()
				),
			button: (name: string) =>
				[...scope.querySelectorAll('button')].find(
					(b) => (b.getAttribute('aria-label') ?? b.textContent!).trim() === name
				)!,
			async choose(...files: File[]) {
				const input = scope.querySelector<HTMLInputElement>('input[type="file"]')!;
				Object.defineProperty(input, 'files', { value: files, configurable: true });
				input.dispatchEvent(new Event('change', { bubbles: true }));
				await settle();
			}
		};
	}

	const side = (scope: HTMLElement, name: string) =>
		[...scope.querySelectorAll<HTMLButtonElement>('[aria-pressed]')].find(
			(b) => b.textContent!.trim() === name
		)!;
	/** Show a source as its BibTeX, or as the form. */
	async function turn(scope: HTMLElement, name = S.bibliographyCode): Promise<void> {
		side(scope, name).click();
		await settle();
	}

	it('lists its works by name, and adds a pasted one after them', async () => {
		const { scope, stored, names, button } = open(ROE);
		expect(names()).toEqual(['Roe On Lines']);
		button(S.arrayAddTo(S.bibliographyLabel)).click();
		await settle();
		await turn(scope);
		paste(scope, DOE);
		await settle();
		expect(stored()).toBe(`${ROE}\n\n${DOE}\n`);
		expect(names()).toEqual(['Roe On Lines', 'Two']);
	});

	it('adds from a file only the works it does not hold, as one step', async () => {
		const { scope, stored, choose } = open(ROE);
		await choose(file('b.bib', `${ROE}\r\n${DOE}`));
		const added = `${ROE}\n\n${DOE}\n`;
		expect(stored()).toBe(added);
		await choose(file('b.bib', DOE));
		expect(stored()).toBe(added);
		expect(scope.querySelector('.qm-bib-note')!.textContent).toBe(S.bibliographyHeld);
		press(scope.querySelector<HTMLElement>('.qm-bib-summary')!, 'z', { ctrlKey: true });
		await tick();
		expect(stored()).toBe(ROE);
	});

	it('edits and removes one work, and leaves the rest of the source as it was', async () => {
		const { scope, stored, names, button } = open(`${NOTES}${ROE}\n\n${DOE}`);
		scope.querySelectorAll<HTMLElement>('.qm-bib-summary')[0]!.click();
		await tick();
		await turn(scope);
		const text = scope.querySelector<HTMLTextAreaElement>('.qm-bib-source')!;
		type(text as unknown as HTMLInputElement, ROE.slice(0, -1));
		await tick();
		expect(names()).toHaveLength(2);
		type(text as unknown as HTMLInputElement, ROE.replace('Lines', 'Edges'));
		await tick();
		expect(names()[0]).toBe('Roe On Edges');
		expect(stored()).toBe(`${NOTES}${ROE.replace('Lines', 'Edges')}\n\n${DOE}`);
		button(S.arrayRowAction(S.arrayRemove, 'Roe')).click();
		await settle();
		expect(stored()).toBe(`${NOTES}${DOE}`);
	});

	const rowAt = (scope: HTMLElement, k: number) =>
		scope.querySelectorAll<HTMLElement>('.qm-bib-summary')[k]!;
	const source = (scope: HTMLElement) =>
		scope.querySelector<HTMLTextAreaElement>('.qm-bib-source') as unknown as HTMLInputElement;
	const box = (scope: HTMLElement) =>
		scope.querySelector<HTMLTextAreaElement>('.qm-bib-box textarea') as unknown as HTMLInputElement;

	const cell = (scope: HTMLElement, name: string) =>
		scope.querySelector<HTMLInputElement>(`[data-qm-prop="${name}"] input`)!;
	const fill = (scope: HTMLElement, name: string, text: string) => type(cell(scope, name), text);

	it('keeps what is typed in the box while the list changes around it', async () => {
		const { scope, button, choose } = open(ROE);
		button(S.arrayAddTo(S.bibliographyLabel)).click();
		await settle();
		await turn(scope);
		type(box(scope), '@book{half');
		rowAt(scope, 0).click();
		await tick();
		rowAt(scope, 0).click();
		await tick();
		expect(box(scope).value).toBe('@book{half');
		await choose(file('b.bib', DOE));
		expect(box(scope).value).toBe('@book{half');
	});

	it('puts a removed work back once a later edit is taken back', async () => {
		const { scope, stored, names, button } = open(`${ROE}\n\n${DOE}`);
		button(S.arrayRowAction(S.arrayRemove, 'Roe')).click();
		await settle();
		rowAt(scope, 0).click();
		await tick();
		await turn(scope);
		type(source(scope), DOE.replace('Two', 'Three'));
		press(source(scope), 'z', { ctrlKey: true });
		await settle();
		expect(stored()).toBe(DOE);
		press(document.body, 'z', { ctrlKey: true });
		await settle();
		expect(names()).toEqual(['Roe On Lines', 'Two']);
		expect(stored()).toBe(`${ROE}\n\n${DOE}`);
	});

	it('keeps the row of a work whose text is broken or cleared', async () => {
		const { scope, stored, names, button } = open(`${ROE}\n\n${DOE}\n`);
		rowAt(scope, 0).click();
		await tick();
		await turn(scope);
		type(source(scope), ROE.slice(0, -1));
		(source(scope) as unknown as HTMLElement).dispatchEvent(new Event('blur'));
		await tick();
		expect(source(scope)).not.toBeNull();
		type(source(scope), 'roe');
		(source(scope) as unknown as HTMLElement).dispatchEvent(new Event('blur'));
		await tick();
		expect(names()).toEqual(['roe', 'Two']);
		button(S.arrayRowAction(S.arrayRemove, 'Two')).click();
		await settle();
		expect(names()).toEqual(['roe']);
		const text = source(scope);
		type(text, '');
		await tick();
		expect(stored()).toBeUndefined();
		expect(source(scope)).toBe(text);
	});

	it('answers a proposal with a change to the list it shows', async () => {
		const doc = load('One');
		doc.setBibliography(ROE);
		const events: ReviewEvent[] = [];
		const { target } = mountEditor(probe(), doc, {
			review: [{ id: 'p', field: 'document.bibliography', before: ROE, after: `${ROE}\n\n${DOE}` }],
			onReview: (e) => events.push(e)
		});
		await settle();
		const scope = field(target, S.bibliographyLabel);
		line(scope).click();
		scope.querySelector<HTMLElement>('.qm-bib-remove')!.click();
		await settle();
		expect(doc.bibliography).toBe(DOE);
		expect(scope.querySelectorAll('.qm-bib-row')).toHaveLength(1);
		expect(events).toEqual([{ id: 'p', action: 'dismiss' }]);
	});

	it('marks what the engine says of its text, and says it in the list', async () => {
		const { target } = mountEditor(probe(), load('One'), {
			diagnostics: [
				{
					severity: 'warning',
					code: 'bibliography::invalid',
					message: 'Dropped one entry',
					path: 'document.bibliography'
				}
			]
		});
		const scope = field(target, S.bibliographyLabel);
		expect(line(scope).textContent).toContain(S.groupFlagged);
		line(scope).click();
		await settle();
		expect(scope.querySelector('.qm-diag-list')!.textContent).toContain('Dropped one entry');
	});

	it('counts its works, and opens on the form while it holds none', async () => {
		const { scope, stored } = open();
		expect(line(scope).textContent!.trim()).toBe(S.bibliographyLabel);
		expect(document.activeElement).toBe(cell(scope, 'title'));
		await turn(scope);
		paste(scope, `${ROE}\n${DOE}`);
		await settle();
		expect(stored()).toBe(`${ROE}\n${DOE}\n`);
		expect(line(scope).textContent).toContain('2');
	});

	it('adds a work typed in the box as it shuts, and keeps there what names none', async () => {
		const { scope, stored, button } = open();
		await turn(scope);
		type(box(scope), 'refs.bib');
		button(S.bibliographyDone).click();
		await settle();
		expect(scope.querySelector('dialog')!.open).toBe(false);
		expect(stored()).toBeUndefined();
		line(scope).click();
		expect(box(scope).value).toBe('refs.bib');
		type(box(scope), DOE);
		button(S.bibliographyDone).click();
		await settle();
		expect(stored()).toBe(`${DOE}\n`);
	});

	it('adds a source from the form after the works it holds, and says how to cite it', async () => {
		const { scope, stored, names, button } = open(ROE);
		button(S.arrayAddTo(S.bibliographyLabel)).click();
		await settle();
		fill(scope, 'title', 'Alone on the Rock');
		fill(scope, 'authors', 'Petrel, Jo');
		press(cell(scope, 'authors'), 'Enter');
		await settle();
		expect(stored()!.startsWith(`${ROE}\n\n@`)).toBe(true);
		expect(names()).toEqual(['Roe On Lines', 'Petrel Alone on the Rock']);
		expect(scope.querySelector('.qm-object')).toBeNull();
		expect(scope.querySelector('.qm-bib-note')!.textContent).toBe(S.bibliographyCite);
	});

	it('keeps a form that gives no title or no year, and says which', async () => {
		const { scope, stored, button } = open();
		fill(scope, 'year', 'May 2023');
		button(S.arrayAdd).click();
		await settle();
		expect(scope.querySelector('[data-qm-prop="title"] .qm-diag-line')!.textContent).toBe(
			S.bibliographyUntitled
		);
		fill(scope, 'title', 'Survey');
		await settle();
		expect(scope.querySelector('.qm-diag-line')).toBeNull();
		button(S.bibliographyDone).click();
		await settle();
		expect(stored()).toBeUndefined();
		line(scope).click();
		await settle();
		expect(document.activeElement).toBe(cell(scope, 'title'));
		button(S.arrayAdd).click();
		await settle();
		expect(scope.querySelector('[data-qm-prop="year"] .qm-diag-line')!.textContent).toBe(
			S.bibliographyYear
		);
	});

	it('edits a work in the form, and leaves what the form does not show', async () => {
		const FULL =
			'@article{gull,\n  title = {On {DNA}},\n  journal = pub,\n  note = {n},\n  year = 2020\n}';
		const { scope, stored } = open(`${NOTES}${FULL}\n\n${DOE}`);
		rowAt(scope, 0).click();
		await tick();
		expect(cell(scope, 'journal').value).toBe('Press');
		fill(scope, 'title', 'On DNA and gulls ');
		await tick();
		expect(cell(scope, 'title').value).toBe('On DNA and gulls ');
		fill(scope, 'pages', '7');
		await tick();
		expect(stored()).toBe(
			`${NOTES}${FULL.replace('{DNA}', '{DNA} and gulls').replace('2020', '2020,\n  pages = {7}')}\n\n${DOE}`
		);
		press(cell(scope, 'pages'), 'Enter');
		await tick();
		expect(scope.querySelector('.qm-object')).toBeNull();
		expect(document.activeElement).toBe(rowAt(scope, 0));
	});

	it('writes no year that is none, and says so once the field is left', async () => {
		const { scope, stored } = open(ROE);
		rowAt(scope, 0).click();
		await tick();
		fill(scope, 'year', '20');
		await tick();
		expect(stored()).toBe(ROE);
		expect(scope.querySelector('.qm-diag-line')).toBeNull();
		cell(scope, 'year').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		await tick();
		expect(scope.querySelector('.qm-diag-line')!.textContent).toBe(S.bibliographyYear);
		fill(scope, 'year', '2020');
		await tick();
		expect(scope.querySelector('.qm-diag-line')).toBeNull();
		expect(stored()).toContain('year = {2020}');
	});

	it('reads the form again after an undo', async () => {
		const { scope, stored } = open(ROE);
		rowAt(scope, 0).click();
		await tick();
		fill(scope, 'title', 'On Edges');
		await tick();
		press(cell(scope, 'title'), 'z', { ctrlKey: true });
		await settle();
		expect(stored()).toBe(ROE);
		expect(cell(scope, 'title').value).toBe('On Lines');
	});

	it('holds a work the form cannot say on its BibTeX, and says why', async () => {
		const { scope } = open('@book{k, title = {On $\\alpha$}}');
		rowAt(scope, 0).click();
		await tick();
		expect(source(scope)).not.toBeNull();
		expect(scope.textContent).toContain(S.bibliographyFormless);
		await turn(scope, S.bibliographyForm);
		expect(source(scope)).not.toBeNull();
	});

	it('opens on the form over what the works left behind, and keeps it', async () => {
		const { scope, stored, button } = open(NOTES);
		fill(scope, 'title', 'Two');
		button(S.arrayAdd).click();
		await settle();
		expect(stored()!.startsWith(`${NOTES}\n@`)).toBe(true);
	});

	it('mends text that names no work, by way of the form', async () => {
		const { scope, stored, button } = open('roe');
		type(box(scope), DOE);
		await turn(scope, S.bibliographyForm);
		fill(scope, 'title', 'Three');
		await turn(scope);
		button(S.arrayAdd).click();
		await settle();
		expect(stored()).toBe('@misc{doe, title = {Three}}\n');
	});

	it('shows a new source either way, and loses nothing between the two', async () => {
		const { scope, stored, button } = open();
		fill(scope, 'title', 'Alone on the Rock');
		fill(scope, 'year', '201');
		await turn(scope);
		expect(box(scope).value).toContain('Alone on the Rock');
		await turn(scope, S.bibliographyForm);
		expect(cell(scope, 'year').value).toBe('201');
		await turn(scope);
		type(box(scope), DOE.replace('}}', '}, note = {n}}'));
		await turn(scope, S.bibliographyForm);
		expect(cell(scope, 'title').value).toBe('Two');
		fill(scope, 'title', 'Three');
		await turn(scope);
		expect(box(scope).value).toBe('@misc{doe, title = {Three}, note = {n}}');
		await turn(scope, S.bibliographyForm);
		button(S.arrayAdd).click();
		await settle();
		expect(stored()).toBe('@misc{doe, title = {Three}, note = {n}}\n');
	});

	it('takes BibTeX pasted in a field of the form for a new work', async () => {
		const { scope, stored } = open();
		const e = new Event('paste', { bubbles: true, cancelable: true });
		Object.assign(e, { clipboardData: { getData: () => DOE } });
		cell(scope, 'title').dispatchEvent(e);
		await settle();
		expect(e.defaultPrevented).toBe(true);
		expect(stored()).toBe(`${DOE}\n`);
		expect(scope.querySelector('.qm-object')).toBeNull();
	});

	describe('beside the text', () => {
		const dialog = HTMLDialogElement.prototype;
		const own = {
			show: dialog.show,
			showPopover: dialog.showPopover,
			hidePopover: dialog.hidePopover
		};
		beforeEach(() => {
			Object.assign(dialog, {
				show(this: HTMLDialogElement) {
					this.open = true;
				},
				showPopover() {},
				hidePopover() {}
			});
			vi.stubGlobal(
				'ResizeObserver',
				class {
					observe() {}
					disconnect() {}
				}
			);
		});
		afterEach(() => {
			Object.assign(dialog, own);
			vi.unstubAllGlobals();
		});

		async function openBeside(doc: Document, q = probe()) {
			const box = document.createElement('div');
			box.getBoundingClientRect = () => new DOMRect(700, 50, 300, 400);
			Object.defineProperty(box, 'offsetWidth', { value: 300 });
			document.body.append(box);
			const mounted = mountInner(q, doc, { beside: () => box });
			const scope = field(mounted.target, S.bibliographyLabel);
			const done = () =>
				[...scope.querySelectorAll('button')].find(
					(b) => b.textContent!.trim() === S.bibliographyDone
				)!;
			return { ...mounted, box, scope, done, pane: scope.querySelector('dialog')! };
		}

		it('stands over the host’s box, and gives the focus back to the text it was opened from', async () => {
			const { target, box, scope, done, pane } = await openBeside(load('One'));
			const text = rows(target)[0]!;
			text.focus();
			line(scope).click();
			await settle();
			expect(pane.open).toBe(true);
			expect([pane.style.left, pane.style.top, pane.style.width, pane.style.height]).toEqual([
				'700px',
				'50px',
				'300px',
				'400px'
			]);
			expect(document.activeElement).toBe(cell(scope, 'title'));
			done().click();
			await settle();
			expect(pane.open).toBe(false);
			expect(document.activeElement).toBe(text);
			box.remove();
		});

		it('opens from the text on a form for a new work, and cites there the one added', async () => {
			const doc = load('One');
			doc.setBibliography(ROE);
			const { editor, target, box, scope, done, pane } = await openBeside(doc, cardsProbe());
			editor.insertCard('section');
			await settle();
			const text = target.querySelector<HTMLElement>('[data-leaf-key$="$body"] .ProseMirror')!;
			text.focus();
			await settle();
			const { view } = editor.getActiveLeaf()!.views;
			view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
			const ask = async () => {
				typeText(view, ' @');
				runRefRow(view, 'new');
				await settle();
			};
			await ask();
			expect(scope.querySelectorAll('.qm-bib-row')).toHaveLength(1);
			expect(document.activeElement).toBe(cell(scope, 'title'));
			done().click();
			await settle();
			expect(document.activeElement).toBe(text);
			expect(doc.bibliography).toBe(ROE);
			await ask();
			fill(scope, 'title', 'Alone on the Rock');
			press(cell(scope, 'title'), 'Enter');
			await settle();
			expect(pane.open).toBe(false);
			expect(document.activeElement).toBe(text);
			expect(core.exportMarkdown(doc.card(0).body)).toContain(
				`[@${bibEntries(doc.bibliography!)[1]!.key}]`
			);
			box.remove();
		});

		it('takes the list’s steps alone on ⌘Z in it, and the document’s in the text', async () => {
			const q = cardsProbe();
			const doc = load('One');
			doc.setBibliography(ROE);
			const { target, editor, box, scope, pane } = await openBeside(doc, q);
			editor.insertCard('section');
			await settle();
			line(scope).click();
			await settle();
			const row = scope.querySelector<HTMLElement>('.qm-bib-summary')!;
			row.focus();
			press(row, 'z', { ctrlKey: true });
			await settle();
			expect(doc.cardCount).toBe(1);
			const text = rows(target)[0]!;
			text.focus();
			press(text, 'z', { ctrlKey: true });
			await settle();
			expect(doc.cardCount).toBe(0);
			expect(pane.open).toBe(true);
			box.remove();
		});
	});

	it('leaves the cards behind the dialog to themselves on ⌘Z', async () => {
		const q = cardsProbe();
		const doc = load('One');
		doc.setBibliography(ROE);
		const { target, editor } = mountEditor(q, doc);
		editor.insertCard('section');
		await settle();
		const scope = field(target, S.bibliographyLabel);
		line(scope).click();
		press(scope.querySelector<HTMLElement>('.qm-bib-summary')!, 'z', { ctrlKey: true });
		await settle();
		expect(doc.cardCount).toBe(1);
	});

	it('is the document’s own where an older field of its name is left', () => {
		const doc = load('One');
		doc.unchecked.storeField('bibliography', DOE);
		const { target } = mountEditor(probe(), doc);
		expect(line(field(target, S.bibliographyLabel)).textContent!.trim()).toBe(S.bibliographyLabel);
	});

	it('is proposed whole between two documents', () => {
		const base = load('One');
		const answer = base.clone();
		answer.setBibliography(ROE);
		expect(proposalsBetween(probe(), base, answer).items).toMatchObject([
			{ field: 'document.bibliography', after: ROE }
		]);
	});
});
