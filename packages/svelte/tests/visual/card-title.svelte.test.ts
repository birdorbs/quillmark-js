// @vitest-environment jsdom
// A card's title is written in its header, one line of rich text. A blank one draws a name that
// never prints: its kind and its place among the cards of that kind.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import { core, quillFromYaml } from '../helpers/fixtures.js';
import { leaf, mountEditor, typeLeaf, unmountAll } from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const q = quillFromYaml(`quill:
  name: field_report
  version: 1.0.0
  backend: typst
  description: Titled cards.
typst:
  plate_file: plate.typ
schema:
  document:
    title:
      description: What the report is about.
    fields:
      site:
        type: text
        default: ""
  finding:
    fields:
      detail:
        type: text
        default: ""
  sign_off:
    label: Closing
    title:
      default: Signed
    fields: {}
`);
const untitledPage = quillFromYaml(`quill:
  name: field_note
  version: 1.0.0
  backend: typst
  description: A page that prints no title.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      site:
        type: text
        default: ""
`);

const parse = (...lines: string[]): Document =>
	core.Document.parse(['~~~yaml', '$quill: field_report@1.0.0', '~~~', '', ...lines].join('\n'));
const cards = (target: HTMLElement) => [
	...target.querySelectorAll<HTMLElement>('.qm-card:not(.qm-document)')
];
const header = (card: HTMLElement) => card.querySelector<HTMLElement>('.qm-card-header')!;
const standIn = (scope: HTMLElement) =>
	leaf(scope).querySelector<HTMLElement>('[data-placeholder]')?.dataset.placeholder;
/** The kind the header draws over the title. */
const kindLine = (card: HTMLElement) =>
	header(card).querySelector('.qm-field-kind')?.textContent?.trim();

describe('a card title', () => {
	it('draws a blank one as its kind and place, and names the card so', () => {
		const { target } = mountEditor(
			q,
			parse('# finding ::', '', '# finding :: Rust', '', '# finding ::')
		);
		const [first, second, third] = cards(target);
		expect([first, second, third].map((card) => standIn(card))).toEqual([
			'Finding',
			undefined,
			'Finding 3'
		]);
		expect(cards(target).map((card) => card.getAttribute('aria-label'))).toEqual([
			'Finding',
			'Rust',
			'Finding 3'
		]);
		expect([first, second, third].map(kindLine)).toEqual([undefined, 'Finding', undefined]);
	});

	it('is written as it is typed, keeps its marks, and is gone once emptied', () => {
		const doc = parse('# finding ::');
		const { target, changes } = mountEditor(q, doc);
		const card = cards(target)[0];

		typeLeaf(header(card), 'Loose railing');
		expect(changes.at(-1)).toMatchObject({ cardId: 'c0', path: 'cards.finding[0].title' });
		expect(doc.toMarkdown()).toContain('# finding :: Loose railing');
		expect(card.getAttribute('aria-label')).toBe('Loose railing');

		typeLeaf(header(card), '');
		expect(doc.card(0).title).toBeUndefined();
		expect(standIn(header(card))).toBe('Finding');
	});

	it('names the kind over it only once the caret leaves, so the line it is typed on stands still', () => {
		const { target } = mountEditor(q, parse('# finding ::'));
		const card = cards(target)[0];
		leaf(header(card)).focus();
		flushSync();
		typeLeaf(header(card), 'Loose railing');
		expect(kindLine(card)).toBeUndefined();

		leaf(header(card)).blur();
		flushSync();
		expect(kindLine(card)).toBe('Finding');
	});

	it('draws the default that prints in a blank one’s place, under its kind', () => {
		const { target } = mountEditor(q, parse('# sign_off ::'));
		const card = cards(target)[0];
		expect(standIn(header(card))).toBe('Signed');
		expect(kindLine(card)).toBe('Closing');
	});
});

describe('a document title', () => {
	it('is drawn where the quill declares one', () => {
		const doc = parse();
		const { target } = mountEditor(q, doc);
		const title = target.querySelector<HTMLElement>('.qm-page-title')!;
		expect(standIn(title)).toBe('Field report');
		typeLeaf(title, 'Serifton stairwell');
		expect(doc.toMarkdown()).toMatch(/^# document :: Serifton stairwell\n/);
	});

	it('is not drawn where the page prints none', () => {
		const { target } = mountEditor(untitledPage, untitledPage.seedDocument());
		expect(target.querySelector('.qm-page-title')).toBeNull();
	});
});
