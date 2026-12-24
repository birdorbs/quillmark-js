// A figure's controls, drawn while the selection is in it: a bar over its top edge with the figure's
// place on the page; and under a table, a code block or a picture that has no caption, the line that
// gives it one, which is what makes a figure of it. Both are widgets out of the flow, so nothing
// under them moves as they come and go.
//
// The controls are buttons and native selects in the leaf's own DOM. A pointer presses them where
// they stand; the keyboard reaches them by the leaf's way out, Escape then Tab (`leave.ts`), and
// Escape on one goes back to the text.
import type { Node as PMNode, ResolvedPos } from 'prosemirror-model';
import { NodeRange } from 'prosemirror-model';
import {
	NodeSelection,
	Plugin,
	PluginKey,
	TextSelection,
	type Command,
	type EditorState,
	type Transaction
} from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView, type NodeView } from 'prosemirror-view';
import { blockOf, captionable, captionOf, isImage } from './figure-shape.js';
import { pickerOf, syncPicker } from './images.js';
import { leaving } from './leave.js';

/** A figure's place on the page, `undefined` in place. */
export type FigurePlacement = 'top' | 'bottom' | 'auto';

/** What a figure's controls say. */
export interface FigureStrings {
	/** The bar's accessible name. */
	figureLabel: string;
	/** The place control's name, and each place it offers, `wide` for one across the page's columns. */
	figurePlacement: string;
	figurePlacementOption: (placement: FigurePlacement | undefined, wide: boolean) => string;
	/** The line under a table, a code block or a picture with no caption. */
	captionAdd: string;
	/** The ghost of an empty caption. */
	captionGhost: string;
}

const PLACEMENTS: Record<string, string> = {
	top: 'Top of page',
	bottom: 'Bottom of page',
	auto: 'Top or bottom'
};

export const DEFAULT_FIGURE_STRINGS: FigureStrings = {
	figureLabel: 'Figure',
	figurePlacement: 'Position',
	figurePlacementOption: (placement, wide) => {
		const place = placement && PLACEMENTS[placement]!;
		if (!wide) return place ?? 'In place';
		return place ? `Across columns, ${place.toLowerCase()}` : 'Across columns';
	},
	captionAdd: 'Add a caption',
	captionGhost: 'Caption'
};

// ── What the selection stands in ────────────────────────────────────────────

interface Held {
	node: PMNode;
	pos: number;
}

/** The figure around `$pos`. */
function figureAt($pos: ResolvedPos): Held | undefined {
	for (let depth = 1; depth <= $pos.depth; depth++)
		if ($pos.node(depth).type.name === 'figure')
			return { node: $pos.node(depth), pos: $pos.before(depth) };
	return undefined;
}

/** The table cell the caret is in: the position of its island in the leaf. */
const cellKey = new PluginKey<number | null>('qm-figure-chrome');

/** The block the selection stands in or on, and the figure around it. */
function standing(state: EditorState): { block?: Held; figure?: Held } {
	const cell = cellKey.getState(state);
	const { selection } = state;
	const on = (pos: number): { block?: Held; figure?: Held } => {
		const node = state.doc.nodeAt(pos);
		if (!node) return {};
		if (node.type.name === 'figure') return { figure: figureAt(state.doc.resolve(pos + 1)) };
		return { block: { node, pos }, figure: figureAt(state.doc.resolve(pos)) };
	};
	if (cell != null) return on(cell);
	const { $from, $to } = selection;
	if (selection instanceof NodeSelection && selection.node.isBlock) return on(selection.from);
	if (!$from.parent.isTextblock) return {};
	const figure = figureAt($from);
	if (!$from.sameParent($to))
		return figure && $to.pos <= figure.pos + figure.node.nodeSize ? { figure } : {};
	return { block: { node: $from.parent, pos: $from.before() }, figure };
}

