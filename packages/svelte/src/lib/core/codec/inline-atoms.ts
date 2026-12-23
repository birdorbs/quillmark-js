// An equation, a footnote and a reference in a prose leaf or a table cell: inline atoms drawn as
// their markdown writes them, each with a panel hung under its line while it is selected. An
// equation's panel edits its TeX and a reference's the markdown that spells it, read back by the
// engine's own import; a footnote's shows its note, and edits it where the note is one line of
// unformatted text. A commit
// is one `setNodeMarkup` on the node, so the field lowers it through the island channel as one
// undo step.
import type { Node as PMNode } from 'prosemirror-model';
import { NodeSelection, Plugin } from 'prosemirror-state';
import type { EditorView, NodeView } from 'prosemirror-view';
import type { Content } from '@quillmark/wasm';
import { storableText } from './storable.js';
import {
	HARD_BREAK,
	islandText,
	refFromSource,
	sourceText,
	type IslandNodeAttrs
} from './islands.js';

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

/** A typed value as the store holds a line: a run of line ends a space. */
function oneLine(value: string): string {
	return storableText(value)
		.replace(/\u2028+/g, ' ')
		.trim();
}

/** The node view for an equation, a footnote or a reference. */
export function atomView(
	node: PMNode,
	view: EditorView,
	getPos: () => number | undefined,
	strings: () => AtomStrings
): NodeView {
	return new AtomView(node, view, getPos, strings);
}

class AtomView implements NodeView {
	dom: HTMLElement;
	#mark: HTMLElement;
	#panel: HTMLElement;
	#input: HTMLInputElement;
	#held: HTMLElement;
	#node: PMNode;
	readonly #type: AtomType;

	constructor(
		node: PMNode,
		readonly view: EditorView,
		readonly getPos: () => number | undefined,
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
		this.#panel.className = 'qm-atom-panel';
		this.#panel.hidden = true;
		this.#input = document.createElement('input');
		this.#input.type = 'text';
		this.#input.className = 'qm-input qm-focus-ring qm-atom-input';
		this.#held = document.createElement('span');
		this.#held.className = 'qm-atom-held';
		this.#input.addEventListener('change', () => this.#commit());
		this.#input.addEventListener('blur', () => {
			if (!this.dom.classList.contains('ProseMirror-selectednode')) this.#close();
		});
		this.#input.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter' && e.key !== 'Escape') return;
			e.preventDefault();
			if (e.key === 'Escape') this.#restore();
			else if (!this.#commit()) return;
			this.view.focus();
		});
		this.#panel.append(this.#input, this.#held);
		this.dom.append(this.#mark, this.#panel);
		this.update(node);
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

	/** The input and its message back to what the node holds. */
	#restore(): void {
		const editable = this.#editable(this.#node);
		this.#input.value = this.#value(this.#node);
		this.#say(editable ? '' : this.strings().atomHeld);
	}

	#close(): void {
		this.#panel.hidden = true;
		this.#restore();
	}

	#say(message: string): void {
		this.#held.textContent = message;
		this.#held.hidden = !message;
	}

	/** The input's value written onto the node; an empty or unchanged one writes nothing. False
	 *  where a reference's text is refused, which stays in the input under the reason. */
	#commit(): boolean {
		const node = this.#node;
		const value = oneLine(this.#input.value);
		const pos = this.getPos();
		if (!this.#editable(node) || pos === undefined || value === this.#value(node)) {
			this.#restore();
			return true;
		}
		if (!value) {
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
		this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, next));
		return true;
	}

	update(node: PMNode): boolean {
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
			mark.textContent = value;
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

	ignoreMutations(): boolean {
		return true;
	}
}

/** Enter on a selected equation, footnote or reference takes the caret into its panel's input. */
export function atomInputKeys(): Plugin {
	return new Plugin({
		props: {
			handleKeyDown(view, event) {
				const { selection } = view.state;
				if (event.key !== 'Enter' || !(selection instanceof NodeSelection)) return false;
				if (!isAtom(selection.node)) return false;
				const dom = view.nodeDOM(selection.from) as HTMLElement | null;
				const panel = dom?.querySelector<HTMLElement>('.qm-atom-panel');
				const input = panel?.querySelector<HTMLInputElement>('.qm-atom-input');
				if (!panel || !input) return false;
				panel.hidden = false;
				input.focus();
				input.select();
				return true;
			}
		}
	});
}
