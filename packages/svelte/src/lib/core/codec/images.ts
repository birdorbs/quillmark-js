// Writer-supplied images in a prose leaf. An image island's `src` is an attachment key: the
// bytes are the host's, reached through the store it passes. With a store,
// an image island draws its picture and a pasted PNG or JPEG lands as one; without, the island
// draws its tag and a pasted file lands as nothing.
import { DOMSerializer, type Node as PMNode } from 'prosemirror-model';
import {
	NodeSelection,
	Plugin,
	PluginKey,
	type EditorState,
	type Transaction
} from 'prosemirror-state';
import {
	Decoration,
	DecorationSet,
	type EditorView,
	type NodeView,
	type NodeViewConstructor
} from 'prosemirror-view';
import { placeBlock } from './blocks.js';
import { mintIslandId } from './islands.js';
import { atomView, DEFAULT_ATOM_STRINGS, isAtom, type AtomStrings } from './inline-atoms.js';
import { errorMessage, reportError, type EditorErrorHandler } from '../errors.js';
import { core } from '../lifecycle.js';

/**
 * Where a writer's images live: the host's, keyed by the attachment key a document names. The
 * editor turns image authoring on only where a host passes one, and reads a key's bytes only to
 * draw them.
 *
 * A key names one picture for good. The editor and the workspace read a key's bytes once and
 * hold them, so a store answers a new key for each picture it keeps and never keeps other bytes
 * under a key it answered, and its keys are unique across everything it holds, so a key copied
 * into another document names the same picture or none.
 */
export interface AttachmentStore {
	/** Keep `file`'s bytes, answering the key a document names them by: an attachment key, a
	 *  relative path such as `images/2f9c.png`, never one it answered for other bytes. Reject to
	 *  refuse the picture. */
	store(file: File): Promise<string>;
	/** The bytes under `key`, `undefined` where the store holds none. */
	get(key: string): Promise<Uint8Array | undefined>;
}

/** The image types a render draws, by the MIME type a file names. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg'] as const;

/** The MIME type `bytes` open with, or `undefined` for bytes no render draws. */
export function imageType(bytes: Uint8Array): (typeof IMAGE_TYPES)[number] | undefined {
	if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
		return 'image/png';
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
	return undefined;
}

/**
 * An object URL over the bytes under `key`, `undefined` where the store holds none or the bytes
 * are no PNG or JPEG. The caller revokes it.
 */
export async function imageUrl(store: AttachmentStore, key: string): Promise<string | undefined> {
	const bytes = await store.get(key).catch(() => undefined);
	const type = bytes && imageType(bytes);
	if (!bytes || !type) return undefined;
	return URL.createObjectURL(new Blob([bytes.slice()], { type }));
}

/** What the image chrome says. */
export interface ImageStrings {
	/** The alt input's accessible name and placeholder: what the picture shows. */
	imageAlt: string;
	/** The width control's accessible name. */
	imageWidth: string;
	/** A width it offers, a percentage of the space the picture sits in, and `undefined` for the
	 *  picture's own. */
	imageWidthOption: (percent: number | undefined) => string;
}

export const DEFAULT_IMAGE_STRINGS: ImageStrings = {
	imageAlt: 'Describe the image',
	imageWidth: 'Width',
	imageWidthOption: (percent) => (percent === undefined ? 'Automatic' : `${percent}%`)
};

/** The widths a picture's control offers, beside the one it holds. */
const WIDTHS = [undefined, 25, 50, 75, 100];

/**
 * An inline island's view: an image draws its picture through `store`, with its alt text and its
 * width in a panel over it while the image is selected; an equation and a footnote draw as atoms
 * with their own panel (`inline-atoms.ts`); any other, and an image with no store, as its spec.
 */
export function inlineIslandView(
	store: AttachmentStore | undefined,
	strings: () => ImageStrings = () => DEFAULT_IMAGE_STRINGS,
	atomStrings: () => AtomStrings = () => DEFAULT_ATOM_STRINGS
): NodeViewConstructor {
	return (node, view, getPos, decorations) => {
		if (isAtom(node)) return atomView(node, view, getPos, decorations, atomStrings);
		if (node.attrs.islandType !== 'image' || !store) return specView(node, view);
		return new ImageView(node, view, getPos, store, strings);
	};
}

function specView(node: PMNode, view: EditorView): NodeView {
	const spec = node.type.spec.toDOM!(node);
	return DOMSerializer.renderSpec(view.dom.ownerDocument, spec) as NodeView;
}

/**
 * A native select in the chrome's own look, over `values`, reporting a pick. Native, since the
 * codec's chrome is built without the primitives the visual tier draws a list with.
 */