/**
 * Where the block at `pos` would take a caption: `figure`, the uncaptioned figure it stands in, or
 * the block itself, wrapped in a figure of its own. `undefined` where it has one, or is nothing that
 * takes one.
 */
function captionFor(doc: PMNode, { node, pos }: Held): { figure: Held } | 'wrap' | undefined {
	if (!captionable(node)) return undefined;
	const $pos = doc.resolve(pos);
	const { parent } = $pos;
	const index = $pos.index();
	const figure = figureAt($pos);
	if (figure) return captionOf(figure.node) ? undefined : { figure };
	const wraps = parent.canReplaceWith(index, index + 1, doc.type.schema.nodes.figure!);
	return wraps ? 'wrap' : undefined;
}

/** `tr` giving the block at `pos` its caption, the caret in it; false where it takes none. */
function caption(tr: Transaction, pos: number): boolean {
	const node = tr.doc.nodeAt(pos);
	const at = node && captionFor(tr.doc, { node, pos });
	if (!at) return false;
	const { figure, caption: line } = tr.doc.type.schema.nodes;
	let end: number;
	if (at === 'wrap') {
		const [$from, $to] = [tr.doc.resolve(pos), tr.doc.resolve(pos + node.nodeSize)];
		tr.wrap(new NodeRange($from, $to, $from.depth), [{ type: figure! }]);
		end = pos + 1 + node.nodeSize;
	} else end = at.figure.pos + at.figure.node.nodeSize - 1;
	tr.insert(end, line!.create());
	tr.setSelection(TextSelection.create(tr.doc, end + 1));
	return true;
}

/** Give the block the selection is in its caption. */
export const captionHere: Command = (state, dispatch) => {
	const held = standing(state).block;
	const tr = state.tr.setMeta(cellKey, { cell: null });
	if (!held || !caption(tr, held.pos)) return false;
	dispatch?.(tr.scrollIntoView());
	return true;
};

/** `: ` at the head of a line right under what takes a caption: the line goes, and its caption
 *  takes the caret. */
export const captionAbove: Command = (state, dispatch) => {
	const { $from } = state.selection;
	const { figure, paragraph } = state.schema.nodes;
	if (!figure || $from.parent.type !== paragraph || $from.parent.content.size) return false;
	const above = state.doc.resolve($from.before()).nodeBefore;
	if (!above) return false;
	const tr = state.tr.delete($from.before(), $from.after());
	let pos = $from.before() - above.nodeSize;
	if (above.type === figure) {
		if (captionOf(above)) return false;
		pos += 1;
	}
	if (!caption(tr, pos)) return false;
	dispatch?.(tr);
	return true;
};

/** Backspace in an empty caption: the caption goes and the block it captioned is selected, standing
 *  alone where the caption was all its figure held. */
export const dropCaption: Command = (state, dispatch) => {
	const { $from } = state.selection;
	if (!inEmptyCaption(state)) return false;
	const figure = $from.node(-1);
	if (figure.childCount !== 2) return false;
	if (!dispatch) return true;
	const block = blockOf(figure);
	const pos = $from.before(-1);
	const tr = state.tr.delete($from.before(), $from.after());
	let at = pos + 1;
	if (!Object.keys(figure.attrs.props as object).length) {
		const [$a, $b] = [tr.doc.resolve(at), tr.doc.resolve(at + block.nodeSize)];
		tr.lift(new NodeRange($a, $b, $a.depth), $a.depth - 1);
		at = pos;
	}
	tr.setSelection(NodeSelection.create(tr.doc, isImage(block.firstChild) ? at + 1 : at));
	dispatch(tr.scrollIntoView());
	return true;
};

/** Whether the caret stands in a caption with nothing in it. */
export function inEmptyCaption({ selection }: EditorState): boolean {
	const { parent } = selection.$from;
	return selection.empty && parent.type.name === 'caption' && !parent.content.size;
}

// ── The chrome ──────────────────────────────────────────────────────────────

