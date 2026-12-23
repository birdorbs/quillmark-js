// An equation, a footnote and a reference in a prose leaf or a table cell: inline atoms, each with a
// panel hung under its line while it is selected. An equation is drawn as its markdown writes it and
// its panel edits its TeX; a footnote as its mark, its panel showing its note, and editing it where
// the note is one line of unformatted text. A reference is drawn by what it names (`refs.ts`), and
// its panel edits a reference to one thing by its controls (`ref-controls.ts`) and any other as the
// markdown that spells it, either read back by the engine's own import. A commit is one
// `setNodeMarkup` on the node, so the field lowers it through the island channel as one undo step.
//
// The panel is the selection's: it closes when the caret goes anywhere else, a cell of a table in
// the same leaf included, and an equation or a footnote with nothing in it stands only while it is
// selected (`atomPlugin`).
import type { Node as PMNode } from 'prosemirror-model';
import { NodeSelection, Plugin, TextSelection } from 'prosemirror-state';
import { isHistoryTransaction } from 'prosemirror-history';
import type { Decoration, EditorView, NodeView } from 'prosemirror-view';
import type { Content } from '@quillmark/wasm';
import { oneLine } from './storable.js';
import {
	HARD_BREAK,
	islandText,
	refFromSource,
	sourceText,
	type IslandNodeAttrs,
	type RefProps
} from './islands.js';
import { RefControls } from './ref-controls.js';
import type { RefDrawing } from './refs.js';
import { isRemote } from './remote.js';
import { joinStep } from './undo.js';

/** What the equation, footnote and reference chrome says. */
export interface AtomStrings {
	/** The TeX input's accessible name and placeholder. */
	equationTex: string;
	/** The footnote note input's accessible name and placeholder. */
	footnoteNote: string;
	/** A footnote mark's accessible name, over its note's text. */
	footnoteLabel: (note: string) => string;
	/** The reference input's accessible name and placeholder. */
	referenceText: string;
	/** Shown under a reference input: what else a reference to a work can say, `key` its own. */
	referenceHint: (key: string) => string;
	/** The same for a reference to something in the document. */
	crossReferenceHint: (key: string) => string;
	/** The input and the checkbox a reference to one work has: a page or the like, with its
	 *  placeholder, and its authors named in the sentence. */
	referenceDetail: string;
	referenceDetailExample: string;
	referenceInSentence: string;
	/** The checkbox a reference to something in the document has. */
	referenceNumberOnly: string;
	/** Shown under a reference input whose text is no one reference. */
	referenceRefused: string;
	/** Shown under a footnote note or an equation the panel cannot edit. */
	atomHeld: string;
}

