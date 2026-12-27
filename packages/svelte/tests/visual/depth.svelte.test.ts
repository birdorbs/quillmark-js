// @vitest-environment jsdom
// A nested `array` or `object` property mounts its own control at the next rung, read back
// through the document.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import { DEFAULT_VISUAL_STRINGS as S } from '$lib/visual/strings';
import type { Document, Quill } from '@quillmark/wasm';
import { fieldTitle } from '$lib/visual/structure';
import { cut, example, literal } from '../helpers/fixtures.js';
import {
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

const q = cut(['appendices', 'distribution']);

afterEach(unmountAll);

const read = (q: Quill, doc: Document, name: string) => q.reader(doc).get(name);

type Appendix = { title: string; entries: Array<{ label: string; page: number }> };
const appendixTree = (q: Quill, doc: Document) => read(q, doc, 'appendices') as Appendix[];
/** A record row's accessible name: its place, then the words it shows. */
const rowName = (list: string, n: number, shown?: string) =>
	[S.elementUntitled(list, n), shown].filter(Boolean).join(', ');
const appendices = (target: HTMLElement) => openField(target, q.schema.document, 'appendices');

describe('a nested array property', () => {
	it('opens one entry at a time, two rungs in, and commits the whole tree by value', () => {
		const doc = example(q);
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
		expect(mounted.changes.at(-1)?.path).toBe('document.appendices');
	});
});

describe('a container inside a variant cell', () => {
	it('draws the record list under the discriminant and commits it into the container', () => {
		const doc = example(q);
		const mounted = mountEditor(q, doc);
		const dist = openField(mounted.target, q.schema.document, 'distribution');

		pick(dist, 'embargoed');
		const notices = repeater(dist);
		expect(notices.querySelector('.qm-field-label span')?.textContent).toBe(
			fieldTitle('notices', q.schema.document.fields.distribution.variants!.embargoed.notices)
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
