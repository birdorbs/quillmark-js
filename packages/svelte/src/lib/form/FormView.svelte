<!--
  Form view: the preview with every form box typed in place. Composes `Preview` and lays its stops
  into the layers the preview lends; the preview itself stays a pure view. Writes go through
  `quill.writer(doc)` and the session recompiles behind the open box's cover.
-->
<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import Preview from '../preview/Preview.svelte';
	import { createFormView, loadFormFaces, type FormFamily, type FormView } from './form.js';
	import type { Document, LiveSession, Quill } from '@quillmark/wasm';

	interface Props {
		quill: Quill;
		doc: Document;
		session: LiveSession;
		/** The URL of each form face the quill's widgets name. */
		faces?: Partial<Record<FormFamily, string>>;
		class?: string;
		onCommit?: () => void;
	}

	let { quill, doc, session, faces = {}, class: className, onCommit }: Props = $props();

	let preview: Preview | undefined = $state();
	let view: FormView | undefined;
	let pending: readonly HTMLElement[] | undefined;

	function onLayers(layers: readonly HTMLElement[]): void {
		if (view) view.mount(layers);
		else pending = layers;
	}

	$effect(() => {
		const p = preview;
		if (!p) return;
		untrack(() => {
			view = createFormView({
				quill,
				doc,
				session,
				preview: p,
				faces,
				onCommit
			});
			void loadFormFaces(faces).then(() => view?.mount(pending ?? p.layers()));
		});
	});

	onDestroy(() => view?.destroy());
</script>

<Preview
	bind:this={preview}
	{session}
	margin={1}
	{onLayers}
	class="qm-form-view {className ?? ''}"
/>

<style>
	/* The resting stops draw only the editor's own tints: the page under them is the render. */
	:global(:where(.qm-form-box)) {
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		border-radius: var(--_qm-radius-inner);
	}
	:global(:where(.qm-form-field)) {
		cursor: text;
	}
	:global(:where(.qm-form-toggle)) {
		cursor: pointer;
	}
	:global(:where(.qm-form-box[data-unanswered])) {
		background: var(--_qm-accent-tint);
	}
	:global(:where(.qm-form-box:hover)) {
		background: var(--_qm-page-tint);
	}
	:global(:where(.qm-form-box:focus-visible, .qm-form-box[data-open])) {
		outline: var(--_qm-ring);
		outline-offset: var(--_qm-ring-offset);
		background: transparent;
	}
	:global(:where(.qm-form-box[data-open][data-overflows='true'])) {
		outline-color: var(--_qm-danger);
	}
	:global(:where(.qm-form-closed)) {
		background: var(--_qm-surface-well);
		opacity: var(--_qm-opacity-muted);
		cursor: not-allowed;
	}
	/* Geometry and face come from the engine's fit (form.ts); what is left keeps the browser
	   from setting the text any way the appearance does not. */
	:global(:where(.qm-form-control)) {
		position: absolute;
		box-sizing: border-box;
		margin: 0;
		border: 0;
		border-radius: 0;
		outline: none;
		overflow: hidden;
		/* mint: the appearance stream fills value text in black (`0 g`), whatever the theme */
		color: black;
		font-kerning: none;
		font-variant-ligatures: none;
		font-synthesis: none;
		letter-spacing: 0;
		word-spacing: 0;
		text-rendering: geometricPrecision;
		white-space: pre;
		appearance: none;
	}
	:global(:where(.qm-form-control[data-multiline='true'])) {
		white-space: pre-wrap;
		overflow-wrap: break-word;
	}
	:global(:where(.qm-form-box[data-open][data-help]))::after {
		content: attr(data-help);
		position: absolute;
		top: calc(100% + var(--_qm-space-2));
		left: 0;
		z-index: 2;
		max-width: var(--_qm-measure);
		padding: var(--_qm-space-2) var(--_qm-space-3);
		border-radius: var(--_qm-radius);
		background: var(--_qm-surface-popover);
		box-shadow: var(--_qm-lift);
		color: var(--_qm-ink);
		font: inherit;
		font-family: var(--_qm-font);
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-body);
		pointer-events: none;
	}
</style>
