// An equation and a footnote in a prose leaf: inline atoms drawn as their markdown writes them,
// each with a panel hung under its line while it is selected. An equation's panel edits its TeX; a
// footnote's shows its note, and edits it where the note is one line of unformatted text. A commit
// is one `setNodeMarkup` on the node, so the field lowers it through the island channel as one
// undo step.
import type { Node as PMNode } from 'prosemirror-model';
import { NodeSelection, Plugin } from 'prosemirror-state';
import type { EditorView, NodeView } from 'prosemirror-view';
import type { Content } from '@quillmark/wasm';
import { HARD_BREAK, ISLAND_SLOT, type IslandNodeAttrs } from './islands.js';

/** What the equation and footnote chrome says. */
export interface AtomStrings {
	/** The TeX input's accessible name and placeholder. */
	equationTex: string;
	/** The footnote note input's accessible name and placeholder. */
	footnoteNote: string;
	/** A footnote mark's accessible name, over its note's text. */
	footnoteLabel: (note: string) => string;
	/** Shown under a footnote note or an equation the panel cannot edit. */
	atomHeld: string;
}

export const DEFAULT_ATOM_STRINGS: AtomStrings = {
	equationTex: 'Equation (TeX)',
	footnoteNote: 'Footnote text',
	footnoteLabel: (note) => `Footnote: ${note}`,
	atomHeld: "This has formatting it can't edit here. It is kept as it is."
};

/** The island types this file draws. */
export type AtomType = 'math' | 'footnote' | 'ref';

/** Each name's printed number, from the last render, and every name the document holds. */
export const names: { numbers: Record<string, string>; all: string[] } = { numbers: {}, all: [] };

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

/** A note's text as one line, for a label or a read-only panel. */
export function noteLine(note: Content | undefined): string {
	if (!note) return '';
	return note.text
		.replaceAll(ISLAND_SLOT, '')
		.replace(/[\n\u2028]+/g, ' ')
		.trim();
}

/** A typed value as the store holds a line: line endings and hard breaks as spaces. */
function oneLine(value: string): string {
	return value.replace(/[\r\n\u2028]+/g, ' ').trim();
}

/** The node view for an equation or a footnote. */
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
			if (!this.dom.classList.contains('ProseMirror-selectednode')) this.#panel.hidden = true;
		});
		this.#input.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter' && e.key !== 'Escape') return;
			e.preventDefault();
			if (e.key === 'Enter') this.#commit();
			else this.#input.value = this.#value(this.#node);
			this.view.focus();
		});
		this.#panel.append(this.#input, this.#held);
		this.dom.append(this.#mark, this.#panel);
		this.update(node);
	}

	#note(node: PMNode): Content | undefined {
		return (node.attrs as IslandNodeAttrs).slots?.note;
	}

	#to(node: PMNode): string {
		const to = (node.attrs.props as { to?: unknown } | null)?.to;
		return typeof to === 'string' ? to : '';
	}

	#tex(node: PMNode): string | undefined {
		const tex = (node.attrs.props as { tex?: unknown } | null)?.tex;
		return typeof tex === 'string' ? tex : undefined;
	}

	/** What the input holds for `node`: its TeX, or its note's text. */
	#value(node: PMNode): string {
		if (this.#type === 'ref') return this.#to(node);
		return this.#type === 'math' ? (this.#tex(node) ?? '') : noteLine(this.#note(node));
	}

	/** Whether the input edits `node` losing nothing: TeX on one line, or a plain note. */
	#editable(node: PMNode): boolean {
		if (this.#type === 'ref') return true;
		if (this.#type === 'footnote') return plainNote(this.#note(node));
		const tex = this.#tex(node);
		return tex !== undefined && !/[\n\u2028]/.test(tex);
	}

	/** The input's value written onto the node; an empty or unchanged one writes nothing. */
	#commit(): void {
		const node = this.#node;
		const value = oneLine(this.#input.value);
		const pos = this.getPos();
		if (!this.#editable(node) || pos === undefined || value === this.#value(node)) return;
		if (!value) {
			this.#input.value = this.#value(node);
			return;
		}
		const attrs = node.attrs as IslandNodeAttrs;
		const note = this.#note(node);
		if (this.#type === 'ref' && !/^[A-Za-z][A-Za-z0-9_:.-]*[A-Za-z0-9]$|^[A-Za-z]$/.test(value)) {
			this.#input.value = this.#value(node);
			return;
		}
		const next: IslandNodeAttrs =
			this.#type === 'ref'
				? { ...attrs, props: { ...(attrs.props as object), to: value } }
				: this.#type === 'footnote' && note
				? { ...attrs, slots: { ...attrs.slots, note: { ...note, text: value } } }
				: { ...attrs, props: { ...(attrs.props as object), tex: value } };
		this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, next));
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
		if (this.#type === 'ref') {
			const to = this.#to(node);
			const number = names.numbers[to];
			mark.textContent = number ?? `@${to}`;
			mark.classList.toggle('qm-ref-dangling', number === undefined && !names.all.includes(to));
			mark.setAttribute('role', 'link');
			mark.setAttribute('aria-label', number ? `${number} (${to})` : to);
			this.#input.placeholder = 'Name';
			this.#input.setAttribute('aria-label', 'Name');
			let list = this.#panel.querySelector('datalist');
			if (!list) {
				list = document.createElement('datalist');
				list.id = `qm-names-${attrs.id}`;
				this.#panel.append(list);
				this.#input.setAttribute('list', list.id);
			}
			list.replaceChildren(
				...names.all.map((n) => Object.assign(document.createElement('option'), { value: n }))
			);
		} else if (this.#type === 'math') {
			const tex = this.#tex(node) ?? '';
			const fence = (attrs.props as { display?: unknown } | null)?.display ? '$$' : '$';
			mark.textContent = `${fence}${tex}${fence}`;
			mark.setAttribute('role', 'math');
			mark.setAttribute('aria-label', tex);
			this.#input.placeholder = strings.equationTex;
			this.#input.setAttribute('aria-label', strings.equationTex);
		} else {
			mark.title = value;
			mark.setAttribute('role', 'doc-noteref');
			mark.setAttribute('aria-label', strings.footnoteLabel(value));
			this.#input.placeholder = strings.footnoteNote;
			this.#input.setAttribute('aria-label', strings.footnoteNote);
		}
		this.#input.readOnly = !editable;
		this.#held.hidden = editable;
		this.#held.textContent = editable ? '' : strings.atomHeld;
		if (this.#input.ownerDocument.activeElement !== this.#input) this.#input.value = value;
		return true;
	}

	selectNode(): void {
		this.dom.classList.add('ProseMirror-selectednode');
		this.#panel.hidden = false;
	}

	deselectNode(): void {
		this.dom.classList.remove('ProseMirror-selectednode');
		if (this.#input.ownerDocument.activeElement !== this.#input) this.#panel.hidden = true;
	}

	stopEvent(e: Event): boolean {
		return this.#panel.contains(e.target as Node);
	}

	ignoreMutations(): boolean {
		return true;
	}
}

/** Enter on a selected equation or footnote takes the caret into its panel's input. */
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
