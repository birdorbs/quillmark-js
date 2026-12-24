// @vitest-environment jsdom
// The mirror reaching the schema's depth. A nested `array` or `object` property mounts its own control at the next
// rung, and the figure it draws is the same one at every depth: collapsed rows, a subform under each.
// Driven off the reference quill's `appendices` — an `array<object<array<object>>>` —
// and off the variant cell `distribution.embargoed.notices`, read back through the
// document rather than off a captured callback.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import type { Document, Quill } from '@quillmark/wasm';
import { fieldTitle } from '$lib/visual/structure';
import { quill, example, literal } from '../helpers/fixtures.js';
import {
	leaf,
	mountEditor,
	openField,
	pick,
	repeater,
	summaries,
	summaryTexts,
	type,
	typeLeaf,
	unmountAll
} from '../helpers/surface.svelte.js';

afterEach(unmountAll);

const read = (q: Quill, doc: Document, name: string) => q.reader(doc).get(name);

type Appendix = { title: string; entries: Array<{ label: string; page: number }> };
const appendixTree = (q: Quill, doc: Document) => read(q, doc, 'appendices') as Appendix[];
/** A record row's accessible name: its place, then the words it shows. */
const rowName = (list: string, n: number, shown?: string) =>
	[S.elementUntitled(list, n), shown].filter(Boolean).join(', ');
const appendices = (target: HTMLElement) => openField(target, quill().schema.main, 'appendices');

describe('a nested array property', () => {
	it('draws as a record list inside the open row', () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const outer = appendices(mounted.target);
		const tree = appendixTree(q, doc);

		// The outer rows, named by their number and the words they show.
		expect(summaryTexts(outer)).toEqual(tree.map((a, k) => rowName('Appendices', k + 1, a.title)));

		summaries(outer)[0].click();
		flushSync();
		// The open row's subform holds the `title` cell and, one rung in, the `entries`
		// repeater: a nested array mounts the control an array field mounts.
		const row = outer.querySelector<HTMLElement>('.qm-element.open')!;
		expect(row.querySelector('[data-qm-prop="title"] .ProseMirror')).not.toBeNull();
		const inner = repeater(row.querySelector('.qm-object')!);
		expect(inner.querySelector('.qm-field-label span')?.textContent).toBe(
			fieldTitle('entries', q.schema.main.fields.appendices.items!.properties!.entries)
		);
		// Its rows are collapsed rows again.
		expect(summaryTexts(inner)).toEqual(
			tree[0].entries.map((e, k) => rowName('Entries', k + 1, e.label))
		);
	});

	it('heads a row with its record’s first text cell, open or closed', () => {
		const q = quill();
		const doc = example();
		const outer = appendices(mountEditor(q, doc).target);
		const tree = appendixTree(q, doc);
		const previews = () =>
			summaries(outer).map((s) => s.querySelector('.qm-element-preview')?.textContent);
		expect(previews()).toEqual(tree.map((a) => a.title));
		// The words it shows follow its number in its name.
		expect(summaryTexts(outer)).toEqual(tree.map((a, k) => rowName('Appendices', k + 1, a.title)));
		const titles = () =>
			summaries(outer).map((s) => s.querySelector('.qm-element-title')?.textContent);
		expect(titles()).toEqual(tree.map(() => undefined));
		summaries(outer)[0].click();
		flushSync();
		expect(summaries(outer)[0].getAttribute('aria-expanded')).toBe('true');
		expect(previews()).toEqual(tree.map((a) => a.title));
		expect(titles()).toEqual(tree.map(() => undefined));
	});

	it('opens one entry at a time, two rungs in, and commits the whole tree by value', () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const outer = appendices(mounted.target);
		summaries(outer)[0].click();
		flushSync();
		const inner = repeater(outer.querySelector('.qm-element.open .qm-object')!);

		summaries(inner)[1].click();
		flushSync();
		const entry = inner.querySelector<HTMLElement>('.qm-element.open')!;
		// The entry's cells at their own controls: the label and note are prose leaves,
		// the page an input. Depth is what is open, not the schema: two rungs of subform.
		expect(entry.querySelectorAll('.ProseMirror')).toHaveLength(2);
		const page = entry.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
		const tree = appendixTree(q, doc);
		const was = tree[0].entries[1].page;
		expect(page.value).toBe(String(was));

		type(page, String(was + 1));
		// The commit is the whole field: the nested row re-encodes up through the open
		// appendix, and `reader.get` reads the committed tree back.
		tree[0].entries[1].page = was + 1;
		expect(appendixTree(q, doc)).toEqual(tree);
		expect(mounted.changes.at(-1)?.path).toBe('main.appendices');
	});

	it('keeps the open rows mounted across a commit inside them', () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const outer = appendices(mounted.target);
		summaries(outer)[0].click();
		flushSync();
		const appendix = outer.querySelector<HTMLElement>('.qm-element.open')!;
		const title = leaf(appendix.querySelector<HTMLElement>('[data-qm-prop="title"]')!);
		const inner = repeater(appendix.querySelector('.qm-object')!);
		summaries(inner)[0].click();
		flushSync();
		const entry = inner.querySelector<HTMLElement>('.qm-element.open')!;
		const label = leaf(entry);

		type(entry.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!, '13');

		// Both rows are keyed by session id, so the re-derive the commit causes leaves the
		// appendix's title leaf and the entry's label leaf as the same nodes: no remount,
		// no caret lost.
		expect(leaf(outer.querySelector<HTMLElement>('.qm-element.open [data-qm-prop="title"]')!)).toBe(
			title
		);
		expect(inner.querySelector('.qm-element.open')).toBe(entry);
		expect(leaf(entry)).toBe(label);
	});

	it('adds a nested row open and removes it, the list committing whole each time', () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const outer = appendices(mounted.target);
		summaries(outer)[1].click();
		flushSync();
		const inner = repeater(outer.querySelector('.qm-element.open .qm-object')!);
		// A list of one record that names itself rests as its row.
		expect(summaryTexts(inner)).toEqual([rowName('Entries', 1, 'Terms')]);
		expect(inner.querySelectorAll('.qm-element.open')).toHaveLength(0);

		inner.querySelector<HTMLButtonElement>('.qm-add-el')!.click();
		flushSync();
		const tree = read(q, doc, 'appendices') as Array<{ entries: unknown[] }>;
		expect(tree[1].entries).toEqual([{ label: 'Terms', page: 20 }, {}]);
		// A row added is a row to fill in: it arrives open, and the row it joins stays as it was.
		expect(inner.querySelectorAll('.qm-element')).toHaveLength(2);
		expect(summaries(inner).map((s) => s.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
		expect(summaryTexts(inner)).toEqual([rowName('Entries', 1, 'Terms'), rowName('Entries', 2)]);

		inner.querySelectorAll<HTMLButtonElement>('.qm-row-btn.qm-remove')[1].click();
		flushSync();
		expect((read(q, doc, 'appendices') as Array<{ entries: unknown[] }>)[1].entries).toEqual([
			{ label: 'Terms', page: 20 }
		]);
	});
});

