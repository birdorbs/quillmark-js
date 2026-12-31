<!--
  Fill's Svelte wrapper: a `Preview` with `createFill` laid over the planes it lends. No logic
  beyond wiring; `surface.ts` owns the behaviour. Carries the preview's verbs, so a workspace
  takes it as its preview, and `refresh` is where Fill learns the session compiled.
-->
<!--
@component
A PDF form's page with a control over each of its boxes.

@experimental
-->
<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import Preview from '../preview/Preview.svelte';
	import { guardRebind } from '../core/rebind.svelte.js';
	import { createFill, type FillController, type FillOptions } from './surface.js';
	import type { FillFaces } from './faces.js';
	import type { FillStringsInput } from './strings.js';
	import type { PreviewStringsInput } from '../preview/strings.js';
	import type { ChangeSet, Document, LiveSession, Quill } from '@quillmark/wasm';
	import type { DocPath, Landing, Place } from '../core/address.js';
	import type { EditorErrorHandler } from '../core/errors.js';

	/**
	 * Remount contract: `session`, `quill`, `doc` and `readOnly` are live, the zoom and the scroll
	 * standing across a swap, and every other prop binds once, when the surface mounts. A `doc` or
	 * `quill` is swapped in the same update as the session opened over it. `quill` and `doc` are
	 * borrowed.
	 */
	interface Props {
		quill: Quill;
		doc: Document;
		/** The boxes are the ones the quill's backend reports (`session.widgets()`), which today
		 *  only an `acroform` quill does: over any other, Fill is a plain preview. */
		session: LiveSession;
		/** Show the page without its boxes, as the preview draws it. */
		readOnly?: boolean;
		class?: string;
		style?: string;
		margin?: number;
		/** Fill wrote `field` in the document ({@link FillOptions.onWrite}). */
		onWrite?: (field: DocPath) => void;
		/** The host compiles ({@link FillOptions.settle}); unset, Fill compiles the session. */
		settle?: () => Promise<void>;
		/** A click on the page outside a box Fill opens, and a box edited through the schema's
		 *  control: the editor's `setCaret` takes either. */
		onPick?: (at: Landing) => void;
		/** Whether Fill has a write to take back and one to put back ({@link FillOptions.onHistory}). */
		onHistory?: FillOptions['onHistory'];
		onError?: EditorErrorHandler;
		faces?: Partial<FillFaces>;
		strings?: FillStringsInput;
		previewStrings?: PreviewStringsInput;
		/** The planes over the pages, whenever they are rebuilt, Fill's boxes laid in them. */
		onLayers?: (layers: readonly HTMLElement[]) => void;
	}

	let {
		quill,
		doc,
		session,
		readOnly = false,
		class: className,
		style,
		margin,
		onWrite,
		settle,
		onPick,
		onHistory,
		onError,
		faces,
		strings,
		previewStrings,
		onLayers
	}: Props = $props();

	let preview: Preview | undefined = $state();
	let fill: FillController | undefined;
	let lent: readonly HTMLElement[] = [];

	guardRebind(
		() => ({ onWrite, settle, onHistory, onError, faces, strings }),
		'Remount Fill ({#key}) to rebind.'
	);

	// The preview takes a new session in its own effect, before this component's, and lends the
	// planes for it there: Fill moves to that session first, so it never reads the replaced one.
	function lay(layers: readonly HTMLElement[]): void {
		lent = layers;
		untrack(() => fill?.setSession(session, { quill, doc }));
		fill?.lay(layers);
		onLayers?.(layers);
	}

	$effect(() => {
		const over = preview;
		if (!over) return;
		untrack(() => {
			fill = createFill(session, {
				quill,
				doc,
				preview: over,
				readOnly,
				onWrite,
				settle,
				onPick,
				onHistory,
				onError,
				faces,
				strings
			});
			fill.lay(lent);
		});
		return () => {
			fill?.destroy();
			fill = undefined;
		};
	});

	$effect(() => {
		const next = session;
		const over = { quill, doc };
		untrack(() => fill?.setSession(next, over));
	});

	$effect(() => {
		const on = readOnly;
		untrack(() => fill?.setReadOnly(on));
	});

	onDestroy(() => fill?.destroy());

	/** Repaint, then read the compile's boxes: the host's hop after each `session.update`. */
	export function refresh(change: ChangeSet): void {
		preview?.refresh(change);
		fill?.sync();
	}
	/** Close the open box; resolves once the page under it is current. */
	export function close(): Promise<void> {
		return fill?.close() ?? Promise.resolve();
	}
	/** Take back Fill's newest write; `false` where there is none. */
	export function undo(): boolean {
		return fill?.undo() ?? false;
	}
	/** Put back the write `undo` took last. */
	export function redo(): boolean {
		return fill?.redo() ?? false;
	}
	export function scrollToField(field: DocPath): boolean {
		return preview?.scrollToField(field) ?? false;
	}
	export function focusPosition(at: Place): void {
		preview?.focusPosition(at);
	}
	export function followEdit(at: Landing): void {
		preview?.followEdit(at);
	}
	export function washField(field: DocPath): boolean {
		return preview?.washField(field) ?? false;
	}
	export function markField(field: DocPath | undefined): boolean {
		return preview?.markField(field) ?? false;
	}
	export function endFollow(): void {
		preview?.endFollow();
	}
	export function setZoom(zoom: number | undefined): void {
		preview?.setZoom(zoom);
	}
	export function zoom(): number | undefined {
		return preview?.zoom();
	}
	export function layers(): readonly HTMLElement[] {
		return preview?.layers() ?? [];
	}
	export function paperAt(page: number, x: number, y: number): string | undefined {
		return preview?.paperAt(page, x, y);
	}
