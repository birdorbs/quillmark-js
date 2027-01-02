// @vitest-environment jsdom
// A proposal for a place inside a field: drawn in the cell or the row it names, taken alone down
// the lane an edit of that place takes, and taken back alone.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document } from '@quillmark/wasm';
import type { ReviewItem } from '$lib/visual';
import { proposalsBetween } from '$lib/visual';
import { humanize } from '$lib/visual/structure';
import { core, cut, quillFromYaml } from '../helpers/fixtures.js';
import {
	answerOn,
	drawnOf,
	mountReview,
	openField,
	press as key,
	settle,
	type Reviewed,
	reviewExample,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut([
	'contact',
	'signature_block',
	'contributors',
	'appendices',
	'columns',
	'revisions',
	'checks'
]);

afterEach(unmountAll);

const documentCard = q.schema.document;

const nested = (items: (doc: Document) => ReviewItem[], seed?: (doc: Document) => void) =>
	reviewExample(q, items, seed);

/** The first element drawing item `id`. */
const markOf = (root: ParentNode, id: string): Element | null =>
	root.querySelector(`[data-qm-review~="${id}"]`);
/** A value with each plain text in it as its words. */
const texts = (value: unknown): unknown =>
	JSON.parse(
		JSON.stringify(value, (_, v: unknown) =>
			v && typeof v === 'object' && (v as { codec?: string }).codec === 'plain'
				? (v as { text: string }).text
				: v
		)
	);
/** ⌘Z from the editor's root, which takes back the newest answer. */
const undoKey = (r: Reviewed): void => {
	key(r.target.querySelector<HTMLElement>('.qm-editor')!, 'z', { ctrlKey: true });
	flushSync();
};
const press = (r: Reviewed, id: string, action: 'accept' | 'dismiss'): void =>
	answerOn(r.target, id, action);

describe('a list’s member', () => {
	it('is put back where it stood by ⌘Z, the newest removal first', async () => {
		const five = ['A', 'B', 'C', 'D', 'E'];
		const r = nested(
			(doc) => {
				const path = doc.pathFor('signature_block');
				return [
					{ id: 'b', field: `${path}[1]`, before: 'B' },
					{ id: 'd', field: `${path}[3]`, before: 'D' }
				];
			},
			(doc) => void q.writer(doc).set('signature_block', five)
		);
		await settle();
		press(r, 'b', 'accept');
		press(r, 'd', 'accept');
		expect(texts(r.doc.getStored('signature_block'))).toEqual(['A', 'C', 'E']);
		undoKey(r);
		expect(texts(r.doc.getStored('signature_block'))).toEqual(['A', 'C', 'D', 'E']);
		undoKey(r);
		expect(texts(r.doc.getStored('signature_block'))).toEqual(five);
	});
});

describe('a place that holds nothing it read', () => {
	it.each([
		['a cell', 'contact', '.name', 'Someone', { name: 'Pam', email: 'a@example.org' }],
		['a member', 'signature_block', '[1]', 'Editor', ['M. DOWNSCOTT', 'Author', 'Analyst']]
	])('is outdated where %s no longer holds what was read', async (_, name, at, before, value) => {
		const r = nested(
			(doc) => [{ id: 'p', field: `${doc.pathFor(name)}${at}`, before }],
			(doc) => void q.writer(doc).set(name, value)
		);
		await settle();
		expect(r.drawn.at(-1)?.outdated).toEqual(['p']);
	});
});

describe('a record in a table', () => {
	it('marks that cell of its row, and takes it alone', async () => {
		const r = nested(
			(doc) => [
				{
					id: 'role',
					field: `${doc.pathFor('contributors')}[1].role`,
					before: 'author',
					after: 'editor'
				}
			],
			(doc) =>
				void q.writer(doc).set('contributors', [
					{ name: 'Pam', role: 'author' },
					{ name: 'Jim', role: 'author' }
				])
		);
		await settle();
		const row = markOf(r.target, 'role')!.closest('.qm-array-row');
		expect(row?.getAttribute('data-qm-index')).toBe('1');
		press(r, 'role', 'accept');
		expect(texts(r.doc.getStored('contributors'))).toMatchObject([
			{ name: 'Pam', role: 'author' },
			{ name: 'Jim', role: 'editor' }
		]);
	});

	it('shows a row it adds as the row would stand, each cell in its own control, none of them taking input', async () => {
		const r = nested(
			(doc) => [
				{
					id: 'add',
					field: `${doc.pathFor('contributors')}[1]`,
					after: { name: 'Alan', role: 'reviewer' }
				}
			],
			(doc) => void q.writer(doc).set('contributors', [{ name: 'Pam', role: 'author' }])
		);
		await settle();
		const added = markOf(openField(r.target, documentCard, 'contributors'), 'add')!;
		expect(added.classList.contains('qm-array-table-row')).toBe(true);
		const box = added.querySelector('.qm-review-added-box')!;
		expect(box.hasAttribute('inert')).toBe(true);
		expect(box.querySelector('.ProseMirror')?.textContent).toBe('Alan');
		expect(box.querySelector('.qm-select')?.textContent?.trim()).toBe(humanize('reviewer'));
		expect(r.doc.getStored('contributors')).toHaveLength(1);
	});
});

describe('a record’s text cell, whatever its kind', () => {
	const kinds = [
		['text', 'lines'],
		['richtext', 'blocks']
	] as const;
	const yaml = (type: string, shape: string) => `quill:
  name: header
  version: 1.0.0
  backend: typst
  description: A record holding a text cell.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      header:
        type: object
        properties:
          recipient:
            type: ${type}${shape === 'line' ? '' : `\n            shape: ${shape}`}
`;
	const memo = (recipient: string[]): Document =>
		core.Document.parse(
			['~~~', '$quill: header@1.0.0', 'header:', '  recipient: |-']
				.concat(
					recipient.map((line) => (line ? `    ${line}` : '')),
					['~~~', '']
				)
				.join('\n')
		);
	const lines = (shape: string, last: string): string[] =>
		shape === 'line' ? [`ORG/SYM ${last}`] : ['ORG/SYM', '', last];

	it.each(kinds)(
		'draws a %s of %s proposal as words in the cell, and is taken as the field',
		async (type, shape) => {
			const q = quillFromYaml(yaml(type, shape));
			const doc = memo(lines(shape, '123 MXG/CC'));
			const answer = memo(lines(shape, '123 OG/CC'));
			q.conform(doc);
			q.conform(answer);
			const { items } = proposalsBetween(q, doc, answer, () => 'recipient');
			const r = mountReview(q, doc, items);
			await settle();
			const cell = openField(r.target, q.schema.document, 'header').querySelector(
				'[data-qm-prop="recipient"]'
			)!;
			expect(drawnOf(cell, 'recipient')).toEqual(['MXG', 'OG']);
			expect(r.drawn.at(-1)?.open).toEqual(['recipient']);
			answerOn(r.target, 'recipient', 'accept');
			expect(doc.toMarkdown()).toBe(answer.toMarkdown());
		}
	);
});

describe('a record a proposal adds to a list', () => {
	it('opens from its summary onto the record it would add, which takes no input and enters nothing', async () => {
		const r = nested(
			(doc) => [
				{
					id: 'add',
					field: `${doc.pathFor('appendices')}[1]`,
					after: { title: 'Index', entries: [] }
				}
			],
			(doc) => void q.writer(doc).set('appendices', [{ title: 'Sources', entries: [] }])
		);
		await settle();
		const added = markOf(openField(r.target, documentCard, 'appendices'), 'add')!;
		const summary = added.querySelector<HTMLButtonElement>('.qm-element-summary')!;
		expect(summary.closest('[inert]')).toBeNull();
		expect(added.querySelector('[data-qm-prop="title"]')).toBeNull();
		summary.click();
		flushSync();
		expect(summary.getAttribute('aria-expanded')).toBe('true');
		const title = added.querySelector('[data-qm-prop="title"]')!;
		expect(title.closest('[inert]')).not.toBeNull();
		expect(title.textContent).toContain('Index');
		expect(r.doc.getStored('appendices')).toHaveLength(1);
	});
});

describe('a place inside a collapsed row', () => {
	const seed = (doc: Document): void =>
		void q.writer(doc).set('appendices', [
			{ title: 'Sources', entries: [] },
			{
				title: 'Figures',
				entries: [
					{ label: 'Map', page: 1 },
					{ label: 'Chart', page: 2 }
				]
			}
		]);
	/** Whether each row of `list` stands open, outermost rows first. */
	const opened = (list: Element): (string | null)[] =>
		[...list.querySelectorAll('.qm-element-summary')].map((s) => s.getAttribute('aria-expanded'));

	it('opens the row holding each change it goes on to', async () => {
		const r = nested((doc) => {
			const path = doc.pathFor('appendices');
			return [
				{ id: 'first', field: `${path}[0].title`, before: 'Sources', after: 'Works cited' },
				{ id: 'second', field: `${path}[1].title`, before: 'Figures', after: 'Plates' }
			];
		}, seed);
		await settle();
		const field = openField(r.target, documentCard, 'appendices');
		expect(opened(field)).toEqual(['true', 'false']);
		press(r, 'first', 'accept');
		await settle();
		expect(opened(field).slice(0, 2)).toEqual(['true', 'true']);
		expect(drawnOf(field, 'second')).toEqual(['Figures', 'Plates']);
	});
});

describe('a cell of an unticked matrix member', () => {
	const severity = (doc: Document): ReviewItem[] => [
		{ id: 'severity', field: `${doc.pathFor('checks')}.figures.severity`, after: 'major' }
	];

	it('shows the member as Accept would leave it, ticked, and marks the cell', async () => {
		const r = nested(severity);
		await settle();
		expect(r.drawn.at(-1)?.open).toEqual(['severity']);
		const field = openField(r.target, documentCard, 'checks');
		const member = field.querySelector<HTMLElement>('[data-qm-prop="figures"]')!;
		expect(member.querySelector<HTMLInputElement>('.qm-tick-input')!.checked).toBe(true);
		const mark = markOf(member, 'severity');
		expect(mark?.closest('[data-qm-prop="severity"]')).not.toBeNull();
		expect(r.doc.getStored('checks')).not.toHaveProperty('figures');
		press(r, 'severity', 'accept');
		expect(texts(r.doc.getStored('checks'))).toMatchObject({ figures: { severity: 'major' } });
	});
});
