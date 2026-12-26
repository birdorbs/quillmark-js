// @vitest-environment jsdom
// The two wording seams as a localizing product uses them: one `strings` key overridden and the
// rest left English, and one diagnostic re-worded through `formatDiagnostic` with the fallback
// still behind it.
import { describe, it, expect, afterEach } from 'vitest';
import { flushSync } from 'svelte';
import type { Diagnostic } from '@quillmark/wasm';
import { DEFAULT_VISUAL_STRINGS, diagnosticText } from '$lib/visual/strings';
import { schemaOf } from '$lib/core/schema';
import { kindTitle } from '$lib/visual/structure';
import type { VisualEditorProps } from '$lib/visual/props';
import { cut } from '../helpers/fixtures.js';
import { leaf, mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['title', 'authors'], ['section', 'note']);

afterEach(unmountAll);

const open = (props: Partial<VisualEditorProps>) => mountEditor(q, q.seedDocument(), props);

describe('strings on the mounted surface', () => {
	it('renders an overridden accessible name and leaves the rest English', () => {
		const { target } = open({
			strings: { addCard: () => 'Ajouter une carte' }
		});

		// The one queried stands on the rule over the first card, which draws no words, so the
		// wording lands on it as an `aria-label`.
		const add = target.querySelector('.qm-add-btn');
		expect(add?.getAttribute('aria-label')).toBe('Ajouter une carte');
		expect(add?.textContent?.trim()).toBe('');
		// Past the last card each add shows its kind, under the same wording as a name.
		const append = [...target.querySelectorAll('.qm-add-kind')];
		expect(append.map((b) => b.textContent?.trim())).toEqual(
			Object.keys(schemaOf(q))
				.filter((k) => k !== 'main')
				.map((k) => kindTitle(schemaOf(q)[k], k))
		);
		expect(append[0]?.getAttribute('aria-label')).toBe('Ajouter une carte');

		// An untouched key still reads the package's English on the same surface.
		const tips = [...target.querySelectorAll('[data-qm-tip]')].map((el) =>
			el.getAttribute('data-qm-tip')
		);
		expect(tips).toContain(DEFAULT_VISUAL_STRINGS.cardMoveUp);
	});

	it('names each card control for the card it acts on, the action alone its tooltip', () => {
		const { target } = open({});
		const S = DEFAULT_VISUAL_STRINGS;
		const card = [...target.querySelectorAll('.qm-card')].find((c) =>
			c.querySelector('.qm-card-controls')
		)!;
		const title = leaf(card.querySelector<HTMLElement>('.qm-card-header')!);
		const name = title.textContent || title.querySelector<HTMLElement>('p')!.dataset.placeholder!;
		const controls = [...card.querySelectorAll('.qm-card-controls button')];
		expect(controls.map((b) => b.getAttribute('aria-label'))).toEqual(
			[S.cardMoveUp, S.cardMoveDown, S.cardDelete].map((a) => S.cardAction(a, name))
		);
		expect(controls.map((b) => b.getAttribute('data-qm-tip'))).toEqual([
			S.cardMoveUp,
			S.cardMoveDown,
			S.cardDelete
		]);
		expect(card.getAttribute('aria-label')).toBe(name);
	});

	it('re-renders when the wording changes under a live mount', () => {
		const { target, props } = open({ strings: { addCard: () => 'FIRST' } });
		expect(target.querySelector('.qm-add-btn')?.getAttribute('aria-label')).toBe('FIRST');

		props.strings = { addCard: () => 'SECOND' };
		flushSync();
		expect(target.querySelector('.qm-add-btn')?.getAttribute('aria-label')).toBe('SECOND');
	});
});

describe('formatDiagnostic', () => {
	it('falls back to the message when the formatter declines', () => {
		// The parse lane: no `path`, no `location`, every parameter inside the English
		// message. A formatter routing on `code` has nothing to build from, and the
		// fallback is what keeps that honest instead of blanking the field.
		const parse: Diagnostic = {
			severity: 'error',
			code: 'parse::yaml_error_with_location',
			message: 'YAML error at line 3, column 5: unexpected key `foo`'
		};
		const format = (d: Diagnostic) =>
			d.code === 'validation::type_mismatch' ? 'reworded' : undefined;
		expect(diagnosticText(parse, format)).toBe(parse.message);
	});

	it('renders the formatted text and never the hint beside it', () => {
		// `hint` is the tail of the message it accompanies (the boundary asserts it),
		// so a surface rendering both shows one re-worded sentence with Quillmark's
		// English under it.
		const hint = 'Either provide a value of type `richtext` or change the schema.';
		const { target } = open({
			diagnostics: [
				{
					severity: 'error',
					code: 'validation::type_mismatch',
					path: 'main.title',
					message: `field \`main.title\` is \`richtext\` but the value is an array. ${hint}`,
					hint
				}
			],
			formatDiagnostic: () => 'Type incorrect'
		});
		const lines = [...target.querySelectorAll('.qm-diag-line')].map((n) => n.textContent);
		expect(lines).toContain('Type incorrect');
		expect(lines.some((t) => t?.includes('Either provide'))).toBe(false);
	});

	it('withholds warnings even when the host hands them in', () => {
		const { target } = open({
			diagnostics: [
				{
					severity: 'warning',
					code: 'validation::unknown_field',
					path: 'main.titel',
					message: 'Field `main.titel` is not declared by the schema.'
				},
				{
					severity: 'error',
					code: 'validation::type_mismatch',
					path: 'main.title',
					message: 'field `main.title` is `richtext` but the value is an array.'
				}
			]
		});
		const lines = [...target.querySelectorAll('.qm-diag-line')].map((n) => n.textContent);
		expect(lines.some((t) => t?.includes('titel'))).toBe(false);
		expect(lines).toContain('field `main.title` is `richtext` but the value is an array.');
	});
});
