// An equation, a footnote and a reference in a prose leaf or a table cell: inline atoms, each with a
// panel hung under its line while it is selected. An equation is drawn typeset (`math.ts`) and
// its panel edits its TeX; a footnote as its mark, its panel showing its note, and editing it where
// the note is one line of unformatted text. A reference is drawn by what it names (`refs.ts`), and
// its panel edits a citation of one work by its controls (`ref-controls.ts`) and any other as the
// markdown that spells it, either read back by the engine's own import. One to something in the
// document has no panel where it is its key alone. A commit is one `setNodeMarkup` on the node, so
// the field lowers it through the island channel as one undo step.
//
// The panel is the selection's: it closes when the caret goes anywhere else, a cell of a table in
// the same leaf included, and an equation or a footnote with nothing in it stands only while it is
// selected (`atomPlugin`).
import type { Node as PMNode, ResolvedPos } from 'prosemirror-model';
import { NodeSelection, Plugin, Selection, TextSelection } from 'prosemirror-state';
import { isHistoryTransaction } from 'prosemirror-history';
import { Decoration, DecorationSet, type EditorView, type NodeView } from 'prosemirror-view';
import type { Content } from '@quillmark/wasm';
import { oneLine } from './storable.js';
import {
	HARD_BREAK,
	ISLAND_SLOT,
	islandText,
	refFromSource,
	sourceText,
	storableTex,
	type IslandNodeAttrs,
	type RefProps
} from './islands.js';
import { inlineMath, MathMark } from './math.js';
import { RefControls } from './ref-controls.js';
import type { RefDrawing } from './refs.js';
import { isRemote } from './remote.js';
import { joinStep } from './undo.js';

/** What the equation, footnote and reference chrome says. */
export interface AtomStrings {
	/** The TeX input's accessible name and placeholder. */
	equationTex: string;
	/** What an equation with no TeX yet reads as in the text. */
	equationBlank: string;
	/** The footnote note input's accessible name and placeholder. */
	footnoteNote: string;
	/** A footnote mark's accessible name, over its note's text. */
	footnoteLabel: (note: string) => string;
	/** The reference input's accessible name and placeholder. */
	referenceText: string;
	/** The input a reference to one work has, a page or the like, by its accessible name and
	 *  placeholder; and its checkbox, its authors named in the sentence. */
	referenceDetail: string;
	referenceInSentence: string;
	/** The button under them, which opens the work cited. */
	referenceEdit: string;
	/** Shown under a reference input whose text is no one reference. */
	referenceRefused: string;
	/** Shown under a footnote note or an equation the panel cannot edit. */
	atomHeld: string;
}

export const DEFAULT_ATOM_STRINGS: AtomStrings = {
	equationTex: 'TeX',
	equationBlank: 'Equation',
	footnoteNote: 'Footnote text',
	footnoteLabel: (note) => `Footnote: ${note}`,
	referenceText: 'Reference',
	referenceDetail: 'Page, such as p. 7',
	referenceInSentence: 'Authors in the sentence',
	referenceEdit: 'Edit source',
	referenceRefused: 'Not a reference. Example: [@smith, p. 7]',
	atomHeld: "This formatting can't be edited here."
};

/** The island types this file draws. */
export type AtomType = 'math' | 'footnote' | 'ref';

/** Whether `node` is an inline island of a type this file draws. */
export function isAtom(node: PMNode | null | undefined): boolean {
	if (node?.type.name !== 'island_inline') return false;
	const type = (node.attrs as IslandNodeAttrs).islandType;
	return type === 'math' || type === 'footnote' || type === 'ref';
}

/**
 * Whether a footnote's note is one the panel's input edits losing nothing: one paragraph in no
 * container, with no mark, anchor, island or hard break.
 */
export function plainNote(note: Content | undefined): note is Content {
	if (!note || note.blocks.length !== 1) return false;
	const [block] = note.blocks;
	if (block.kind !== 'para' || block.path?.length) return false;
	if (note.marks?.length || note.anchors?.length || note.islands?.length) return false;
	return !note.text.includes('\n') && !note.text.includes(HARD_BREAK);
}