describe('a container inside a variant cell', () => {
	it('draws the record list under the discriminant and commits it into the container', () => {
		const q = quill();
		const doc = example();
		const mounted = mountEditor(q, doc);
		const dist = openField(mounted.target, q.schema.main, 'distribution');

		pick(dist, 'embargoed');
		const notices = repeater(dist);
		expect(notices.querySelector('.qm-field-label span')?.textContent).toBe(
			fieldTitle('notices', q.schema.main.fields.distribution.variants!.embargoed.notices)
		);
		expect(summaryTexts(notices)).toEqual([]);

		notices.querySelector<HTMLButtonElement>('.qm-add-el')!.click();
		flushSync();
		const row = notices.querySelector<HTMLElement>('.qm-element.open')!;
		typeLeaf(row.querySelector<HTMLElement>('[data-qm-prop="party"]')!, 'Legal');
		// A richtext cell inside a row inside a variant cell: a leaf at three rungs.
		expect(row.querySelector('[data-qm-prop="text"] .ProseMirror')).not.toBeNull();
		expect(literal(doc.getStored('distribution'))).toEqual({
			value: 'embargoed',
			notices: [{ party: 'Legal' }]
		});
		// The row keeps its number whatever it holds, and as the list's one row stays open.
		expect(summaryTexts(notices)).toEqual([rowName('Notices', 1, 'Legal')]);
		expect(notices.querySelectorAll('.qm-element.open')).toHaveLength(1);
	});
});
