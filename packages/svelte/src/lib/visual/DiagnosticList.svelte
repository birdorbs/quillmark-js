<!--
 Inline diagnostic display. Non-gating:
 purely additive, never disables the field it sits under. Shared by `Field.svelte`
 (a scalar/prose field) and `Card.svelte` (the body leaf, which has no
 `Field.svelte` wrapper), so a card's body diagnostics render the same way a
 field's do.
-->
<script lang="ts">
	import type { Diagnostic } from '@quillmark/wasm';
	import { afterPress } from '../core/press.js';
	import { diagnosticText, wording } from './strings.js';

	// The consumer's formatter, ambient from the editor root. The fallback to
	// `d.message` is load-bearing rather than defensive: the parse and render lanes
	// carry their parameters only inside that English string, so a formatter that
	// routes on `code` has nothing to build from and says so by returning
	// `undefined` (FormatDiagnostic). That text is the whole rendering: no `hint`
	// beside it, which would ship a two-language diagnostic.
	const t = wording();

	interface Props {
		diagnostics: Diagnostic[] | undefined;
		/** The label of the cell the diagnostic at `i` is about, where the list stands away from it. */
		cellOf?: (i: number) => string | undefined;
		/** The box of the control the list is about, where the list stands outside it. */
		stackOf?: () => HTMLElement | undefined;
	}
	let { diagnostics, cellOf, stackOf }: Props = $props();

	function said(d: Diagnostic, i: number): string {
		const text = diagnosticText(d, t.formatDiagnostic, t.strings);
		const cell = cellOf?.(i);
		return cell ? t.strings.diagInside(cell, text) : text;
	}

	const CONTROLS =
		'[contenteditable="true"], input, textarea, button.qm-select, [role="switch"], [role="checkbox"], [role="spinbutton"]';

	const listId = $props.id();

	const refused = $derived(!!diagnostics?.some((d) => d.severity === 'error'));

	/** The list came in under a press. It marks its control at once and takes its line once the
	 *  press has clicked, since the line would move what is pressed. */
	let waiting = $state(false);
	function arrive(): (() => void) | undefined {
		const off = afterPress(() => (waiting = false));
		waiting = !!off;
		return off;
	}

	/** Under a field's or a property's own control, the list is read after the description the
	 *  control already carries. For as long as an error stands in it, it also marks the control
	 *  `aria-invalid`, so the state reaches assistive tech with the ring the stack draws
	 *  (controls.css), and names itself as the control's error message. */
	function describe(node: HTMLElement) {
		const parent = node.parentElement;
		const stack =
			stackOf?.() ?? (parent?.matches('.qm-field-stack, .qm-prop-stack') ? parent : undefined);
		if (!stack) return;
		const marked = [...stack.querySelectorAll<HTMLElement>(CONTROLS)];
		for (const el of marked) {
			if (refused) {
				el.setAttribute('aria-invalid', 'true');
				el.setAttribute('aria-errormessage', node.id);
			}
			const by = el.getAttribute('aria-describedby')?.split(/\s+/).filter(Boolean) ?? [];
			if (!by.includes(node.id)) el.setAttribute('aria-describedby', [...by, node.id].join(' '));
		}
		return () => {
			for (const el of marked) {
				el.removeAttribute('aria-invalid');
				el.removeAttribute('aria-errormessage');
				const by = (el.getAttribute('aria-describedby') ?? '')
					.split(/\s+/)
					.filter((id) => id && id !== node.id);
				if (by.length) el.setAttribute('aria-describedby', by.join(' '));
				else el.removeAttribute('aria-describedby');
			}
		};
	}
</script>

{#if diagnostics && diagnostics.length}
	<!-- Not a live region: the list arrives with its text in it, so the editor's standing
	     region says it. -->
	<div class={['qm-diag-list', { waiting }]} id={listId} {@attach arrive} {@attach describe}>
		{#each diagnostics as d, i (i)}
			<span class={['qm-diag-line', { error: d.severity === 'error' }]}>{said(d, i)}</span>
		{/each}
	</div>
{/if}

<style>
	.qm-diag-list {
		display: flex;
		flex-direction: column;
		gap: var(--_qm-space-half);
	}
	.qm-diag-list.waiting {
		display: none;
	}
	.qm-diag-line {
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label);
	}
	.qm-diag-line.error {
		color: var(--_qm-danger);
	}
</style>