/** A figure's own DOM, kept through a change of its attributes: redrawn, the focus of a control in
 *  it and of a cell would go. */
export function figureView(node: PMNode): NodeView {
	const dom = document.createElement('figure');
	const draw = (figure: PMNode) =>
		dom.setAttribute('data-qm-figure', JSON.stringify(figure.attrs.props));
	draw(node);
	return {
		dom,
		contentDOM: dom,
		update(next) {
			if (next.type !== node.type) return false;
			draw(next);
			return true;
		}
	};
}

/** A button that runs where the caret stands: its press leaves the focus where it is. */
function button(className: string, run: () => void): HTMLButtonElement {
	const btn = document.createElement('button');
	btn.type = 'button';
	btn.className = className;
	btn.addEventListener('mousedown', (e) => e.preventDefault());
	btn.addEventListener('click', (e) => {
		e.preventDefault();
		run();
	});
	return btn;
}

/** A figure's place as its control's value: its placement, `wide` before one across the columns. A
 *  figure across them floats, so `auto` says nothing there that `wide` alone does not. */
function placeOf({ placement, span }: Record<string, unknown>): string {
	if (span !== 'page') return String(placement ?? '');
	return placement && placement !== 'auto' ? `wide ${String(placement)}` : 'wide';
}

/** Write `change` over the attributes of the figure at `pos`; `undefined` drops one. */
function setProps(tr: Transaction, pos: number, change: Record<string, unknown>): Transaction {
	const props = { ...(tr.doc.nodeAt(pos)!.attrs.props as object), ...change };
	return tr.setNodeAttribute(pos, 'props', JSON.parse(JSON.stringify(props)));
}

/** The bar over the figure the selection is in. */
class Bar {
	readonly dom = document.createElement('div');
	#placement: HTMLSelectElement;

	constructor(
		readonly view: EditorView,
		readonly strings: () => FigureStrings
	) {
		this.dom.className = 'qm-figure-chrome qm-figure-bar';
		this.dom.setAttribute('role', 'group');
		this.#placement = pickerOf(['', 'top', 'bottom', 'wide'], (value) =>
			this.#set(
				value === 'wide'
					? { placement: undefined, span: 'page' }
					: { placement: value || undefined, span: undefined }
			)
		);
		this.dom.append(this.#placement);
		this.sync();
	}

	#set(change: Record<string, unknown>): void {
		const { figure } = standing(this.view.state);
		if (figure) this.view.dispatch(setProps(this.view.state.tr, figure.pos, change));
	}

	/** Bring the controls to what the figure holds. */
	sync(): void {
		const { figure } = standing(this.view.state);
		if (!figure) return;
		const s = this.strings();
		this.dom.setAttribute('aria-label', s.figureLabel);
		const place = placeOf(figure.node.attrs.props as Record<string, unknown>);
		syncPicker(this.#placement, s.figurePlacement, place, (value) => {
			const wide = value.startsWith('wide');
			const placement = (wide ? value.slice(5) : value) || undefined;
			return s.figurePlacementOption(placement as FigurePlacement | undefined, wide);
		});
	}
}

/** What a widget's own controls answer for, kept from the leaf's handlers, and Escape's way back
 *  to the text. */
function widget(view: EditorView, dom: HTMLElement): HTMLElement {
	dom.addEventListener('keydown', (e) => {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		view.focus();
	});
	return dom;
}