/** A note's text as one line, its equations and references as written, for a label or a read-only panel. */
export function noteLine(note: Content | undefined): string {
	if (!note) return '';
	return sourceText(note)
		.replace(/[\n\u2028]+/g, ' ')
		.trim();
}

/** An equation with no TeX or a footnote with no note: one a pick has just made. */
function isEmptyAtom(node: PMNode | null | undefined): boolean {
	if (!node || !isAtom(node)) return false;
	const { islandType, props, slots } = node.attrs as IslandNodeAttrs;
	if (islandType === 'math') return !(props as { tex?: unknown } | null)?.tex;
	if (islandType !== 'footnote') return false;
	const note = slots?.note;
	return plainNote(note) && !note.text;
}

/** The node view for an equation, a footnote or a reference. */
export function atomView(
	node: PMNode,
	view: EditorView,
	getPos: () => number | undefined,
	decorations: readonly Decoration[],
	strings: () => AtomStrings
): NodeView {
	return new AtomView(node, view, getPos, decorations, strings);
}

/** What a tap gives the focus to on every phone. Safari moves none to a button, a checkbox or a
 *  blank part of the page. */
const TYPED_IN = 'textarea, input:not([type="checkbox"], [type="radio"]), [contenteditable="true"]';

/**
 * A finger's taps against the `panel` of `atom`, where the focus does not follow them as it follows
 * a mouse. One on an input in the panel goes to that input, which the first may leave on the leaf.
 * One outside the atom, on nothing that is typed in, takes the focus off the panel as the finger
 * lifts, so what was typed is written before the press reaches what it landed on. A finger that
 * scrolls ends in no `pointerup`.
 */
export function followTaps(atom: HTMLElement, panel: HTMLElement): void {
	const { ownerDocument: doc } = panel;
	panel.addEventListener('click', ({ target }) => {
		const input = (target as Element).closest<HTMLElement>('input, textarea');
		if (input && input !== doc.activeElement) input.focus();
	});
	const lifted = ({ pointerType, target }: PointerEvent): void => {
		const { activeElement } = doc;
		// A panel removed with the focus in it says nothing of it leaving.
		if (!panel.contains(activeElement)) return doc.removeEventListener('pointerup', lifted);
		if (pointerType === 'mouse' || !(target instanceof Element)) return;
		if (!atom.contains(target) && !target.closest(TYPED_IN)) (activeElement as HTMLElement).blur();
	};
	panel.addEventListener('focusin', () => doc.addEventListener('pointerup', lifted));
	panel.addEventListener('focusout', () => doc.removeEventListener('pointerup', lifted));
}

class AtomView implements NodeView {
	dom: HTMLElement;
	#mark: HTMLElement;
	#panel: HTMLElement;
	#input: HTMLTextAreaElement;
	#held: HTMLElement;
	#controls: RefControls | undefined;
	#math: MathMark | undefined;
	#node: PMNode;
	/** Whether the panel has nothing to edit, so it does not open. */
	#settled = false;
	#edit: RefDrawing['edit'];
	/** The press this view has answered, which the editor is not to answer too. */
	#taken: Event | undefined;
	readonly #type: AtomType;

