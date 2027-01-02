<!--
  `@quillmark/svelte/preview`'s Svelte wrapper: mounts `createPreview` over a
  container div on mount and tears it down on unmount. No logic beyond wiring;
  paint.ts/bridge.ts/controller.ts own the behavior. Exposes the
  `PreviewController` verbs as instance methods (`bind:this`) for a consumer
  that drives `refresh`/`scrollToField`/`focusPosition`/`washField`/`markField`/`endFollow`/`setZoom`
  imperatively (e.g. after `session.apply` elsewhere).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { createPreview, type PreviewController, type PreviewOptions } from './controller.js';
	import { guardRebind } from '../core/rebind.svelte.js';
	import type { PreviewStringsInput } from './strings.js';
	import type { ChangeSet } from '@quillmark/wasm';
	import type { PreviewSession } from '../core/session.js';
	import type { DocPath, Landing, Place } from '../core/address.js';
	import type { EditorErrorHandler } from '../core/errors.js';

	/**
	 * Remount contract. `session` is live: a new one is shown in place (`setSession`),
	 * the zoom and the scroll standing. Every other prop `createPreview` closed over
	 * (`margin`, `onPick`, `onError`, `strings`, `onLayers`) binds once, when its container mounts;
	 * a later change is not observed, and each reports `rebind-ignored` when swapped.
	 * Drive in-place edits through the `refresh(change)` method, not a prop change.
	 *
	 * `onError` is itself once-bound, so a swapped handler means the report of its own
	 * swap reaches the handler it replaced. `class` and `style` land on the root element
	 * Svelte owns, so they stay live too.
	 */
	interface Props {
		/** A `LiveSession`, or a `WorkerSession`, whose compiles and paints leave the page's thread
		 *  free. */
		session: PreviewSession;
		/** Appended to the root's own class: the surface is a mounted element the
		 *  consumer positions, so it needs a handle for layout it owns. */
		class?: string;
		/** Merged onto the root. Free: theming lands on `data-qm-root` (core/theme.css),
		 *  not this attribute. */
		style?: string;
		margin?: number;
		onPick?: (at: Landing) => void;
		/** A page paint the backend refused; the error message state shows either way. */
		onError?: EditorErrorHandler;
		/** The surface's wording, keyed and partial (`PreviewStrings`). */
		strings?: PreviewStringsInput;
		/** The planes over the pages, whenever they are rebuilt ({@link PreviewOptions.onLayers}). */
		onLayers?: (layers: readonly HTMLElement[]) => void;
	}

	let {
		session,
		margin,
		onPick,
		onError,
		strings,
		onLayers,
		class: className,
		style
	}: Props = $props();

	let controller: PreviewController | undefined;

	guardRebind(
		() => ({ margin, onPick, onError, strings, onLayers }),
		'Remount the preview ({#key}) to rebind.'
	);

	$effect(() => {
		const next = session;
		untrack(() => controller?.setSession(next));
	});

	function mountPreview(container: HTMLDivElement): () => void {
		return untrack(() => {
			const mounted = createPreview(session, {
				container,
				margin,
				onPick,
				onError,
				strings,
				onLayers
			});
			controller = mounted;
			return () => {
				mounted.destroy();
				controller = undefined;
			};
		});
	}

	export function refresh(change: ChangeSet): void {
		controller?.refresh(change);
	}
	/** `false` when this compile places nothing at `field` ({@link PreviewController}). */
	export function scrollToField(field: DocPath): boolean {
		return controller?.scrollToField(field) ?? false;
	}
	/** Takes the editor's `onCaretMove` payload: `onCaretMove={preview.focusPosition}`. */
	export function focusPosition(at: Place): void {
		controller?.focusPosition(at);
	}
	/** Show an edit once the page holds it ({@link PreviewController}). */
	export function followEdit(at: Landing): void {
		controller?.followEdit(at);
	}
	/** `false` when this compile places nothing at `field` ({@link PreviewController}). */
	export function washField(field: DocPath): boolean {
		return controller?.washField(field) ?? false;
	}
	/** `undefined` clears the mark; `false` when this compile places nothing at `field`
	 *  ({@link PreviewController}). */
	export function markField(field: DocPath | undefined): boolean {
		return controller?.markField(field) ?? false;
	}
	/** The follow ends on a focus change ({@link PreviewController}), and the editor's
	 *  own signal is one: `onActiveLeafChange={preview.endFollow}`. */
	export function endFollow(): void {
		controller?.endFollow();
	}
	/** A fraction of actual size; `undefined` is the default fit ({@link PreviewController}). */
	export function setZoom(zoom: number | undefined): void {
		controller?.setZoom(zoom);
	}
	/** `undefined` at the default fit ({@link PreviewController}). */
	export function zoom(): number | undefined {
		return controller?.zoom();
	}
	/** One plane per page for a host to fill ({@link PreviewController}). */
	export function layers(): readonly HTMLElement[] {
		return controller?.layers() ?? [];
	}
	/** The colour drawn on `page` at a point in PDF points ({@link PreviewController}). */
	export function paperAt(page: number, x: number, y: number): string | undefined {
		return controller?.paperAt(page, x, y);
	}
	/** Stand the zoom pill over a strip across the pane's foot ({@link PreviewController}). */
	export function keepClear(strip: { top: number; bottom: number } | undefined): void {
		controller?.keepClear(strip);
	}