export const DEFAULT_ATOM_STRINGS: AtomStrings = {
	equationTex: 'Equation (TeX)',
	footnoteNote: 'Footnote text',
	footnoteLabel: (note) => `Footnote: ${note}`,
	referenceText: 'Reference',
	referenceHint: (key) => `Add a page: [@${key}, p. 7]. Name the authors: @{${key}}`,
	crossReferenceHint: (key) => `Number alone: [-@${key}]`,
	referenceDetail: 'Page or other detail',
	referenceDetailExample: 'p. 7',
	referenceInSentence: 'Name the authors in the sentence',
	referenceNumberOnly: 'Number only',
	referenceRefused: 'Write one reference, such as [see @smith, p. 7] or @fig:map.',
	atomHeld: "This has formatting it can't edit here. It is kept as it is."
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

/** A label the engine reads as something of the document's own, by its prefix. */
const LABEL = /^(?:sec|fig|tbl|tab|eq|lst|alg):/;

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

class AtomView implements NodeView {
	dom: HTMLElement;
	#mark: HTMLElement;
	#panel: HTMLElement;
	#input: HTMLTextAreaElement;
	#held: HTMLElement;
	#hint: HTMLElement;
	#controls: RefControls | undefined;
	#node: PMNode;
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
		this.#panel = document.createElement('span');
		this.#panel.className = 'qm-island-panel qm-atom-panel';
		this.#panel.hidden = true;
		this.#input = document.createElement('textarea');
		this.#input.rows = 1;
		this.#input.className = 'qm-input qm-focus-ring qm-atom-input';
		this.#held = document.createElement('span');
		this.#held.className = 'qm-atom-held';
		this.#hint = document.createElement('span');
		this.#hint.className = 'qm-atom-held qm-atom-hint';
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
		});
		this.#panel.addEventListener('keydown', (e) => {
			if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
			e.preventDefault();
			// Nothing stands to go back to in one just made, so Escape keeps what was typed.
			if (e.key === 'Escape' && !isEmptyAtom(this.#node)) this.#restore();
			else if (!this.#commit()) return;
			this.view.focus();
			const pos = this.getPos();
			if (pos === undefined) return;
			const { tr } = this.view.state;
			this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
		});
		this.#panel.append(this.#input, this.#held, this.#hint);
		if (type === 'ref') {
			this.#controls = new RefControls(() => this.#commit());
			this.#panel.prepend(this.#controls.dom);
		}
		this.dom.append(this.#mark, this.#panel);
		this.update(node, decorations);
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
		return this.#input.hidden ? this.#controls!.source() : oneLine(this.#input.value);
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
		this.#say(editable ? '' : this.strings().atomHeld);
		this.#grow();
	}

	/** What a reference's panel says of the forms it takes, and nothing under any other. */
	#forms(): string {
		if (this.#type !== 'ref' || this.#input.hidden) return '';
		const { key } = (this.#node.attrs.props as RefProps).items[0]!;
		const strings = this.strings();
		return LABEL.test(key) ? strings.crossReferenceHint(key) : strings.referenceHint(key);
	}

	#close(): void {
		this.#panel.hidden = true;
		this.#restore();
	}

	#say(message: string): void {
		this.#held.textContent = message;
		this.#held.hidden = !message;
		this.#hint.textContent = message ? '' : this.#forms();
		this.#hint.hidden = !this.#hint.textContent;
	}

	/** What the panel holds written onto the node; an empty or unchanged one writes nothing. False
	 *  where a reference's text is refused, which stays in the input under the reason. */
	#commit(): boolean {
		const node = this.#node;
		const value = this.#source();
		const pos = this.getPos();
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
			const fence = (attrs.props as { display?: unknown } | null)?.display ? '$$' : '$';
			mark.textContent = `${fence}${tex}${fence}`;
			mark.setAttribute('role', 'math');
			mark.setAttribute('aria-label', tex);
			this.#input.placeholder = strings.equationTex;
			this.#input.setAttribute('aria-label', strings.equationTex);
		} else if (this.#type === 'ref') {
			const { drawn, names } = Object.assign({}, ...decorations.map((d) => d.spec)) as RefDrawing;
			mark.textContent = drawn ?? value;
			this.#input.hidden = this.#controls!.sync(attrs.props as RefProps, names, strings);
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
		this.#panel.hidden = false;
		this.#grow();
		this.#fit();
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

	stopEvent(e: Event): boolean {
		return this.#panel.contains(e.target as Node);
	}
}

/** Select the atom at `pos` and take the caret into its panel's first control. */
export function openAtom(view: EditorView, pos: number): void {
	const { tr } = view.state;
	view.focus();
	view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
	const dom = view.nodeDOM(pos) as HTMLElement | null;
	const control = [...(dom?.querySelectorAll('input, textarea') ?? [])].find(
		(el) => !el.closest('[hidden]')
	) as HTMLInputElement | HTMLTextAreaElement | undefined;
	control?.focus();
	control?.select();
}

/**
 * What an atom's selection does past its panel: Enter takes the caret into it; the focus
 * going anywhere but the panel, a table cell's own view and another field included, takes the
 * selection off; and an equation or a footnote with nothing in it goes with its selection.
 */
export function atomPlugin(): Plugin {
	return new Plugin({
		props: {
			handleKeyDown(view, event) {
				const { selection } = view.state;
				if (event.key !== 'Enter' || !(selection instanceof NodeSelection)) return false;
				if (!isAtom(selection.node)) return false;
				openAtom(view, selection.from);
				return true;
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