export function pickerOf(
	values: readonly string[],
	onPick: (value: string) => void
): HTMLSelectElement {
	const select = document.createElement('select');
	select.className = 'qm-picker qm-focus-ring';
	for (const value of values) select.append(new Option('', value));
	select.addEventListener('change', () => onPick(select.value));
	return select;
}

/** Name `select` and its options, and stand it at `value`, which joins the options where it is
 *  none of them. */
export function syncPicker(
	select: HTMLSelectElement,
	label: string,
	value: string,
	word: (value: string) => string
): void {
	select.setAttribute('aria-label', label);
	select.setAttribute('data-qm-tip', label);
	select.querySelector('[data-held]')?.remove();
	if (![...select.options].some((o) => o.value === value)) {
		const held = new Option('', value);
		held.toggleAttribute('data-held', true);
		select.append(held);
	}
	for (const option of select.options) option.text = word(option.value);
	select.value = value;
}

export const isImage = (node: PMNode | null | undefined): node is PMNode =>
	node?.type.name === 'island_inline' && node.attrs.islandType === 'image';

class ImageView implements NodeView {
	dom: HTMLElement;
	#img: HTMLImageElement;
	#panel: HTMLElement;
	#alt: HTMLInputElement;
	#width: HTMLSelectElement;
	#node: PMNode;
	#url: string | undefined;
	#key: string | undefined;

