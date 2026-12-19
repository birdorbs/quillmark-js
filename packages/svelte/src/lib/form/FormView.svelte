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
	:global(:where(.qm-form-box)) {
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		border-radius: 1px;
		outline-offset: 1px;
	}
	:global(:where(.qm-form-field, .qm-form-toggle)) {
		cursor: text;
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_qm-accent, #3b6cf6) 18%, transparent);
	}
	:global(:where(.qm-form-toggle)) {
		cursor: pointer;
	}
	:global(:where(.qm-form-box[data-unanswered])) {
		background: color-mix(in srgb, var(--_qm-accent, #3b6cf6) 6%, transparent);
	}
	:global(:where(.qm-form-box:hover)) {
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_qm-accent, #3b6cf6) 45%, transparent);
	}
	:global(:where(.qm-form-box:focus-visible, .qm-form-box[data-open])) {
		outline: 2px solid var(--_qm-accent, #3b6cf6);
		box-shadow: none;
		background: transparent;
	}
	:global(:where(.qm-form-box[data-open][data-overflows='true'])) {
		outline-color: var(--_qm-danger, #c33);
	}
	:global(:where(.qm-form-closed)) {
		background: repeating-linear-gradient(
			-45deg,
			transparent 0 4px,
			color-mix(in srgb, currentColor 6%, transparent) 4px 5px
		);
		cursor: not-allowed;
	}
	:global(:where(.qm-form-control)) {
		position: absolute;
		box-sizing: border-box;
		margin: 0;
		border: 0;
		border-radius: 0;
		outline: none;
		resize: none;
		overflow: hidden;
		color: #000;
		caret-color: #000;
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
		top: calc(100% + 6px);
		left: 0;
		z-index: 2;
		max-width: 36ch;
		padding: 6px 8px;
		border-radius: 6px;
		background: var(--_qm-surface-popover, #fff);
		box-shadow: var(--_qm-lift, 0 2px 8px rgb(0 0 0 / 0.2));
		color: var(--_qm-ink, #222);
		font: 12px/1.4 var(--_qm-font, system-ui);
		pointer-events: none;
	}
</style>