/** The chrome of the figure, and of what could be one, that the selection is in. */
export function figureChromePlugin(strings: () => FigureStrings): Plugin<number | null> {
	let bar: Bar | undefined;
	const spec = { ignoreSelection: true, stopEvent: () => true };
	return new Plugin<number | null>({
		key: cellKey,
		state: {
			init: () => null,
			apply(tr, cell) {
				const meta = tr.getMeta(cellKey) as { cell: number | null } | undefined;
				if (meta) return meta.cell;
				return cell === null ? null : tr.mapping.map(cell, -1);
			}
		},
		props: {
			decorations(state) {
				const found: Decoration[] = [];
				state.doc.descendants((node, pos) => {
					if (node.type.name === 'caption' && !node.content.size)
						found.push(
							Decoration.node(pos, pos + node.nodeSize, {
								class: 'qm-caption-empty',
								'data-caption': strings().captionGhost
							})
						);
					return !node.isTextblock;
				});
				const { block, figure } = standing(state);
				if (figure) {
					const toDOM = (view: EditorView) => {
						bar = new Bar(view, strings);
						return widget(view, bar.dom);
					};
					found.push(
						Decoration.widget(figure.pos + figure.node.nodeSize - 1, toDOM, {
							...spec,
							side: 1,
							key: 'figure-bar'
						})
					);
				}
				const at = block && captionFor(state.doc, block);
				if (block && at) {
					const words = strings().captionAdd;
					const toDOM = (view: EditorView) => {
						const line = document.createElement('div');
						line.className = 'qm-figure-chrome qm-caption-line';
						const add = button('qm-caption-add qm-focus-ring', () => {
							captionHere(view.state, view.dispatch);
							view.focus();
						});
						add.textContent = words;
						line.append(add);
						return widget(view, line);
					};
					const end =
						at === 'wrap'
							? block.pos + block.node.nodeSize
							: at.figure.pos + at.figure.node.nodeSize - 1;
					const key = `caption-line:${words}`;
					found.push(Decoration.widget(end, toDOM, { ...spec, side: -1, key }));
				}
				return DecorationSet.create(state.doc, found);
			},
			handleDOMEvents: {
				// The leaf's way out goes by the controls it is showing.
				keydown(view, event) {
					if (event.key !== 'Tab' || event.shiftKey || !leaving(view.state)) return false;
					const next = [
						...view.dom.querySelectorAll<HTMLElement>('.qm-figure-chrome :is(button, select)')
					].find((control) => !control.hidden);
					if (!next) return false;
					event.preventDefault();
					next.focus();
					return true;
				}
			}
		},
		view(view) {
			const cellOf = (target: EventTarget | null): number | null => {
				const table = (target as HTMLElement | null)?.closest?.('.qm-table-island');
				const inner = (target as HTMLElement | null)?.closest?.('.ProseMirror');
				if (!table || inner === view.dom || !view.dom.contains(table)) return null;
				return view.posAtDOM(table, 0, -1);
			};
			const say = (cell: number | null) => {
				if (cell !== cellKey.getState(view.state))
					view.dispatch(view.state.tr.setMeta(cellKey, { cell }));
			};
			const doc = view.dom.ownerDocument;
			let settled: ReturnType<typeof setTimeout> | undefined;
			const holdsCaret = () => {
				const at = doc.getSelection()?.anchorNode;
				const el = at instanceof Element ? at : at?.parentElement;
				return el?.closest('.ProseMirror') === view.dom;
			};
			// PM reads the caret in this same event, so what follows it dispatches over the new one.
			const moved = () => {
				if (!holdsCaret()) return;
				stop();
				settled = setTimeout(() => say(null));
			};
			const stop = () => {
				clearTimeout(settled);
				doc.removeEventListener('selectionchange', moved);
			};
			const focused = (e: FocusEvent) => {
				if ((e.target as HTMLElement).closest('.qm-figure-chrome')) return;
				stop();
				const cell = cellOf(e.target);
				// Firefox moves the caret before the focus and the state hears of it after both, so a
				// dispatch here would draw the state's old caret over the one just pressed.
				if (cell === null && holdsCaret()) doc.addEventListener('selectionchange', moved);
				else say(cell);
			};
			view.dom.addEventListener('focusin', focused);
			return {
				update: () => bar?.sync(),
				destroy: () => {
					stop();
					view.dom.removeEventListener('focusin', focused);
				}
			};
		}
	});
}