	constructor(
		node: PMNode,
		readonly view: EditorView,
		readonly getPos: () => number | undefined,
		readonly store: AttachmentStore,
		readonly strings: () => ImageStrings
	) {
		this.#node = node;
		this.dom = document.createElement('span');
		this.dom.contentEditable = 'false';
		this.#img = document.createElement('img');
		this.#img.className = 'qm-image';
		this.#alt = document.createElement('input');
		this.#alt.type = 'text';
		this.#alt.className = 'qm-input qm-focus-ring qm-image-alt';
		this.#alt.addEventListener('change', () => this.#commitAlt());
		this.#alt.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter' && e.key !== 'Escape') return;
			e.preventDefault();
			if (e.key === 'Enter') this.#commitAlt();
			else this.#alt.value = this.#altOf(this.#node);
			this.view.focus();
		});
		this.#width = pickerOf(WIDTHS.map(String), (value) =>
			this.#commit({ width: value === 'undefined' ? undefined : Number(value) })
		);
		this.#panel = document.createElement('span');
		this.#panel.className = 'qm-island-panel qm-image-panel';
		this.#panel.hidden = true;
		this.#panel.append(this.#alt, this.#width);
		this.dom.append(this.#img, this.#panel);
		this.update(node);
	}

	/** `change` written over the picture's attributes, the picture staying selected. */
	#commit(change: Record<string, unknown>): void {
		const pos = this.getPos();
		if (pos === undefined) return;
		const props = { ...(this.#node.attrs.props as object), ...change };
		if (props.width === undefined) delete props.width;
		const { tr } = this.view.state;
		tr.setNodeMarkup(pos, undefined, { ...this.#node.attrs, props });
		this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
	}

	#altOf(node: PMNode): string {
		const alt = (node.attrs.props as { alt?: unknown } | null)?.alt;
		return typeof alt === 'string' ? alt : '';
	}

	#commitAlt(): void {
		const alt = this.#alt.value.trim();
		if (alt !== this.#altOf(this.#node)) this.#commit({ alt });
	}

	update(node: PMNode): boolean {
		if (!isImage(node)) return false;
		this.#node = node;
		const props = (node.attrs.props ?? {}) as { src?: unknown; width?: unknown };
		const key = typeof props.src === 'string' ? props.src : '';
		const alt = this.#altOf(node);
		this.dom.setAttribute('data-qm-island', 'image');
		this.dom.setAttribute('data-qm-island-id', node.attrs.id as string);
		this.dom.setAttribute('data-qm-island-props', JSON.stringify(node.attrs.props ?? null));
		this.dom.setAttribute('data-qm-island-slots', JSON.stringify(node.attrs.slots ?? null));
		this.#img.alt = alt;
		this.#img.title = alt;
		if (this.#alt.ownerDocument.activeElement !== this.#alt) this.#alt.value = alt;
		const strings = this.strings();
		this.#alt.placeholder = strings.imageAlt;
		this.#alt.setAttribute('aria-label', strings.imageAlt);
		const width = typeof props.width === 'number' ? props.width : undefined;
		this.#img.style.inlineSize = width === undefined ? '' : `${width}%`;
		syncPicker(this.#width, strings.imageWidth, String(width), (value) =>
			strings.imageWidthOption(value === 'undefined' ? undefined : Number(value))
		);
		if (key !== this.#key) this.#load(key);
		return true;
	}

	selectNode(): void {
		this.dom.classList.add('ProseMirror-selectednode');
		this.#panel.hidden = false;
	}

	deselectNode(): void {
		this.dom.classList.remove('ProseMirror-selectednode');
		this.#panel.hidden = true;
	}

	stopEvent(e: Event): boolean {
		return this.#panel.contains(e.target as Node);
	}

	#load(key: string): void {
		this.#key = key;
		this.#release();
		this.dom.toggleAttribute('data-missing', true);
		void imageUrl(this.store, key).then((url) => {
			if (this.#key !== key) {
				if (url) URL.revokeObjectURL(url);
				return;
			}
			this.#url = url;
			if (url) this.#img.src = url;
			// One just chosen was scrolled to before it had a height.
			this.#img.onload = () => {
				if (this.#panel.hidden || !this.view.hasFocus()) return;
				this.dom.scrollIntoView({ block: 'nearest' });
			};
			this.dom.toggleAttribute('data-missing', !url);
		});
	}

	#release(): void {
		if (this.#url) URL.revokeObjectURL(this.#url);
		this.#url = undefined;
		this.#img.removeAttribute('src');
	}

	ignoreMutations(): boolean {
		return true;
	}

	destroy(): void {
		this.#key = undefined;
		this.#release();
	}
}

/** Enter on a selected image takes the caret into its alt input. */
export function imageAltKeys(): Plugin {
	return new Plugin({
		props: {
			handleKeyDown(view, event) {
				const { selection } = view.state;
				if (event.key !== 'Enter' || !(selection instanceof NodeSelection)) return false;
				if (!isImage(selection.node)) return false;
				const dom = view.nodeDOM(selection.from);
				const input = (dom as HTMLElement | null)?.querySelector<HTMLInputElement>('.qm-image-alt');
				if (!input) return false;
				input.focus();
				input.select();
				return true;
			}
		}
	});
}

/**
 * Each image island that shares its paragraph, or sits under a mark, decorated as a glyph of its
 * line, as a render draws it; one alone in its paragraph draws as a block. Recomputed with every
 * change, so typing beside a picture or deleting its neighbours moves it between the two.
 */
export function imageLayout(): Plugin<DecorationSet> {
	const inline = (state: EditorState) => {
		const found: Decoration[] = [];
		state.doc.descendants((node, pos, parent) => {
			if (!isImage(node)) return true;
			const alone =
				parent?.type.name === 'paragraph' && parent.childCount === 1 && !node.marks.length;
			if (!alone)
				found.push(Decoration.node(pos, pos + node.nodeSize, { class: 'qm-image-inline' }));
			return false;
		});
		return DecorationSet.create(state.doc, found);
	};
	return new Plugin<DecorationSet>({
		state: {
			init: (_, state) => inline(state),
			apply: (tr, set, _, state) => (tr.docChanged ? inline(state) : set)
		},
		props: {
			decorations(state) {
				return this.getState(state);
			}
		}
	});
}

/** A paste whose pictures the store has yet to answer: the range it replaces, mapped through
 *  every change since, so typing meanwhile lands after the pictures. */
interface Pending {
	id: number;
	from: number;
	to: number;
}

type PendingMeta = { add: Pending } | { drop: number };

const pasteKey = new PluginKey<Pending[]>('qm-image-paste');

/** Keep the pictures among `files` and land each once the store has answered every key. `land` puts
 *  them in the document, at the range the call was made over. */
type Lander = (
	view: EditorView,
	files: readonly File[],
	range: { from: number; to: number },
	land: (tr: Transaction, at: Pending, pictures: PMNode[]) => void
) => void;

const drawn = (file: File): boolean => (IMAGE_TYPES as readonly string[]).includes(file.type);

/**
 * A pasted PNG or JPEG, kept in `store` and landed as an image island over the range pasted
 * over, once the store answers its key. A paste whose HTML carries text, and any other paste,
 * passes on. It is also the leaf's one door to the store, which {@link choosePicture} lands
 * through.
 */
export function imagePaste(store: AttachmentStore, onError?: EditorErrorHandler): Plugin {
	let next = 0;
	const lander: Lander = (view, files, { from, to }, land) => {
		const id = next++;
		view.dispatch(view.state.tr.setMeta(pasteKey, { add: { id, from, to } } satisfies PendingMeta));
		const settle = (keys?: string[]) => {
			if (view.isDestroyed) return;
			const at = pasteKey.getState(view.state)?.find((p) => p.id === id);
			const tr = view.state.tr.setMeta(pasteKey, { drop: id } satisfies PendingMeta);
			if (at && keys) {
				let n = Number(mintIslandId(tr.doc).slice('isl-'.length));
				const pictures = keys.map((key) =>
					tr.doc.type.schema.nodes.island_inline!.create({
						id: `isl-${n++}`,
						islandType: 'image',
						props: { src: key, alt: '' }
					})
				);
				land(tr, at, pictures);
			}
			view.dispatch(tr);
		};
		Promise.all(files.map((f) => keep(store, f))).then(settle, (cause: unknown) => {
			settle();
			reportUnkept(onError, cause);
		});
	};
	const plugin = new Plugin<Pending[]>({
		key: pasteKey,
		state: {
			init: () => [],
			apply(tr, pending) {
				const mapped = tr.docChanged
					? pending.map((p) => ({
							id: p.id,
							from: tr.mapping.map(p.from, -1),
							to: tr.mapping.map(p.to, -1)
						}))
					: pending;
				const meta = tr.getMeta(pasteKey) as PendingMeta | undefined;
				if (!meta) return mapped;
				return 'add' in meta ? [...mapped, meta.add] : mapped.filter((p) => p.id !== meta.drop);
			}
		},
		props: {
			handlePaste(view, event) {
				const data = event.clipboardData;
				const files = [...(data?.files ?? [])].filter(drawn);
				if (!files.length || !view.state.schema.nodes.island_inline) return false;
				if (data && writes(data.getData('text/html'))) return false;
				lander(view, files, view.state.selection, (tr, at, pictures) =>
					tr.replaceWith(at.from, at.to, pictures)
				);
				return true;
			}
		}
	});
	plugin.spec.lander = lander;
	return plugin;
}

const landerOf = (state: EditorState): Lander | undefined =>
	pasteKey.get(state)?.spec.lander as Lander | undefined;

/** Whether the leaf takes a picture off the writer's disk: it holds blocks, and the host keeps
 *  images. */
export function choosesPictures(state: EditorState): boolean {
	return !!landerOf(state) && !!state.schema.nodes.island_block;
}

/**
 * Open the file picker for a PNG or JPEG and land what is chosen, a paragraph of its own: `here`,
 * as a block at the caret and left selected, or where `place` puts it, given the position `at`
 * named as the edits meanwhile have moved it. Called in the press that asked for it, which is what
 * lets a browser open one. A cancelled picker lands nothing.
 */
export function choosePicture(
	view: EditorView,
	where: 'here' | { at: number; place: (tr: Transaction, at: number, picture: PMNode) => void }
): void {
	const lander = landerOf(view.state);
	if (!lander) return;
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = IMAGE_TYPES.join(',');
	input.hidden = true;
	input.className = 'qm-picture-file';
	const done = () => {
		input.remove();
		if (!view.isDestroyed) view.focus();
	};
	input.addEventListener('cancel', done);
	input.addEventListener('change', () => {
		const files = [...(input.files ?? [])].filter(drawn).slice(0, 1);
		done();
		if (!files.length || view.isDestroyed) return;
		const { from } = view.state.selection;
		const range = where === 'here' ? { from, to: from } : { from: where.at, to: where.at };
		lander(view, files, range, (tr, at, [picture]) => {
			const paragraph = tr.doc.type.schema.nodes.paragraph!.create(null, picture);
			if (where !== 'here') return where.place(tr, at.from, paragraph);
			const pos = placeBlock(tr, tr.doc.resolve(at.from), paragraph);
			tr.setSelection(NodeSelection.create(tr.doc, pos + 1)).scrollIntoView();
		});
	});
	// Out of the leaf's own DOM, which ProseMirror reads.
	(view.dom.parentElement ?? document.body).append(input);
	input.click();
}

/**
 * Whether a paste's HTML carries text: then the pictures beside it are a snapshot of that text,
 * as Excel and Word put one on the clipboard, and the paste is the text's.
 */
function writes(html: string): boolean {
	if (!html) return false;
	const body = new DOMParser().parseFromString(html, 'text/html').body;
	return !!body.textContent?.trim();
}

/** The key a store answered that is no attachment key. */
class NotAKey extends Error {
	constructor(readonly key: string) {
		super(`the attachment store answered '${key}', which is no attachment key`);
	}
}

/** `file` kept in `store`, answering its key; rejects where the store refuses it or answers a
 *  string that is no attachment key. */
export async function keep(store: AttachmentStore, file: File): Promise<string> {
	const key = await store.store(file);
	if (!core().isAttachmentKey(key)) throw new NotAKey(key);
	return key;
}

/** A picture `keep` rejected: nothing lands, and the host hears why. */
export function reportUnkept(onError: EditorErrorHandler | undefined, cause: unknown): void {
	reportError(
		onError,
		cause instanceof NotAKey
			? { code: 'image-key-invalid', severity: 'dev', message: cause.message }
			: {
					code: 'image-refused',
					severity: 'error',
					message: `the attachment store refused the image: ${errorMessage(cause)}`,
					cause
				}
	);
}