</script>

<div {@attach mountPreview} class="qm-preview {className ?? ''}" {style} data-qm-root></div>

<style>
	/* A detached root: the preview is not a descendant of the editor, so it carries
	   `data-qm-root` for the page rungs paint.ts reads (core/theme.css).

	   The desk as well as the paper: a sheet is at `--_qm-surface` (paint.ts), so the
	   tone behind it is the sunken rung and the gutter is the margin the sheet floats
	   in. Paper is the brighter plane at both poles, exactly as a card is over the
	   editor's own column, so the two panes step the same way. Both are
	   the surface's own, so a bare `<div>` is a mounting site. The viewport fits the
	   pages to the content box, padding off.

	   A flex column, so the zoom pill's dock can take the space under pages shorter than
	   the pane and stand at its corner (viewport.ts). The gutter is reserved, so a
	   scrollbar arriving with a taller zoom narrows nothing the default fits against, and
	   on both edges, so a page stands centred in the pane.
	   Scroll anchoring is off because the viewport holds the reader's place itself, on
	   every zoom and re-fit, and the browser's correction would land on top of it.
	   `touch-action` leaves a pinch to the viewport, which zooms the pages rather than
	   the host's page.

	   `:global(:where(…))` puts this promised class at zero rank (INVARIANTS §Styling). */
	:global(:where(.qm-preview)) {
		box-sizing: border-box;
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		/* The pane's width is the host's, never the document's, which is the same boundary
		   the editor states (`visual/VisualEditorInner.svelte` §`.qm-editor`): a page zoomed
		   wider than the pane scrolls inside it rather than widening it. `inline-size`, not
		   `size`: the column is as tall as the pages painted in it. */
		contain: inline-size;
		height: 100%;
		overflow: auto;
		scrollbar-gutter: stable both-edges;
		overflow-anchor: none;
		touch-action: pan-x pan-y;
		padding: var(--_qm-space-4);
		background: var(--_qm-surface-sunken);
	}
	/* Inset, so the scrollport does not clip it. */
	:global(:where(.qm-preview:focus-visible)) {
		outline: var(--_qm-ring);
		outline-offset: calc(-1 * var(--_qm-ring-reach));
	}

	/* The message in place of the pages (controller.ts): words about the pane, at the chrome's
	   label size, where a page would stand. */
	:global(:where(.qm-preview-message)) {
		padding: var(--_qm-space-5) var(--_qm-space-4);
		font-family: var(--_qm-font);
		font-size: var(--_qm-text-label);
		line-height: var(--_qm-leading-body);
		text-align: center;
	}
	:global(:where(.qm-preview-empty)) {
		color: var(--_qm-ink-label);
	}
	:global(:where(.qm-preview-error)) {
		color: var(--_qm-danger);
	}

	/* A link on the page (`links.ts`) draws nothing but the focus it takes. */
	:global(:where(.qm-page-link:focus-visible)) {
		outline: var(--_qm-ring);
		outline-offset: var(--_qm-ring-offset);
		border-radius: var(--_qm-radius-inner);
	}

	/* A clicked link's address and what to do with it (`bubble.ts`): a floating surface, over the
	   page it stands on and the next one down. One row, to cover little of the page: a long address
	   gives way from its end, which keeps the site's name, and the actions keep their width. Open
	   is filled, being what a click on a link usually wants. */
	:global(:where(.qm-link-bubble)) {
		position: absolute;
		z-index: 1;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--_qm-space);
		width: max-content;
		padding: var(--_qm-space);
		border: var(--_qm-border-width) solid var(--_qm-border-raised);
		border-radius: calc(var(--_qm-radius) + var(--_qm-space));
		background: var(--_qm-surface-raised);
		box-shadow: var(--_qm-lift);
		color: var(--_qm-ink);
		font-family: var(--_qm-font);
		font-size: var(--_qm-text-body);
		line-height: var(--_qm-leading-body);
		animation: qm-link-ask var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	@keyframes -global-qm-link-ask {
		from {
			opacity: 0;
			transform: scale(0.94);
		}
	}
	:global(:where(.qm-link-bubble > span)) {
		min-width: 0;
		padding-inline: var(--_qm-space-2);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: var(--_qm-text-label);
		color: var(--_qm-ink-label-raised);
	}
	:global(:where(.qm-link-bubble > :is(a, button))) {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		min-height: max(var(--_qm-tap-min), 2.25em);
		padding: 0 var(--_qm-space-3);
		border: 0;
		border-radius: var(--_qm-radius);
		background: var(--_qm-surface-pill);
		color: inherit;
		font: inherit;
		font-weight: var(--_qm-weight-mid);
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
	}
	:global(:where(.qm-link-bubble > a)) {
		background: var(--_qm-ink);
		color: var(--_qm-surface-raised);
	}
	@media (hover: hover) {
		:global(:where(.qm-link-bubble > button:hover)) {
			background: color-mix(in oklab, var(--_qm-ink) 15%, transparent);
		}
		:global(:where(.qm-link-bubble > a:hover)) {
			background: var(--_qm-ink-default);
		}
	}
	:global(:where(.qm-link-bubble > :is(a, button):focus-visible)) {
		outline: var(--_qm-ring);
		outline-offset: var(--_qm-ring-offset);
	}
	/* The link the bubble speaks for, in the tint a focused field's place wears. */
	:global(:where(.qm-link-asked)) {
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-accent-tint);
	}
	@media (forced-colors: active) {
		:global(:where(.qm-link-asked)) {
			outline: var(--_qm-border-width) solid Highlight;
		}
		:global(:where(.qm-link-bubble > :is(a, button))) {
			border: var(--_qm-border-width) solid ButtonText;
		}
	}

	/* A page takes the focus only as the place a jump led to, which its wash shows. */
	:global(:where(.qm-page-slot:focus)) {
		outline: none;
	}

	/* The arrival wash on the page (`wash.ts`): a plane at a field's box, its tone the editor's,
	   reaching a hair past the ink's tight box and rounded, as a control's wash is a box's own. Over
	   the canvas by tree order, the canvas being a slot's first child. */
	:global(:where(.qm-preview-wash)) {
		pointer-events: none;
	}
	:global(:where(.qm-preview-wash))::after {
		content: '';
		position: absolute;
		inset: calc(-1 * var(--_qm-space-half));
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-accent-wash);
		opacity: 0;
	}

	/* The resting pointer's answer (`hover.ts`): the page it rests on says a click lands, and the
	   field it would land in takes a tint. */
	:global(:where(.qm-preview-pick)) {
		cursor: pointer;
	}
	:global(:where(.qm-preview-hover, .qm-preview-mark)) {
		pointer-events: none;
	}
	:global(:where(.qm-preview-hover))::after {
		content: '';
		position: absolute;
		inset: calc(-1 * var(--_qm-space-half));
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-page-tint);
		animation: qm-preview-arrive var(--_qm-duration-slow) var(--_qm-ease-reverse);
	}
	@keyframes -global-qm-preview-arrive {
		from {
			opacity: 0;
		}
	}

	/* The focused field's place (`mark.ts`): a faint accent tint over each of its boxes, the hover
	   tint's shape in the hue the field's own focus wears. Forced colours drop a tint, so there it
	   is a hairline in the highlight colour. */
	:global(:where(.qm-preview-mark))::after {
		content: '';
		position: absolute;
		inset: calc(-1 * var(--_qm-space-half));
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-accent-tint);
		animation: qm-preview-arrive var(--_qm-duration-slow) var(--_qm-ease-reverse);
	}
	@media (forced-colors: active) {
		:global(:where(.qm-preview-mark))::after {
			outline: var(--_qm-border-width) solid Highlight;
		}
	}

	/* Sticky to the pane's bottom edge and stretched across it, so the pill's corner is
	   the pane's however the pages scroll; zero height, so it displaces nothing. */
	:global(:where(.qm-preview-dock)) {
		order: 1;
		flex: none;
		position: sticky;
		bottom: 0;
		inset-inline-start: 0;
		height: 0;
		margin-top: auto;
	}

	/* Floats over the desk, so it lifts the way a floating surface does (INVARIANTS §Styling), and says only the zoom: the label never changes. Tabular figures and a
	   floor as wide as `100%`, so a third digit never shifts its edge. It arrives at once and leaves on the reveal, so a glance at
	   it after a gesture still finds it. */
	:global(:where(.qm-preview-zoom)) {
		position: absolute;
		inset-inline-end: 0;
		bottom: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: calc(4ch + 2 * var(--_qm-space-2));
		min-height: var(--_qm-tap-min);
		padding: 0 var(--_qm-space-2);
		border: var(--_qm-border-width) solid var(--_qm-border-raised);
		border-radius: var(--_qm-radius-pill);
		background: var(--_qm-surface-popover);
		backdrop-filter: blur(var(--_qm-blur));
		box-shadow: var(--_qm-lift);
		color: var(--_qm-ink-label-raised);
		font-family: var(--_qm-font);
		font-size: var(--_qm-text-label);
		font-variant-numeric: tabular-nums;
		cursor: pointer;
		user-select: none;
		transition:
			opacity var(--_qm-duration-fast) var(--_qm-ease-reverse),
			color var(--_qm-duration-fast) var(--_qm-ease-reverse);
	}
	:global(:where(.qm-preview-zoom:hover)) {
		color: var(--_qm-ink);
	}
	:global(:where(.qm-preview-zoom:active)) {
		background: var(--_qm-surface-hover);
	}
	:global(:where(.qm-preview-zoom[data-idle])) {
		opacity: 0;
		pointer-events: none;
		transition: opacity var(--_qm-reveal);
	}
	/* A screen with no hover has no pointer to bring it back, and the pill is the way back
	   to the fit there, so it stays. */
	@media (hover: none) {
		:global(:where(.qm-preview-zoom[data-idle])) {
			opacity: 1;
			pointer-events: auto;
		}
	}
	:global(:where(.qm-preview-zoom:focus-visible)) {
		opacity: 1;
		pointer-events: auto;
		outline: var(--_qm-ring);
		outline-offset: var(--_qm-ring-offset);
	}
	@media (prefers-reduced-motion: reduce) {
		:global(:where(.qm-preview-zoom, .qm-preview-zoom[data-idle])) {
			transition: none;
		}
	}
</style>
