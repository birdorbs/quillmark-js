<!--
 The formatting selection popover. One popover,
 shell-owned, observing the active leaf through
 `getActiveLeaf`: the VisualEditor's accessor over its `leaves` registry, and
 the whole of what this surface knows about the editor. The active leaf is a
 field's or a by-value one (an array's element, a subform's cell), reached through
 its views. A non-empty selection in the active leaf
 raises it over that leaf's selection rect, or in a table cell under the cell's row,
 which it would otherwise cover; each button dispatches a mark toggle
 command straight at the leaf's `EditorView`, whose own `dispatchTransaction` commits
 the result as it commits a keystroke: a field's lowers it to `markOps` through
 `apply` (field.ts), a by-value leaf's hands the re-encoded value to its parent
 (`ProseValue`). This component never touches the content. The keymap mirror
 (Mod-b/i/u, Mod-Shift-x, Mod-e) lives in the codec's keymap (field.ts); this is
 the pointer affordance for all six marks. Mod-K is this surface's own key, the
 prompt it raises being this surface's: a document `keydown` the leaf's keymap left
 unclaimed. Over a leaf that holds lists, two more buttons number or bullet every
 selected line, or take the marker off where every one carries it: the codec's
 `toggleList`, whose keys (Mod-Shift-7/8) the leaf's keymap binds. Where the host
 handed the editor a font library, or the selection already sets a family, a picker
 sets the selection's family or takes it back to the surrounding face (`fonts.ts`).

 Selection observation. The view's `dispatchTransaction` is the leaf's
 (read-only), so there is no hook to observe transactions from outside.
 Fallback: a document-level `selectionchange` listener, coalesced to one
 `requestAnimationFrame`-deferred check (see `deferredSync` below: a bare
 microtask is not late enough; verified a "select all" gesture fires several
 transient `selectionchange` events first). `focusout` keeps the popover honest
 when focus leaves the leaf.

 A press holds it down, which is what makes the surface answer a selection rather
 than a pointer: a drag fires `selectionchange` on every frame, so a surface driven
 by that alone rises on the first character and rides the cursor across the text it
 is covering. Keyboard selection holds nothing, so it waits instead: a rise with no
 release behind it comes once the selection has stood still for `SETTLE_MS`, so a
 Shift-arrow run, or a select-all on its way to a cut, raises nothing until it stops.
 A lowering never waits, and an open surface follows each step.

 Nothing here watches scroll. `sync` decides whether the surface is up, which a
 scroll does not change; where it sits is the anchor's own question, and the anchor
 answers it by measuring when floating-ui asks rather than by being handed a rect
 (`codec/anchor.ts`).

 Focus discipline. Three failure modes a naive Popover.Content invites:
 (1) its default `trapFocus` (true) redirects any focus landing outside its
 DOM back inside; which would make it impossible to click back into
 the editor to change the selection while the popover is showing. Fixed
 by `trapFocus={false}`.
 (2) its open-auto-focus (unconditional on mount, regardless of trapFocus;
 verified against bits-ui's FocusScope) would steal focus from the
 editor onto the first button the instant the popover appears. Fixed by
 `onOpenAutoFocus` calling `preventDefault`.
 (3) its default `onCloseAutoFocus` returns focus to the element focused
 before open (the prose leaf holding the selection). Clicking a native
 input (card-title, TextField, NumberField) while the popover is open
 bounces focus off that input back to the leaf; ProseMirror re-asserts
 the retained selection and the browser scrolls it into view, yanking
 the viewport off the clicked field. Fixed by `onCloseAutoFocus`
 calling `preventDefault`: the intentional returns after mark toggle
 / link submit go through `view.focus` in `toggle`/`submitLink`.
 A mark button also swallows its own `mousedown` (prosemirror-menu's own
 trick): without it, the browser's default mousedown action focuses the
 button before `click` fires, blurring the editor and collapsing the
 selection the command is supposed to act on.

 Under a finger the bar docks above the on-screen keyboard instead (`docked`), up as long
 as the caret is in a leaf it can do something to: the marks over a selection, and at a
 bare caret in a body the text styles, the lists, a table and the `/` menu. It is drawn in
 the top layer, which no pane clips, and placed against the visual viewport, which the
 keyboard shortens and the layout viewport does not.

 The keyboard's way in. Alt-F10 over a selection raises the surface at once and puts
 the focus on its first control, which is the only route to the font picker a keyboard
 has and one more to the buttons its chords already reach. Worked from there, the
 surface keeps the focus: Tab and Shift-Tab walk its controls and wrap, the arrows step
 between buttons, an action leaves the focus where it is so a second can follow, and
 Escape hands the focus back to the selection with the surface still up. Entered by a
 press instead, the surface is a pointer's and every action returns the focus to the
 text, as before.
-->
<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { keycap, keyshortcut, wording } from './strings.js';

	// The surface's words, ambient from the editor root; the package's English
	// off-tree, so this component renders standalone too.
	const t = wording();
	import { keydownHandler } from 'prosemirror-keymap';
	import { NodeSelection, type Command, type Selection } from 'prosemirror-state';
	import type { EditorView } from 'prosemirror-view';
	import type { MarkType } from 'prosemirror-model';
	import { Popover } from 'bits-ui';
	import Icon from './icons/Icon.svelte';
	import type { IconName } from './icons/nodes.js';
	import {
		FIELD_KEYS,
		LIST_KEYS,
		carriesMark,
		hasMarks,
		listsAll,
		pressSlash,
		pressTable,
		styleAt,
		toStyle,
		markToggle,
		rangeAnchor,
		toggleList,
		type RangeAnchor,
		isOffered,
		justOffered
	} from '../core/codec/index.js';
	import { across } from '../core/codec/anchor.js';
	import type { ActiveProse } from './leaves.js';
	import { clearLink, hrefInSelection, normalizeHref, setLink } from './links.js';
	import { familyInSelection, setFamily } from './fonts.js';
	import { spacePx } from '../core/rungs.js';
	import './controls.css';

	interface Props {
		/** The observation seam VisualEditor exposes over its `leaves` registry. */
		getActiveLeaf: () => ActiveProse | undefined;
		/** The families the host's font library offers, in its order. */
		families?: string[];
		/** The name the picker shows for a family, where it is not the family itself. */
		fontLabels?: Readonly<Record<string, string>>;
	}
	let { getActiveLeaf, families = [], fontLabels = {} }: Props = $props();

	const SETTLE_MS = 450;
	/** The six content formatting marks. `anchor` is withheld: it draws nothing until
	 *  comments do. A mark's string is its name, to assistive tech and in its tip
	 *  (`core/tooltip.ts`); its shortcut is read off the binding, drawn in the tip and
	 *  stated as `aria-keyshortcuts`, so the name is never the chord too. */
	const MARKS: { name: string; icon: IconName; label: string; keys: string }[] = $derived([
		{ name: 'strong', icon: 'bold', label: t.strings.formatBold, keys: FIELD_KEYS.bold },
		{ name: 'em', icon: 'italic', label: t.strings.formatEmphasis, keys: FIELD_KEYS.italic },
		{
			name: 'underline',
			icon: 'underline',
			label: t.strings.formatUnderline,
			keys: FIELD_KEYS.underline
		},
		{
			name: 'strike',
			icon: 'strikethrough',
			label: t.strings.formatStrikethrough,
			keys: FIELD_KEYS.strike
		},
		{ name: 'code', icon: 'code', label: t.strings.formatCode, keys: FIELD_KEYS.code },
		{ name: 'link', icon: 'link', label: t.strings.formatLink, keys: FIELD_KEYS.link }
	]);

	const LISTS: { ordered: boolean; icon: IconName; label: string; keys: string }[] = $derived([
		{
			ordered: false,
			icon: 'list',
			label: t.strings.formatBulletedList,
			keys: LIST_KEYS.bulleted
		},
		{
			ordered: true,
			icon: 'list-ordered',
			label: t.strings.formatNumberedList,
			keys: LIST_KEYS.numbered
		}
	]);

	/** Whether the bar docks above the on-screen keyboard: a finger, and no pointer that rests. */
	const docked = globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches ?? false;
	/** Docked: whether text is selected, or the caret stands bare. */
	let selecting = $state(false);
	let stylesOpen = $state(false);
	/** The caret's block, as `styleAt` reads it. */
	let style = $state<number | null>(null);
	let canTable = $state(false);
	let canInsert = $state(false);
	const STYLES: { level: number; label: string }[] = $derived([
		{ level: 0, label: t.strings.formatPlain },
		{ level: 1, label: t.strings.slashName('heading') },
		{ level: 2, label: t.strings.slashName('subheading') }
	]);

	let open = $state(false);
	/** The buttons whose formatting the whole selection carries, by their icon. One carried
	 *  in part is not among them: a press puts it on the rest. */
	let pressed = $state<readonly IconName[]>([]);
	/** Whether the leaf under the selection holds lists: a body does, a one-line field
	 *  and a table cell do not. */
	let listable = $state(false);
	/** Whether the leaf under the selection declares `font_family`: a `text` leaf does not. */
	let markable = $state(false);
	/** The family the selection is set in, `''` for none and `null` for several. */
	let family = $state<string | null>('');
	/** Whether the picker draws: the leaf declares the mark, and there is a family to
	 *  offer or one under the selection to clear, mixed with others or with none. */
	const fontable = $derived(markable && (families.length > 0 || family !== ''));
	/** The picker's options: the library's families, and the selection's own where the
	 *  library lacks it, so the picker always shows what the document says. */
	const familyOptions = $derived(
		family && !families.includes(family) ? [...families, family] : families
	);
	/** The picker's value over a selection setting several families: no family's. */
	const MIXED = '\u0000';
	/** The view the surface rose over. The picker takes the focus, and a cell view
	 *  without it is no longer the leaf's `focusedView`. */
	let surfaceView: EditorView | undefined;
	/** A pointer is down outside this surface: the selection is still being made. */
	let pointing = false;
	/** The press is on text, so its release settles a selection. */
	let onText = false;
	/** The selection a press fell on or a key raised the bar over, the writer's from then on. */
	let taken: Selection | undefined;
	/** The surface is being worked from the keyboard: entered by its key, until the focus
	 *  goes back to the text or anywhere else. */
	let keyed = false;
	let linkPromptOpen = $state(false);
	/** Whether the selection carried a link when the prompt was raised. */
	let linkPresent = $state(false);
	let linkValue = $state('');
	/** The view the prompt was raised over. The prompt takes the focus, and a cell view
	 *  without it is no longer the leaf's `focusedView`. */
	let promptView: EditorView | undefined;
	let promptInput = $state<HTMLInputElement | undefined>(undefined);
	let contentEl = $state<HTMLElement | undefined>(undefined);
	/** The root to portal into: `document.body` escapes the editor's subtree and
	 * the consumer's dials with it, so a pane-scoped palette misses this surface.
	 * Resolved from the active leaf's own DOM, so the popover lands inside whichever
	 * root raised it; `undefined` falls back to bits-ui's `document.body` for a leaf
	 * mounted outside any root. */
	let portalTarget = $state<HTMLElement | undefined>(undefined);

	/** The selection the surface hangs off, live rather than measured (`codec/anchor.ts`): floating-ui re-reads it through every scroll and reflow, so `sync` mints one only when the range moves. A new object each time it does, so bits-ui's `watch( => opts.customAnchor.current, …)` sees the change and repositions (a mutated-in-place object would not). */
	let anchor = $state<RangeAnchor | undefined>(undefined);
	/** Below a table cell's row, where above it the surface covers the row above and
	 *  takes the presses and drops meant for it. */
	let side = $state<'top' | 'bottom'>('top');

	/** The view the caret is actually in: the leaf's own, or the nested cell view of a
	 * table island (`codec/table-view.ts`). The six marks are the inline schema's
	 * too, so a selection in a cell raises the same popover and toggles the same
	 * commands. */
	function activeLeafView(): EditorView | undefined {
		return getActiveLeaf()?.views.focusedView();
	}

	function sync(wait = false): void {
		clearTimeout(settling);
		const insidePopover =
			!!contentEl && !!document.activeElement && contentEl.contains(document.activeElement);
		// Interacting with the popover itself (e.g. the link input): leave state as-is.
		// Costs nothing to hold: the anchor minted below goes on measuring while this
		// returns early, so a surface frozen here still tracks the selection it covers.
		if (insidePopover) return;
		if (pointing) return;
		const view = activeLeafView();
		// A non-empty selection that is not a node's. Select-all is one: an `AllSelection`,
		// which spans text like any range. A node selection covers a leaf block (an island,
		// a rule), which has nothing to format and is exactly where Escape out of a table
		// cell lands.
		const selection = view?.state.selection;
		// Docked, a bare caret in a body is one the bar has something for too.
		const bare = docked && !!selection?.empty && !!view?.state.schema.nodes.list_item;
		const formattable =
			!!selection && (bare || !selection.empty) && !(selection instanceof NodeSelection);
		// …in a leaf that has formatting at all. A `text` leaf declares no mark types
		// (`plaintextSchema`, `plainSchema`), so this surface withholds itself over one
		// entirely, the way it never rises over a form control: the value is literal
		// text, and a mark on it is a value the boundary refuses to coerce back.
		if (
			!view ||
			!view.hasFocus() ||
			!formattable ||
			!hasMarks(view.state.schema) ||
			!(docked || hasText(view))
		) {
			open = false;
			linkPromptOpen = false;
			stylesOpen = false;
			return;
		}
		if (docked) {
			dock(view, !bare);
			return;
		}
		// Selected to be typed over, not to be formatted: the bar would cover the page as a card is
		// added. Its key and a press on the text still raise it.
		if (wait && selection !== taken && isOffered(selection)) {
			open = false;
			return;
		}
		if (wait && !open) {
			settling = setTimeout(() => sync(), SETTLE_MS);
			return;
		}
		portalTarget = view.dom.closest<HTMLElement>('[data-qm-root]') ?? undefined;
		listable = !!view.state.schema.nodes.list_item;
		markable = !!view.state.schema.marks.font_family;
		readState(view);
		surfaceView = view;
		const { from, to } = view.state.selection;
		const cell = view.dom.closest('.qm-table-cell');
		const row = cell?.closest('tr');
		anchor = row ? across(rangeAnchor(view, from, to), [row, cell!]) : rangeAnchor(view, from, to);
		side = row ? 'bottom' : 'top';
		open = true;
	}

	/** Raise or refresh the docked bar over `view`. */
	function dock(view: EditorView, selected: boolean): void {
		listable = !!view.state.schema.nodes.list_item;
		markable = !!view.state.schema.marks.font_family;
		selecting = selected;
		if (selected) stylesOpen = false;
		readState(view);
		style = styleAt(view.state);
		canTable = pressTable(view, true);
		canInsert = pressSlash(view, true);
		surfaceView = view;
		open = true;
		void tick().then(() => {
			place();
			clearCaret(view);
		});
	}

	const DOCK_GAP_PX = 8;
	/** The page is in a frame that is never told of the keyboard, so the bar goes to the head of
	 *  the pane, where the keyboard cannot cover it. */
	let blind = false;
	let watching: ReturnType<typeof setTimeout> | undefined;

	function place(): void {
		if (!contentEl || !docked) return;
		const seen = window.visualViewport;
		if (!seen) return;
		if (window.innerHeight - seen.height > 80) blind = false;
		const pane = surfaceView && scroller(surfaceView.dom);
		const top = blind
			? Math.max(pane?.getBoundingClientRect().top ?? 0, seen.offsetTop) + DOCK_GAP_PX
			: seen.offsetTop + seen.height - contentEl.offsetHeight - DOCK_GAP_PX;
		contentEl.style.top = `${top}px`;
		contentEl.style.left = `${seen.offsetLeft + DOCK_GAP_PX}px`;
		contentEl.style.width = `${seen.width - 2 * DOCK_GAP_PX}px`;
	}

	function scroller(from: Element): HTMLElement | undefined {
		for (let el = from.parentElement; el; el = el.parentElement)
			if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
		return undefined;
	}

	/** Room under the pane's last line for the keyboard and the bar, so a caret there can rise
	 *  past them. */
	function makeRoom(pane: HTMLElement | undefined): void {
		const seen = window.visualViewport;
		if (!pane || !seen || !contentEl) return;
		const covered = pane.getBoundingClientRect().bottom - (seen.offsetTop + seen.height);
		pane.style.paddingBottom = `${Math.max(covered, 0) + contentEl.offsetHeight + 3 * DOCK_GAP_PX}px`;
	}

	/** Keep the caret's line above the bar, which the browser's own reveal knows nothing of. */
	function clearCaret(view: EditorView): void {
		if (!contentEl || blind || view.isDestroyed) return;
		const under =
			view.coordsAtPos(view.state.selection.head).bottom +
			DOCK_GAP_PX -
			contentEl.getBoundingClientRect().top;
		if (under <= 0) return;
		const pane = scroller(view.dom);
		const from = pane?.scrollTop ?? 0;
		pane?.scrollBy(0, under);
		const left = under - ((pane?.scrollTop ?? 0) - from);
		if (left > 0) window.scrollBy(0, left);
	}

	/** The docked bar in the top layer, following the keyboard for as long as it is up. */
	function follow(el: HTMLElement): () => void {
		el.showPopover?.();
		const seen = window.visualViewport;
		const height = seen?.height ?? 0;
		const pane = surfaceView && scroller(surfaceView.dom);
		const resized = () => {
			place();
			makeRoom(pane);
			if (surfaceView) clearCaret(surfaceView);
		};
		seen?.addEventListener('resize', resized);
		seen?.addEventListener('scroll', place);
		window.addEventListener('scroll', place, { passive: true });
		clearTimeout(watching);
		if (window !== window.top && window.innerHeight - height <= 80)
			watching = setTimeout(() => {
				blind = Math.abs((seen?.height ?? 0) - height) < 80;
				place();
			}, 900);
		place();
		makeRoom(pane);
		return () => {
			clearTimeout(watching);
			if (pane) pane.style.paddingBottom = '';
			seen?.removeEventListener('resize', resized);
			seen?.removeEventListener('scroll', place);
			window.removeEventListener('scroll', place);
		};
	}

	function pickStyle(level: number): void {
		const view = actedOn();
		if (!view) return;
		toStyle(level)(view.state, view.dispatch);
		stylesOpen = false;
		settle(view);
	}
	function press(act: (view: EditorView) => boolean): void {
		const view = actedOn();
		if (view) act(view);
		deferredSync();
	}

	/** What the selection carries, for the controls to state. Apart from `sync`, which
	 *  leaves a surface holding the focus as it is, since an action from there changes it. */
	function readState({ state }: EditorView): void {
		const { marks } = state.schema;
		pressed = [
			...MARKS.filter((m) => marks[m.name] && carriesMark(state, marks[m.name])),
			...LISTS.filter((l) => listsAll(state, l.ordered))
		].map((b) => b.icon);
		family = familyInSelection(state);
	}

	/** Whitespace alone is a selection the pointer makes by accident, at the end of a
	 *  line or between two words, and every mark over it is invisible. */
	function hasText(view: EditorView): boolean {
		const { from, to } = view.state.selection;
		return view.state.doc.textBetween(from, to, ' ', ' ').trim().length > 0;
	}

	// A burst of DOM events (verified: browser "select all" processing fires
	// `selectionchange` several times, transiently empty before landing on the
	// final range) must coalesce to one settled check, not one `sync()` per
	// event: reacting to each intermediate state mounts/unmounts
	// `Popover.Content` repeatedly within a few event-loop turns, which is both
	// visibly unstable (a moving, momentarily detached click target) and races
	// bits-ui's own internal effects (observed: Svelte's
	// `derived_inert` warning from a stale read after a too-fast unmount). A
	// microtask is not late enough: those transient events are themselves
	// separated by microtasks. `requestAnimationFrame` is: it runs once
	// per-frame, after the browser has finished dispatching every synchronous
	// consequence of the user gesture, so it always reads the final, settled
	// selection. `pending` collapses a burst to a single scheduled callback.
	let pending = false;
	let rafHandle = 0;
	/** The check in flight answers a pointer's release, which raises at once. */
	let released = false;
	let settling: ReturnType<typeof setTimeout> | undefined;
	function deferredSync(): void {
		if (pending) return;
		pending = true;
		rafHandle = requestAnimationFrame(() => {
			pending = false;
			const wait = !released;
			released = false;
			sync(wait);
		});
	}

	function onPointerDown(e: PointerEvent): void {
		// A press on the surface is not a selection gesture, and lowering it here would
		// take the button out from under the pointer before its click.
		if (docked || contentEl?.contains(e.target as Node)) return;
		pointing = true;
		const held = activeLeafView()?.state.selection;
		onText =
			e.target instanceof Element &&
			!!e.target.closest('.ProseMirror') &&
			!(held && justOffered(held));
		if (onText) taken = held;
		open = false;
	}
	function onPointerUp(): void {
		if (!pointing) return;
		pointing = false;
		released = onText;
		deferredSync();
	}

	// A burst-coalescing rAF or a settling rise may still be in flight at teardown;
	// cancel both so `sync()` never runs against the destroyed component.
	onDestroy(() => {
		if (pending) cancelAnimationFrame(rafHandle);
		pending = false;
		clearTimeout(settling);
	});

	// Any close path that bypasses `sync` (a press outside: bits-ui flips `open`
	// itself) must not leave a stale prompt for the
	// next open.
	$effect(() => {
		if (!open) {
			linkPromptOpen = false;
			keyed = false;
			entering = false;
		}
	});

	/** The surface's controls, in the order it draws them. */
	const stops = (): HTMLElement[] => [
		...(contentEl?.querySelectorAll<HTMLElement>('button, select, input') ?? [])
	];
	/** The view an action from the surface lands on: the one it rose over, a cell view
	 *  without the focus being no longer the leaf's `focusedView`. */
	const actedOn = (): EditorView | undefined =>
		surfaceView && !surfaceView.isDestroyed ? surfaceView : activeLeafView();
	/** After an action: back to the text, unless the surface is being worked from the
	 *  keyboard, where the next action is one more key away. */
	function settle(view: EditorView): void {
		readState(view);
		if (!keyed) view.focus();
		sync();
	}

	/** The format bar's key: raise the surface over the selection without the wait a
	 *  keyboard selection otherwise gets, and enter it. */
	function enterBar(view: EditorView): boolean {
		if (!view.hasFocus()) return false;
		taken = view.state.selection;
		sync();
		if (!open) return false;
		keyed = true;
		entering = true;
		return true;
	}
	/** The key was pressed and the focus is owed to the surface's first control, which
	 *  a surface raised by that same press has yet to mount. */
	let entering = $state(false);
	$effect(() => {
		if (!entering || !contentEl) return;
		entering = false;
		stops()[0]?.focus();
	});
	/** Out of the surface by its own key: the focus to the selection, the surface up. */
	function leaveBar(): void {
		keyed = false;
		const view = actedOn();
		if (!view) return;
		view.focus();
		sync();
	}
	function onBarKeyDown(e: KeyboardEvent): void {
		if (!keyed) return;
		const all = stops();
		const at = all.indexOf(e.target as HTMLElement);
		if (at < 0) return;
		const onButton = e.target instanceof HTMLButtonElement;
		const step =
			e.key === 'Tab'
				? e.shiftKey
					? -1
					: 1
				: onButton && e.key === 'ArrowRight'
					? 1
					: onButton && e.key === 'ArrowLeft'
						? -1
						: 0;
		if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
		e.preventDefault();
		all[(at + step + all.length) % all.length].focus();
	}
	/** The focus going anywhere but another of the surface's controls ends the keyboard's
	 *  hold on it. */
	function onBarFocusOut(e: FocusEvent): void {
		if (!contentEl?.contains(e.relatedTarget as Node | null)) keyed = false;
	}

	// The prompt takes its own focus. Nothing else moves it: open-auto-focus is
	// prevented (focus discipline above), and the prompt replaces the buttons on a
	// surface already open, so without this the URL is typed into the document.
	// Selected rather than merely focused, the input arriving seeded and replacing
	// that value being what the prompt is usually raised for.
	function focusPrompt(input: HTMLInputElement): void {
		input.focus();
		input.select();
	}

	/** Swallow the button's mousedown so focus/selection never leave the leaf. */
	function keepFocus(e: MouseEvent): void {
		e.preventDefault();
	}

	// A link is a value, so its button raises the prompt rather than toggling — one
	// meaning whether or not the selection carries one, and the seeded prompt is the
	// only place the document's href is legible. Removal is an arm inside the
	// prompt, not a second meaning for the button. The five value-less marks keep
	// the toggle.
	function toggle(name: string): void {
		const view = actedOn();
		if (!view) return;
		const type: MarkType | undefined = view.state.schema.marks[name];
		if (!type) return;
		if (name === 'link') {
			linkValue = hrefInSelection(view.state);
			linkPresent = linkValue.length > 0;
			promptView = view;
			linkPromptOpen = true;
			return;
		}
		markToggle(type)(view.state, view.dispatch);
		settle(view);
	}

	function pickFamily(name: string): void {
		const view = actedOn();
		if (!view) return;
		setFamily(name)(view.state, view.dispatch);
		settle(view);
	}

	function toggleLines(ordered: boolean): void {
		const view = actedOn();
		if (!view) return;
		toggleList(ordered)(view.state, view.dispatch);
		settle(view);
	}

	/** Every exit from the prompt: lower it, run `cmd` if there is one, and hand the
	 *  leaf back its focus and the surface its buttons. */
	function closePrompt(cmd?: Command): void {
		linkPromptOpen = false;
		keyed = false;
		const view = promptView && !promptView.isDestroyed ? promptView : activeLeafView();
		promptView = undefined;
		if (view) {
			cmd?.(view.state, view.dispatch);
			view.focus();
		}
		sync();
	}

	/** Apply the typed value, normalized (`links.ts`). A blank value is nothing to
	 *  apply and only closes the prompt: removal has its own arm, and a second door
	 *  onto it would be a second thing to keep true. */
	function submitLink(): void {
		closePrompt(setLink(normalizeHref(linkValue)));
	}

	/** Mod-K is a press of the Link button: claimed only where the surface would stand
	 *  over the selection, and a second press while the prompt is up hands it the focus. */
	function raiseLink(view: EditorView): boolean {
		const inside = !!contentEl?.contains(document.activeElement);
		if (inside && linkPromptOpen) return true;
		if (!inside && !view.hasFocus()) return false;
		taken = view.state.selection;
		sync();
		if (!open) return false;
		const reraised = linkPromptOpen;
		toggle('link');
		if (reraised && promptInput) focusPrompt(promptInput);
		return true;
	}

	const surfaceKeys = keydownHandler({
		[FIELD_KEYS.link]: (_state, _dispatch, view) => !!view && raiseLink(view),
		[FIELD_KEYS.formatBar]: (_state, _dispatch, view) => !!view && enterBar(view)
	});

	function onKeyDown(e: KeyboardEvent): void {
		if (e.defaultPrevented) return;
		const view = activeLeafView();
		if (view && surfaceKeys(view, e)) e.preventDefault();
	}

	function removeLink(): void {
		closePrompt(clearLink);
	}

	function cancelLink(): void {
		closePrompt();
	}
</script>

<!-- The pointer handlers capture, so the gesture is seen whatever a view in the middle of
     it does with the event. `pointercancel` is the release a gesture the browser takes
     over gets. -->
<svelte:document
	onkeydown={onKeyDown}
	onselectionchange={deferredSync}
	onfocusout={deferredSync}
	onpointerdowncapture={onPointerDown}
	onpointerupcapture={onPointerUp}
	onpointercancelcapture={onPointerUp}
/>

{#snippet surface()}
	{#if linkPromptOpen}
		<form
			class="qm-link-prompt"
			onsubmit={(e) => {
				e.preventDefault();
				submitLink();
			}}
		>
			<input
				{@attach focusPrompt}
				bind:this={promptInput}
				class="qm-link-input qm-focus-ring"
				type="text"
				placeholder={t.strings.linkPlaceholder}
				aria-label={t.strings.linkAddress}
				bind:value={linkValue}
			/>
			<button type="submit" class="qm-icon-btn qm-mark-btn qm-focus-ring"
				>{t.strings.linkApply}</button
			>
			<!-- Only where there is a link to remove: an arm that does nothing is
			     an arm to read past on every other visit to the prompt. -->
			{#if linkPresent}
				<button
					type="button"
					class="qm-icon-btn qm-mark-btn qm-focus-ring"
					onmousedown={keepFocus}
					onclick={removeLink}>{t.strings.linkRemove}</button
				>
			{/if}
			<button
				type="button"
				class="qm-icon-btn qm-mark-btn qm-focus-ring"
				onmousedown={keepFocus}
				onclick={cancelLink}>{t.strings.linkCancel}</button
			>
		</form>
	{:else}
		<!-- `role="group"`, not `toolbar`: every control here is a tab stop of its
		     own and the picker keeps its arrows, so the ARIA toolbar contract of one
		     stop and roving arrows would be a lie; a labelled group is the honest
		     description. -->
		<div
			class="qm-format-buttons"
			role="group"
			aria-label={t.strings.formatGroup}
			aria-keyshortcuts={keyshortcut(FIELD_KEYS.formatBar)}
		>
			{#if docked && !selecting}
				{@render caretControls()}
			{:else}
				{#each MARKS as m (m.name)}
					<button
						type="button"
						class="qm-icon-btn qm-mark-btn qm-focus-ring"
						data-qm-tip={m.label}
						data-qm-tip-keys={keycap(m.keys)}
						aria-label={m.label}
						aria-keyshortcuts={keyshortcut(m.keys)}
						aria-pressed={pressed.includes(m.icon)}
						onmousedown={keepFocus}
						onclick={() => toggle(m.name)}><Icon name={m.icon} /></button
					>
				{/each}
				{#if listable}
					<span class="qm-format-divider" aria-hidden="true"></span>
					{#each LISTS as l (l.icon)}
						<button
							type="button"
							class="qm-icon-btn qm-mark-btn qm-focus-ring"
							data-qm-tip={l.label}
							data-qm-tip-keys={keycap(l.keys)}
							aria-label={l.label}
							aria-keyshortcuts={keyshortcut(l.keys)}
							aria-pressed={pressed.includes(l.icon)}
							onmousedown={keepFocus}
							onclick={() => toggleLines(l.ordered)}><Icon name={l.icon} /></button
						>
					{/each}
				{/if}
				{#if fontable}
					<span class="qm-format-divider" aria-hidden="true"></span>
					<select
						class="qm-font-select qm-focus-ring"
						aria-label={t.strings.formatFont}
						value={family ?? MIXED}
						onchange={(e) => pickFamily(e.currentTarget.value)}
					>
						{#if family === null}
							<option value={MIXED} disabled hidden>{t.strings.fontMixed}</option>
						{/if}
						<option value="">{t.strings.fontDefault}</option>
						{#each familyOptions as name (name)}
							<option value={name}>{fontLabels[name] ?? name}</option>
						{/each}
					</select>
				{/if}
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet caretControls()}
	{#if stylesOpen}
		{#each STYLES as s (s.level)}
			<button
				type="button"
				class="qm-icon-btn qm-mark-btn qm-focus-ring qm-style-{s.level}"
				aria-pressed={style === s.level}
				onmousedown={keepFocus}
				onclick={() => pickStyle(s.level)}>{s.label}</button
			>
		{/each}
		<button
			type="button"
			class="qm-icon-btn qm-mark-btn qm-focus-ring"
			aria-label={t.strings.linkCancel}
			onmousedown={keepFocus}
			onclick={() => (stylesOpen = false)}><Icon name="x" /></button
		>
	{:else}
		{#if style !== null}
			<button
				type="button"
				class="qm-icon-btn qm-mark-btn qm-focus-ring qm-style-btn"
				aria-label={t.strings.formatStyle}
				aria-expanded="false"
				onmousedown={keepFocus}
				onclick={() => (stylesOpen = true)}>Aa</button
			>
		{/if}
		{#each LISTS as l (l.icon)}
			<button
				type="button"
				class="qm-icon-btn qm-mark-btn qm-focus-ring"
				aria-label={l.label}
				aria-pressed={pressed.includes(l.icon)}
				onmousedown={keepFocus}
				onclick={() => toggleLines(l.ordered)}><Icon name={l.icon} /></button
			>
		{/each}
		{#if canTable}
			<button
				type="button"
				class="qm-icon-btn qm-mark-btn qm-focus-ring"
				aria-label={t.strings.slashName('table')}
				onmousedown={keepFocus}
				onclick={() => press(pressTable)}><Icon name="table" /></button
			>
		{/if}
		{#if canInsert}
			<button
				type="button"
				class="qm-icon-btn qm-mark-btn qm-focus-ring"
				aria-label={t.strings.slashLabel}
				onmousedown={keepFocus}
				onclick={() => press(pressSlash)}><Icon name="plus" /></button
			>
		{/if}
	{/if}
{/snippet}

{#if docked}
	{#if open}
		<div
			bind:this={contentEl}
			{@attach follow}
			popover="manual"
			class="qm-format-popover qm-format-dock qm-popover-surface"
			data-qm-root
			role="presentation"
			onfocusout={onBarFocusOut}
		>
			{@render surface()}
		</div>
	{/if}
{:else}
	<Popover.Root bind:open>
		<Popover.Portal to={portalTarget}>
			<!-- A flip is measured against the root the surface portals into, which is the box
		 that clips it where the consumer scrolls one (`.qm-pane`). The default boundary is
		 the viewport, which knows nothing of that: a selection on the pane's first visible
		 line raises the surface into the room above, where the pane's `overflow` cuts
		 it. -->
			<Popover.Content
				customAnchor={anchor ?? null}
				collisionBoundary={portalTarget ?? []}
				strategy="absolute"
				{side}
				align="center"
				trapFocus={false}
				sideOffset={spacePx(portalTarget, 2)}
				onOpenAutoFocus={(e: Event) => e.preventDefault()}
				onCloseAutoFocus={(e: Event) => e.preventDefault()}
				onEscapeKeydown={(e: KeyboardEvent) => {
					// Escape in the prompt or in a bar worked from the keyboard is the way back
					// to the text, not a dismissal that would leave the focus on a control
					// going away.
					if (linkPromptOpen) {
						e.preventDefault();
						cancelLink();
					} else if (keyed) {
						e.preventDefault();
						leaveBar();
					}
				}}
			>
				<!-- The `child` snippet, so the surface is the primitive's content node
			 rather than a pill inside it: the dismissal is a CSS animation and the
			 primitive unmounts on the content node's own animations finishing. It
			 also keeps the recipe reachable from this
			 component's scoped styles, which a class handed to a primitive as a
			 string never picks up the scoping hash for. `wrapperProps` is
			 floating-ui's positioning box: spread, never styled. `inert` is the half
			 of the dismissal the recipe cannot carry: the surface is still on screen
			 for the length of the fade, and a surface on its way out is not a thing
			 to click, tab into, or read. `data-qm-tip-side` is the side the surface
			 landed on, so a button's tip (`core/tooltip.ts`) clears the whole surface
			 on the side away from the selection. -->
				{#snippet child({ props, wrapperProps, open: raised })}
					<div {...wrapperProps}>
						<div
							bind:this={contentEl}
							{...props}
							class="qm-format-popover qm-popover-surface"
							data-qm-root
							data-qm-tip-side={props['data-side']}
							inert={!raised}
							onkeydown={onBarKeyDown}
							onfocusout={onBarFocusOut}
						>
							{@render surface()}
						</div>
					</div>
				{/snippet}
			</Popover.Content>
		</Popover.Portal>
	</Popover.Root>
{/if}

<style>
	/* This surface portals out of the leaf's DOM but into the nearest `[data-qm-root]`
	   (the target is resolved in `sync`), so it inherits the consumer's dials like
	   every other surface. It carries the marker itself too: floating over content is
	   still a detached subtree for the derivation's purposes, and the marker is what
	   applies it (core/theme.css). */
	/* The lift, the translucency, the blur and the scale-in come from
	   `.qm-popover-surface` (controls.css); this surface's own is a row and an inset. */
	.qm-format-popover {
		display: flex;
		box-sizing: border-box;
		max-width: var(--bits-popover-content-available-width);
		padding: var(--_qm-space);
	}
	/* Wider than the pane, the row scrolls under the finger, the font picker its last. */
	.qm-format-buttons {
		display: flex;
		gap: var(--_qm-space-half);
		min-width: 0;
		margin: calc(-1 * var(--_qm-ring-reach));
		padding: var(--_qm-ring-reach);
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
	}
	.qm-format-dock {
		position: fixed;
		inset: auto;
		margin: 0;
		max-width: none;
		border-radius: 999px;
		padding: var(--_qm-space-half) var(--_qm-space-2);
		animation: none;
		background: var(--_qm-surface-raised, Canvas);
	}
	.qm-format-dock .qm-format-buttons {
		flex: 1;
		justify-content: space-between;
	}
	.qm-format-dock .qm-link-prompt {
		flex: 1;
	}
	/* Under 16px iOS zooms the page to the input. */
	.qm-format-dock .qm-link-input,
	.qm-format-dock .qm-font-select {
		font-size: 16px;
	}
	.qm-style-btn {
		font-size: 1.25em;
		font-weight: 500;
	}
	.qm-style-1 {
		font-size: 1.2em;
		font-weight: 700;
	}
	.qm-style-2 {
		font-weight: 600;
	}
	.qm-format-buttons > :global(*) {
		flex-shrink: 0;
	}
	/* Chrome, type, target floor, hover fill and disabled recede come from
	 `.qm-icon-btn` (controls.css). The ink is stated because the family deliberately
	 declares none: its callers disagree, and a popover over content reads at the card's. */
	.qm-format-divider {
		align-self: stretch;
		width: var(--_qm-border-width);
		margin: var(--_qm-space-half) 0;
		background: var(--_qm-border);
	}
	.qm-mark-btn {
		padding: var(--_qm-space) var(--_qm-space-2);
		color: var(--_qm-ink);
	}
	.qm-mark-btn[aria-pressed='true'] {
		background: var(--_qm-accent-tint);
		color: var(--_qm-accent);
	}
	/* The link input's box, a pick rather than a typed value. */
	.qm-font-select {
		font: inherit;
		font-size: var(--_qm-text-body);
		padding: var(--_qm-inset-control);
		border: none;
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-surface-well);
		color: var(--_qm-ink);
		max-width: 12rem;
	}
	/* Stretched, so the prompt's buttons stand the input's box line and the face is one
	   row height rather than a box between two shorter buttons. */
	.qm-link-prompt {
		display: flex;
		gap: var(--_qm-space);
		align-items: stretch;
		min-width: 0;
	}
	/* The box's recipe without `.qm-input`, which adds the `width: 100%` that would
	   stretch this to the popover. The fill is the box's own rung and there is no
	   edge, as everywhere else a value is typed (controls.css). */
	.qm-link-input {
		font: inherit;
		font-size: var(--_qm-text-body);
		padding: var(--_qm-inset-control);
		border: none;
		border-radius: var(--_qm-radius-inner);
		background: var(--_qm-surface-well);
		color: var(--_qm-ink);
		flex: 1 1 12rem;
		min-width: 0;
	}
	.qm-link-input:focus {
		box-shadow: inset 0 0 0 var(--_qm-vertical-width) var(--_qm-well-edge-active);
	}
	.qm-link-input::placeholder {
		color: var(--_qm-ink-label);
	}
</style>
