// @vitest-environment jsdom
// A landing resolves the whole path through nested rows: each rung opens what it names and
// hands the rest down, and a diagnostic at a nested leaf draws at the nearest cell the tree
// holds.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Document, Quill } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS } from '$lib/visual/strings';
import { cut, example } from '../helpers/fixtures.js';
import {
	caret,
	mountEditor,
	openField,
	pick,
	repeater,
	settle,
	summaries,
	washHost,
	unmountAll
} from '../helpers/surface.svelte.js';

const q = cut(['title', 'appendices', 'contact', 'distribution']);

afterEach(unmountAll);

type Appendix = { title: string; entries: Array<{ label: string }> };
const appendixTree = (q: Quill, doc: Document) => q.reader(doc).get('appendices') as Appendix[];

describe('a landing at depth', () => {
	it('opens each row on the way and places the caret in the leaf the address names', async () => {
		const doc = example(q);
		const tree = appendixTree(q, doc);
		const mounted = mountEditor(q, doc);
		const outer = openField(mounted.target, q.schema.document, 'appendices');
		expect(outer.querySelector('.qm-element.open')).toBeNull();

		await mounted.editor.setCaret({
			field: 'document.appendices[0].entries[1].label',
			pos: 3,
			granularity: 'cluster'
		});
		await settle();

		// Appendix 0 opened, entry 1 under it opened, and the caret sits in the entry's
		// label leaf at the offset the compile resolved.
		const label = tree[0].entries[1].label;
		const appendix = outer.querySelector<HTMLElement>('.qm-element.open')!;
		expect(appendix.dataset.qmIndex).toBe('0');
		const inner = repeater(appendix.querySelector('.qm-object')!);
		const entry = inner.querySelector<HTMLElement>('.qm-element.open')!;
		expect(entry.dataset.qmIndex).toBe('1');
		expect(entry.contains(document.activeElement)).toBe(true);
		expect(caret()).toEqual({ text: label, offset: 3 });
		// The wash marks the innermost row the address named, not the appendix around it.
		expect(washHost(mounted.target)).toBe(entry);
		expect(mounted.errors).toHaveLength(0);
	});

	it('lands a live variant cell on its control, and a dormant one on the discriminant', async () => {
		const doc = example(q);
		const mounted = mountEditor(q, doc);
		const dist = openField(mounted.target, q.schema.document, 'distribution');
		pick(dist, 'public');

		await mounted.editor.focusField('document.distribution.license');
		await settle();
		// The licence cell's trigger, which its own `<label for>` names.
		const license = dist.querySelector<HTMLElement>('[data-qm-prop="license"] .qm-select')!;
		expect(document.activeElement).toBe(license);
		expect(dist.querySelector(`label[for="${license.id}"]`)).not.toBeNull();

		// `lift_on` is the embargoed world's: not drawn, so the trigger takes the landing.
		await mounted.editor.focusField('document.distribution.lift_on');
		await settle();
		expect(document.activeElement).toBe(dist.querySelector('.qm-select'));
		expect(mounted.errors).toHaveLength(0);
	});

	it('refuses a step the schema does not declare, through either verb', async () => {
		const mounted = mountEditor(q, example(q));
		await mounted.editor.focusField('document.appendices[0].nothing');
		await mounted.editor.setCaret({ field: 'document.contact.email.deeper', pos: 0 });
		await mounted.editor.focusField('document.contact[0]');
		flushSync();
		expect(mounted.errors.map((e) => e.code)).toEqual(Array(3).fill('target-unknown'));
	});
});

describe('a diagnostic anchored at a nested leaf', () => {
	const diagnostics = [
		{
			severity: 'error' as const,
			message: 'bad page',
			path: 'document.appendices[0].entries[1].page'
		},
		{ severity: 'error' as const, message: 'bad email', path: 'document.contact.email' }
	];
	const lines = (scope: HTMLElement) =>
		[...scope.querySelectorAll<HTMLElement>('.qm-diag-line')].map((l) => l.textContent);

	it('draws under the nearest cell the tree holds, following the rows as they open', () => {
		const mounted = mountEditor(q, example(q), { diagnostics });
		const outer = openField(mounted.target, q.schema.document, 'appendices');

		// Collapsed all the way down: the appendix row's head carries it, where the user
		// can see a row, and the field's foot holds nothing.
		expect(lines(outer)).toEqual([DEFAULT_VISUAL_STRINGS.diagInside('Entries', 'bad page')]);
		const appendix0 = outer.querySelector<HTMLElement>('.qm-element')!;
		expect(appendix0.querySelector('.qm-diag-line')).not.toBeNull();

		// Open the appendix: the message walks into the entries list, onto entry 1's head.
		summaries(outer)[0].click();
		flushSync();
		const inner = repeater(outer.querySelector('.qm-element.open .qm-object')!);
		expect(lines(outer)).toEqual([DEFAULT_VISUAL_STRINGS.diagInside('Page', 'bad page')]);
		const entry1 = [...inner.querySelectorAll<HTMLElement>('.qm-element')][1];
		expect(entry1.querySelector('.qm-diag-line')).not.toBeNull();

		// Open the entry: it walks onto the `page` cell itself.
		summaries(inner)[1].click();
		flushSync();
		const page = inner
			.querySelector<HTMLElement>('.qm-element.open')!
			.querySelector<HTMLElement>('[data-qm-prop="page"]')!;
		expect(page.querySelector('.qm-diag-line')?.textContent).toBe('bad page');
		expect(lines(outer)).toEqual(['bad page']);
	});
});