	constructor(
		node: PMNode,
		readonly view: EditorView,
		readonly getPos: () => number | undefined,
		decorations: readonly Decoration[],
		readonly strings: () => AtomStrings
	) {
		this.#node = node;
		const type = (node.attrs as IslandNodeAttrs).islandType as AtomType;
		this.#type = type;
		this.dom = document.createElement('span');
		this.dom.className = 'qm-atom';
		this.dom.contentEditable = 'false';
		this.#mark = document.createElement(type === 'footnote' ? 'sup' : 'span');
		if (type === 'math') this.#math = new MathMark(this.#mark, () => strings().equationBlank);
		this.#panel = document.createElement('span');
		this.#panel.className = 'qm-island-panel qm-atom-panel';
		this.#panel.hidden = true;
		this.#input = document.createElement('textarea');
		this.#input.rows = 1;
		this.#input.className = 'qm-input qm-focus-ring qm-atom-input';
		this.#held = document.createElement('span');
		this.#held.className = 'qm-atom-held';
		this.#input.addEventListener('change', () => this.#commit());
		this.#input.addEventListener('blur', () => {
			if (!this.dom.classList.contains('ProseMirror-selectednode')) this.#close();
		});
		this.#input.addEventListener('input', () => {
			const { value, selectionEnd } = this.#input;
			if (/\n/.test(value)) {
				this.#input.value = value.replaceAll('\n', ' ');
				this.#input.setSelectionRange(selectionEnd, selectionEnd);
			}
			this.#grow();
			this.#draw(storableTex(this.#input.value), true);
			// What is being typed at the end of a wide equation stays in view.
			if (this.#input.selectionEnd === this.#input.value.length)
				this.#mark.scrollLeft = this.#mark.scrollWidth;
		});
		this.#input.enterKeyHint = 'done';
		if (type !== 'footnote') {
			// A phone's keyboard would capitalize and correct what is code.
			this.#input.spellcheck = false;
			this.#input.setAttribute('autocapitalize', 'off');
			this.#input.setAttribute('autocorrect', 'off');
		}
		// A phone's keyboard can enter a line with no keydown that names the key.
		this.#input.addEventListener('beforeinput', (e) => {
			if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') return;
			e.preventDefault();
			if (this.#commit()) this.#leave(1);
		});
		this.dom.addEventListener('mousedown', (e) => {
			const { activeElement } = this.#input.ownerDocument;
			if (this.#panel.contains(e.target as Node) || activeElement !== this.#input) return;
			if (e.shiftKey || e.metaKey || e.ctrlKey) return;
			// A press on what is being edited keeps the caret in its input; one beside a display
			// equation, on its line, is a press outside it.
			this.#taken = e;
			e.preventDefault();
			if (!this.#mark.contains(e.target as Node) && this.#commit()) this.#leave(1);
		});
		this.#panel.addEventListener('keydown', (e) => {
			if (e.isComposing) return;
			if ((e.key === 'Backspace' || e.key === 'Delete') && this.#clear()) return e.preventDefault();
			const side = this.#edge(e);
			if (side && this.#commit()) {
				e.preventDefault();
				return this.#leave(side);
			}
			if (e.key !== 'Enter' && e.key !== 'Escape') return;
			if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) return;
			e.preventDefault();
			if (e.key === 'Enter' && e.shiftKey && this.#breakRow()) return;
			// Nothing stands to go back to in one just made, so Escape keeps what was typed.
			if (e.key === 'Escape' && !isEmptyAtom(this.#node)) this.#restore();
			else if (!this.#commit()) return;
			this.#leave(1);
		});
		this.#panel.append(this.#input, this.#held);
		if (type === 'ref') {
			this.#controls = new RefControls(
				() => this.#commit(),
				(key) => {
					// The caret first, which is where the focus goes back to.
					if (this.#commit()) this.#leave(1);
					this.#edit?.(key);
				}
			);
			this.#panel.prepend(this.#controls.dom);
		}
		followTaps(this.dom, this.#panel);
		this.dom.append(this.#mark, this.#panel);
		this.update(node, decorations);
	}

	/** The side of the atom a key leaves the input by: Tab's, or an arrow's where it has no more of
	 *  its text that way, past either end or up or down from its only row. */
	#edge(e: KeyboardEvent): number {
		if (e.target !== this.#input || e.metaKey || e.ctrlKey || e.altKey) return 0;
		if (e.key === 'Tab') return e.shiftKey ? -1 : 1;
		if (e.shiftKey) return 0;
		const side = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
		const { selectionStart, selectionEnd, value, scrollHeight } = this.#input;
		if (!side || selectionStart !== selectionEnd) return 0;
		if (selectionEnd === (side > 0 ? value.length : 0)) return side;
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return 0;
		const { lineHeight, paddingBlockStart, paddingBlockEnd } = getComputedStyle(this.#input);
		const text = scrollHeight - parseFloat(paddingBlockStart) - parseFloat(paddingBlockEnd);
		return text < 1.5 * parseFloat(lineHeight) ? side : 0;
	}

	/** The caret back in the text, on one `side` of the atom. */
	#leave(side: number): void {
		this.view.focus();
		const pos = this.getPos();
		if (pos === undefined) return;
		const { tr } = this.view.state;
		const to = TextSelection.create(tr.doc, side > 0 ? pos + 1 : pos);
		this.view.dispatch(tr.setSelection(to).scrollIntoView());
	}

	#note(node: PMNode): Content | undefined {
		return (node.attrs as IslandNodeAttrs).slots?.note;
	}

	#tex(node: PMNode): string | undefined {
		const tex = (node.attrs.props as { tex?: unknown } | null)?.tex;
		return typeof tex === 'string' ? tex : undefined;
	}

	/** What the input holds for `node`: its TeX, its markdown, or its note's text. */
	#value(node: PMNode): string {
		if (this.#type === 'math') return this.#tex(node) ?? '';
		if (this.#type === 'ref') return islandText(node) ?? '';
		return noteLine(this.#note(node));
	}

	/** Whether the input edits `node` losing nothing: TeX on one line, a reference, or a plain note. */
	#editable(node: PMNode): boolean {
		if (this.#type === 'ref') return true;
		if (this.#type === 'footnote') return plainNote(this.#note(node));
		const tex = this.#tex(node);
		return tex !== undefined && !/[\n\u2028]/.test(tex);
	}

	/** The markdown a reference's panel holds, in its input or by its controls. */
	#source(): string {
		if (this.#input.hidden) return this.#controls!.source();
		const line = oneLine(this.#input.value);
		return this.#type === 'math' && line !== this.#tex(this.#node) ? storableTex(line) : line;
	}

	/** An equation's mark drawn from `tex`, `typed` while its input holds the caret. */
	#draw(tex: string, typed = false): void {
		const { display } = (this.#node.attrs.props ?? {}) as { display?: unknown };
		this.dom.classList.toggle('qm-atom-display', this.#type === 'math' && !!display);
		this.#math?.set(tex, !!display, typed);
	}

	/** A row begun at the caret of a display equation's input, as TeX spells one, since its source is
	 *  one line. False for any other. */
	#breakRow(): boolean {
		if (!this.dom.classList.contains('qm-atom-display') || this.#input.readOnly) return false;
		const { selectionStart, selectionEnd } = this.#input;
		this.#input.setRangeText(' \\\\ ', selectionStart, selectionEnd, 'end');
		this.#grow();
		this.#draw(storableTex(this.#input.value), true);
		return true;
	}

	/** The atom removed, where its input is already empty: the key that took its
	 *  last character takes it next. */
	#clear(): boolean {
		const pos = this.getPos();
		if (this.#input.hidden || this.#input.value || this.#input.readOnly) return false;
		if (pos === undefined || !this.view.editable) return false;
		this.view.focus();
		this.view.dispatch(this.view.state.tr.delete(pos, pos + this.#node.nodeSize).scrollIntoView());
		return true;
	}

	/** The input as tall as what it holds. */
	#grow(): void {
		const { style } = this.#input;
		style.blockSize = 'auto';
		const { scrollHeight, offsetHeight, clientHeight } = this.#input;
		if (scrollHeight) style.blockSize = `${scrollHeight + offsetHeight - clientHeight}px`;
	}

	/** The input and its message back to what the node holds. */
	#restore(): void {
		const editable = this.#editable(this.#node);
		this.#input.value = this.#value(this.#node);
		this.#controls?.restore();
		this.#draw(this.#input.value);
		this.#say(editable ? '' : this.strings().atomHeld);
		this.#grow();
	}

	#close(): void {
		this.#panel.hidden = true;
		this.#restore();
	}

	#say(message: string): void {
		this.#held.textContent = message;
		this.#held.hidden = !message;
	}

	/** What the panel holds written onto the node; an unchanged one writes nothing, and an emptied
	 *  one takes the node with it, as a blank one goes once the caret leaves it. False where a
	 *  reference's text is refused, which stays in the input under the reason. */
	#commit(): boolean {
		const node = this.#node;
		const value = this.#source();
		const pos = this.getPos();
		const emptied = !this.#input.hidden && !this.#input.readOnly && !this.#input.value.trim();
		if (emptied && pos !== undefined && this.view.editable && !isEmptyAtom(node)) {
			this.view.dispatch(this.view.state.tr.delete(pos, pos + node.nodeSize));
			return true;
		}
		if (
			!value ||
			!this.view.editable ||
			!this.#editable(node) ||
			pos === undefined ||
			value === this.#value(node)
		) {
			this.#restore();
			return true;
		}
		const ref = this.#type === 'ref' ? refFromSource(value) : undefined;
		if (this.#type === 'ref' && !ref) {
			this.#say(this.strings().referenceRefused);
			return false;
		}
		const attrs = node.attrs as IslandNodeAttrs;
		const note = this.#note(node);
		const next: IslandNodeAttrs =
			this.#type === 'footnote' && note
				? { ...attrs, slots: { ...attrs.slots, note: { ...note, text: value } } }
				: { ...attrs, props: ref ?? { ...(attrs.props as object), tex: value } };
		const tr = this.view.state.tr.setNodeMarkup(pos, undefined, next);
		tr.setSelection(NodeSelection.create(tr.doc, pos));
		const write = () => this.view.dispatch(tr);
		// The pick that made it and the text it was made for are one step.
		if (isEmptyAtom(node)) joinStep(write);
		else write();
		return true;
	}

	update(node: PMNode, decorations: readonly Decoration[]): boolean {
		if (!isAtom(node) || node.attrs.islandType !== this.#type) return false;
		this.#node = node;
		const attrs = node.attrs as IslandNodeAttrs;
		const strings = this.strings();
		const mark = this.#mark;
		mark.setAttribute('data-qm-island', attrs.islandType);
		mark.setAttribute('data-qm-island-id', attrs.id);
		mark.setAttribute('data-qm-island-props', JSON.stringify(attrs.props ?? null));
		mark.setAttribute('data-qm-island-slots', JSON.stringify(attrs.slots ?? null));
		const editable = this.#editable(node);
		const value = this.#value(node);
		if (this.#type === 'math') {
			const tex = this.#tex(node) ?? '';
			this.#draw(tex);
			mark.setAttribute('role', 'math');
			mark.setAttribute('aria-label', tex);
			this.#input.placeholder = strings.equationTex;
			this.#input.setAttribute('aria-label', strings.equationTex);
		} else if (this.#type === 'ref') {
			const { drawn, tex, names, edit } = Object.assign(
				{},
				...decorations.map((d) => d.spec)
			) as RefDrawing;
			// Each slot in the words is an equation it names, drawn as the equation is.
			const equations = [...(tex ?? [])];
			mark.replaceChildren(
				...(drawn ?? value)
					.split(/(\uFFFC)/)
					.map((part) => (part === ISLAND_SLOT ? inlineMath(equations.shift() ?? '') : part))
			);
			const props = attrs.props as RefProps;
			const cites = names === 'work';
			this.#controls!.sync(cites ? props : undefined, strings);
			this.#edit = edit;
			this.#settled = names === 'target' && !props.items[0]!.suffix && !props.form;
			this.#input.hidden = cites || this.#settled;
			this.#input.placeholder = strings.referenceText;
			this.#input.setAttribute('aria-label', strings.referenceText);
		} else {
			mark.title = value;
			mark.setAttribute('role', 'doc-noteref');
			mark.setAttribute('aria-label', strings.footnoteLabel(value));
			this.#input.placeholder = strings.footnoteNote;
			this.#input.setAttribute('aria-label', strings.footnoteNote);
		}
		this.#input.readOnly = !editable;
		if (this.#input.ownerDocument.activeElement !== this.#input) this.#input.value = value;
		if (this.#input.value === value) this.#say(editable ? '' : strings.atomHeld);
		return true;
	}

	selectNode(): void {
		this.dom.classList.add('ProseMirror-selectednode');
		this.#panel.hidden = this.#settled;
		this.#grow();
		this.#fit();
		// The panel hangs under its line, so on the last line in view it opens past the edge.
		if (!this.#panel.hidden) this.#panel.scrollIntoView?.({ block: 'nearest' });
	}

	/** Hold the panel inside what shows it: the leaf, or in a cell the table's scroller, which
	 *  clips. */
	#fit(): void {
		const { style } = this.#panel;
		style.translate = '';
		const within = (
			this.dom.closest('.qm-table-scroller') ?? this.view.dom
		).getBoundingClientRect();
		style.maxInlineSize = `${within.width}px`;
		const panel = this.#panel.getBoundingClientRect();
		const shift = Math.max(within.left - panel.left, Math.min(0, within.right - panel.right));
		if (shift) style.translate = `${shift}px`;
	}

	deselectNode(): void {
		this.dom.classList.remove('ProseMirror-selectednode');
		if (this.#input.ownerDocument.activeElement !== this.#input) this.#close();
	}

	destroy(): void {
		this.#math?.destroy();
	}

	stopEvent(e: Event): boolean {
		return e === this.#taken || this.#panel.contains(e.target as Node);
	}
}

/** Select the atom at `pos` and take the caret into its panel's first control, over all it holds or
 *  at its `end`. */
export function openAtom(view: EditorView, pos: number, end = false): void {
	const { tr } = view.state;
	view.focus();
	view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
	const dom = view.nodeDOM(pos) as HTMLElement | null;
	const control = [...(dom?.querySelectorAll('input, textarea') ?? [])].find(
		(el) => !el.closest('[hidden]')
	) as HTMLInputElement | HTMLTextAreaElement | undefined;
	control?.focus();
	if (end && control) control.setSelectionRange(control.value.length, control.value.length);
	else control?.select();
}

const isDisplay = (node: PMNode | null | undefined): boolean =>
	isAtom(node) &&
	node!.attrs.islandType === 'math' &&
	!!(node!.attrs.props as { display?: unknown } | null)?.display;

/**
 * An arrow key against a display equation, which stands on a line of its own with no text for the
 * browser to land in: the key selects it from either side, and one more goes past it, up from one
 * that opens its paragraph to the text above, since the caret before it is on its own line.
 */
function overDisplay(view: EditorView, event: KeyboardEvent): boolean {
	if (event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return false;
	const side = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
	if (!side) return false;
	const { doc, selection, tr } = view.state;
	const go = (to: Selection) => {
		view.dispatch(tr.setSelection(to).scrollIntoView());
		return true;
	};
	const { $from } = selection;
	if (selection instanceof NodeSelection) {
		if (!isDisplay(selection.node)) return false;
		if (side > 0) return go(TextSelection.create(doc, selection.to));
		if ($from.parentOffset > 0) return false;
		if (event.key === 'ArrowLeft') return go(TextSelection.create(doc, selection.from));
		const above = Selection.findFrom(doc.resolve($from.before()), -1, true);
		// With nothing above it, the equation stays selected.
		return !above || go(above);
	}
	if (!(selection instanceof TextSelection) || !selection.empty) return false;
	const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
	const beside = side > 0 ? $from.nodeAfter : $from.nodeBefore;
	if (isDisplay(beside))
		return go(NodeSelection.create(doc, side > 0 ? $from.pos : $from.pos - beside!.nodeSize));
	const way = vertical ? (side > 0 ? 'down' : 'up') : side > 0 ? 'right' : 'left';
	if (view.endOfTextblock(way)) {
		const edge = side > 0 ? $from.after() : $from.before();
		const next = Selection.findFrom(doc.resolve(edge), side, true);
		if (!next) return false;
		const { $head } = next;
		const near = side > 0 ? $head.nodeAfter : $head.nodeBefore;
		// Below the text that follows an equation, the caret after it is a line of its own.
		if (!isDisplay(near) || side < 0) return false;
		return go(NodeSelection.create(doc, $head.pos));
	}
	return vertical && acrossLine(view, $from, side, go);
}

/** An up or down key whose next line in the caret's own paragraph is a display equation. */
function acrossLine(
	view: EditorView,
	$from: ResolvedPos,
	side: number,
	go: (to: Selection) => boolean
): boolean {
	const { parent } = $from;
	let at = -1;
	parent.forEach((child, offset) => {
		if (!isDisplay(child)) return;
		if (side < 0 ? offset < $from.parentOffset : at < 0 && offset >= $from.parentOffset)
			at = offset;
	});
	if (at < 0) return false;
	const pos = $from.start() + at;
	const caret = view.coordsAtPos($from.pos);
	const line = side < 0 ? view.coordsAtPos(pos + 1, 1) : view.coordsAtPos(pos, -1);
	if (Math.abs(line.top - caret.top) > (caret.bottom - caret.top) / 2) return false;
	return go(NodeSelection.create(view.state.doc, pos));
}

/** A press on an atom opens it; one beside a display equation, on its line, stands on
 *  that side of it. */
function pressAtom(
	view: EditorView,
	_pos: number,
	node: PMNode,
	at: number,
	event: MouseEvent
): boolean {
	if (!view.editable || !isAtom(node)) return false;
	if (event.shiftKey || event.metaKey || event.ctrlKey) return false;
	const beside = !(event.target as Element).closest('[data-qm-island]');
	if (beside && isDisplay(node)) {
		view.focus();
		const { tr } = view.state;
		const box = (view.nodeDOM(at) as HTMLElement).getBoundingClientRect();
		const past = event.clientX < box.left + box.width / 2 ? 0 : 1;
		view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + past)));
	} else openAtom(view, at, true);
	return true;
}

/**
 * What an atom's selection does past its panel: Enter or a press on the atom takes the caret into
 * it, where an arrow key only selects; the focus
 * going anywhere but the panel, a table cell's own view and another field included, takes the
 * selection off; and an equation or a footnote with nothing in it goes with its selection.
 */
export function atomPlugin(): Plugin {
	return new Plugin({
		props: {
			handleKeyDown(view, event) {
				const { selection } = view.state;
				if (overDisplay(view, event)) return true;
				if (event.key !== 'Enter' || !(selection instanceof NodeSelection)) return false;
				if (!isAtom(selection.node)) return false;
				openAtom(view, selection.from);
				return true;
			},
			handleClickOn: pressAtom,
			// A second press soon after the first reads as a double click.
			handleDoubleClickOn: pressAtom,
			/** An equation in a range of text, marked whole where the browser would paint its glyphs,
			 *  and a display one the caret stands before, which shares its line with the caret. */
			decorations({ doc, selection }) {
				if (selection instanceof NodeSelection) return null;
				const found: Decoration[] = [];
				if (selection.empty) {
					const { $from, from } = selection;
					const led = $from.parentOffset === 0 && isDisplay($from.nodeAfter);
					if (!led) return null;
					return DecorationSet.create(doc, [
						Decoration.node(from, from + 1, { class: 'qm-atom-led' })
					]);
				}
				doc.nodesBetween(selection.from, selection.to, (node, pos) => {
					if (isAtom(node) && node.attrs.islandType === 'math')
						found.push(Decoration.node(pos, pos + node.nodeSize, { class: 'qm-atom-ranged' }));
				});
				return DecorationSet.create(doc, found);
			}
		},
		// Heard on the leaf itself: a node view keeps its panel's events from the plugins.
		view(view) {
			const left = (event: FocusEvent) => {
				const { selection } = view.state;
				if (!(selection instanceof NodeSelection) || !selection.node.isInline) return;
				// The window lost the focus and the leaf kept it.
				if (!view.dom.ownerDocument.hasFocus()) return;
				const to = event.relatedTarget as Node | null;
				if (to === view.dom || view.nodeDOM(selection.from)?.contains(to)) return;
				const { tr } = view.state;
				view.dispatch(tr.setSelection(TextSelection.create(tr.doc, selection.to)));
			};
			view.dom.addEventListener('focusout', left);
			return { destroy: () => view.dom.removeEventListener('focusout', left) };
		},
		appendTransaction(trs, before, state) {
			const { selection } = before;
			if (!(selection instanceof NodeSelection) || !isEmptyAtom(selection.node)) return null;
			if (trs.some((tr) => isHistoryTransaction(tr) || isRemote(tr))) return null;
			const pos = trs.reduce((at, tr) => tr.mapping.map(at, 1), selection.from);
			const now = state.selection;
			if (now instanceof NodeSelection && now.from === pos) return null;
			const node = state.doc.nodeAt(pos);
			return node && isEmptyAtom(node) ? state.tr.delete(pos, pos + node.nodeSize) : null;
		}
	});
}
