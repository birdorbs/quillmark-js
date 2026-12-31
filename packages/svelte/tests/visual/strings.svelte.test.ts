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
import { mountEditor, unmountAll } from '../helpers/surface.svelte.js';

const q = cut(['title', 'authors'], ['section', 'note']);

afterEach(unmountAll);

const open = (props: Partial<VisualEditorProps>) => mountEditor(q, q.seedDocument(), props);

describe('strings on the mounted surface', () => {
	it('renders an overridden accessible name and leaves the rest English', () => {
		const { target } = open({
			strings: { addCard: () => 'Ajouter une carte' }
		});

		// Past the last card each add shows its kind, under the wording as a name.
		const append = [...target.querySelectorAll('.qm-add-kind')];
		expect(append.map((b) => b.textContent?.trim())).toEqual(
			Object.keys(schemaOf(q))
				.filter((k) => k !== 'document')
				.map((k) => `+ ${kindTitle(schemaOf(q)[k], k)}`)
		);
		expect(append[0]?.getAttribute('aria-label')).toBe('Ajouter une carte');

		// An untouched key still reads the package's English on the same surface.
		const tips = [...target.querySelectorAll('[data-qm-tip]')].map((el) =>
			el.getAttribute('data-qm-tip')
		);
		expect(tips).toContain(DEFAULT_VISUAL_STRINGS.cardMoveUp);
	});

	it('re-renders when the wording changes under a live mount', () => {
		const { target, props } = open({ strings: { addCard: () => 'FIRST' } });
		expect(target.querySelector('.qm-add-kind')?.getAttribute('aria-label')).toBe('FIRST');

		props.strings = { addCard: () => 'SECOND' };
		flushSync();
		expect(target.querySelector('.qm-add-kind')?.getAttribute('aria-label')).toBe('SECOND');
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
					path: 'document.title',
					message: `field \`document.title\` is \`richtext\` but the value is an array. ${hint}`,
					hint
				}
			],
			formatDiagnostic: () => 'Type incorrect'
		});
		const lines = [...target.querySelectorAll('.qm-diag-line')].map((n) => n.textContent);
		expect(lines).toContain('Type incorrect');
		expect(lines.some((t) => t?.includes('Either provide'))).toBe(false);
	});
});