</script>

<Preview
	bind:this={preview}
	{session}
	{margin}
	{onPick}
	{onError}
	strings={previewStrings}
	onLayers={lay}
	class="qm-fill {className ?? ''}"
	{style}
/>

<style>
	/* Every box is the page's own: at rest Fill draws a tint and nothing else, and the raster
	   under it is the render. `:global(:where(…))` keeps each rule at zero rank
	   (INVARIANTS §Styling); only `.qm-fill` is promised. */
	:global(:where(.qm-fill-stop)) {
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		appearance: none;
	}
	:global(:where(.qm-fill-in-place)) {
		cursor: text;
	}
	:global(:where(.qm-fill-in-place[data-kind='choice'], .qm-fill-toggle, .qm-fill-pop-out)) {
		cursor: pointer;
	}
	:global(:where(.qm-fill-pop-out:disabled, .qm-fill-closed)) {
		cursor: default;
	}

	/* The tints multiply, so they tone the page's own ink and rules rather than veil them. */
	:global(:where(.qm-fill-stop))::before {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		mix-blend-mode: multiply;
		transition: background-color var(--_qm-duration-fast);
	}
	:global(:where(.qm-fill-stop[data-unanswered]))::before {
		background: var(--_qm-accent-tint);
	}
	/* A pointer's rest only where one rests: on a touch screen WebKit takes a tap whose hover
	   reveals something as that hover alone, and the box would need a second tap to open. */
	@media (hover: hover) {
		:global(:where(.qm-fill-stop:not(.qm-fill-closed, :disabled):hover))::before {
			background: var(--_qm-page-tint);
		}
	}
	/* No ring: one around a box crosses the form's own rules and its neighbours. The box the
	   reader is in takes a rule along its foot, drawn inside it. */
	:global(:where(.qm-fill-stop:focus-visible, .qm-fill-stop[data-open])) {
		outline: none;
	}
	:global(:where(.qm-fill-stop:focus-visible, .qm-fill-stop[data-open]))::before {
		z-index: 1;
		box-shadow: inset 0 calc(-1 * var(--_qm-ring-width)) 0 var(--_qm-accent);
		mix-blend-mode: normal;
	}
	:global(:where(.qm-fill-stop[data-open]))::before {
		background: transparent;
	}
	:global(:where(.qm-fill-stop:is([data-refused], [data-overflows], [data-unencodable])))::before {
		mix-blend-mode: normal;
		box-shadow: inset 0 calc(-1 * var(--_qm-ring-width)) 0 var(--_qm-danger);
	}
	/* The field the focus is in elsewhere takes that rule on its box here, not the preview's
	   tint, which on a page of boxes says unanswered. */
	:global(:where(.qm-page-slot:has(.qm-fill-stop) .qm-preview-mark)) {
		box-shadow: inset 0 calc(-1 * var(--_qm-ring-width)) 0 var(--_qm-accent);
		animation: qm-preview-arrive var(--_qm-duration-slow) var(--_qm-ease-reverse);
	}
	:global(:where(.qm-page-slot:has(.qm-fill-stop) .qm-preview-mark))::after {
		display: none;
	}
	@media (forced-colors: active) {
		:global(:where(.qm-fill-stop:focus-visible, .qm-fill-stop[data-open])) {
			outline: var(--_qm-border-width) solid Highlight;
		}
		:global(:where(.qm-page-slot:has(.qm-fill-stop) .qm-preview-mark)) {
			outline: var(--_qm-border-width) solid Highlight;
		}
	}

	/* The face, the size and the origin come from the engine's fit (`surface.ts`). What is here
	   keeps a browser from setting the text any way the page's own drawing does not. */
	:global(:where(.qm-fill-control)) {
		position: absolute;
		box-sizing: border-box;
		margin: 0;
		border: 0;
		border-radius: 0;
		outline: none;
		overflow: hidden;
		/* mint: a form's value is drawn in black whatever the theme, as the PDF draws it */
		color: black;
		font-kerning: none;
		font-variant-ligatures: none;
		font-synthesis: none;
		/* The PDF draws a value in the face's regular weight, which the files are */
		font-weight: normal;
		font-style: normal;
		letter-spacing: 0;
		word-spacing: 0;
		text-align: start;
		text-rendering: geometricPrecision;
		white-space: pre;
		appearance: none;
		cursor: text;
	}
	:global(:where(.qm-fill-control[data-multiline='true'])) {
		white-space: pre-wrap;
		overflow-wrap: break-word;
	}
	:global(:where(select.qm-fill-control)) {
		cursor: pointer;
	}
	:global(:where(.qm-fill-status)) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* A box's note: in the top layer, laid by `surface.ts` along the foot of the part of the pane
	   the reader sees, so it is the same size and in reach at any zoom and covers no box the
	   reader is in. Opaque, since it can lie over the page's own print: a translucent surface
	   there reads as two texts at once. */
	:global(:where(.qm-fill-note)) {
		position: fixed;
		inset: auto;
		z-index: 3;
		box-sizing: border-box;
		display: flex;
		align-items: flex-start;
		gap: var(--_qm-space-2);
		max-height: var(--_qm-fill-note-tall, 40vh);
		margin: 0;
		padding: var(--_qm-space-2) var(--_qm-space-2) var(--_qm-space-2) var(--_qm-space-3);
		overflow: hidden;
		border: 0;
		border-top: var(--_qm-border-width) solid var(--_qm-border-raised);
		background: var(--_qm-surface-raised);
		box-shadow: var(--_qm-lift);
		color: var(--_qm-ink);
		font-family: var(--_qm-font);
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-body);
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
		animation: qm-preview-arrive var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	:global(:where(.qm-fill-note[data-away])) {
		visibility: hidden;
	}
	/* Two lines at rest, cut between lines and never through one. */
	:global(:where(.qm-fill-note-body)) {
		flex: 1 1 auto;
		min-width: 0;
		max-width: var(--_qm-measure);
		max-height: calc(2em * var(--_qm-leading-body));
		max-height: 2lh;
		overflow: hidden;
	}
	:global(:where(.qm-fill-note[data-wide] > .qm-fill-note-body)) {
		align-self: stretch;
		max-height: none;
		overflow: auto;
		overscroll-behavior: contain;
	}
	:global(:where(.qm-fill-note-body p)) {
		display: inline;
		margin: 0;
	}
	:global(:where(.qm-fill-note-name)) {
		font-weight: var(--_qm-weight-strong);
	}
	:global(:where(.qm-fill-note-format)) {
		color: var(--_qm-ink-label-raised);
	}
	:global(:where(.qm-fill-note-wrong)) {
		color: var(--_qm-danger);
	}
	:global(:where(.qm-fill-note-more)) {
		flex: none;
		box-sizing: border-box;
		min-width: var(--_qm-tap-min);
		min-height: var(--_qm-tap-min);
		margin: calc(-1 * var(--_qm-space-2)) 0;
		padding: 0 var(--_qm-space-2);
		border: 0;
		border-radius: var(--_qm-radius);
		background: transparent;
		color: var(--_qm-ink-label);
		font: inherit;
		text-decoration: underline;
		text-underline-offset: 0.15em;
		cursor: pointer;
		appearance: none;
	}
	:global(:where(.qm-fill-note-more[hidden])) {
		display: none;
	}
	@media (hover: hover) {
		:global(:where(.qm-fill-note-more:hover)) {
			color: var(--_qm-accent);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(:where(.qm-fill-note)) {
			animation: none;
		}
	}
</style>
