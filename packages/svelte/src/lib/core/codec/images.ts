// Writer-supplied images in a prose leaf. An image island's `url` is an attachment key: the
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
	EditorView,
	type NodeView,
	type NodeViewConstructor
} from 'prosemirror-view';
import { EditorState as CaptionState } from 'prosemirror-state';
import type { Content } from '@quillmark/wasm';
import { decode } from './decode.js';
import { pmToContent } from './encode.js';
import { blockSchema } from './schema.js';
import { mintIslandId } from './islands.js';
import { atomView, DEFAULT_ATOM_STRINGS, isAtom, type AtomStrings } from './inline-atoms.js';
import { errorMessage, reportError, type EditorErrorHandler } from '../errors.js';
import { core } from '../lifecycle.js';

/**
 * Where a writer's images live: the host's, keyed by the attachment key a document names. The
 * editor turns image authoring on only where a host passes one, and reads a key's bytes only to
 * draw them.
 */
export interface AttachmentStore {
	/** Keep `file`'s bytes, answering the key a document names them by: an attachment key, a
	 *  relative path such as `images/2f9c.png`. Reject to refuse the picture. */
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
}

const DEFAULT_IMAGE_STRINGS: ImageStrings = { imageAlt: 'Describe the image' };

/**
 * An inline island's view: an image draws its picture through `store`, with its alt text in an
 * input beside it while the image is selected; an equation and a footnote draw as atoms with their
 * own panel (`inline-atoms.ts`); any other, and an image with no store, as its spec.
 */
export function inlineIslandView(
	store: AttachmentStore | undefined,
	strings: () => ImageStrings = () => DEFAULT_IMAGE_STRINGS,
	atomStrings: () => AtomStrings = () => DEFAULT_ATOM_STRINGS
): NodeViewConstructor {
	return (node, view, getPos) => {
		if (isAtom(node)) return atomView(node, view, getPos, atomStrings);
		if (node.attrs.islandType !== 'image' || !store) return specView(node, view);
		return new ImageView(node, view, getPos, store, strings);
	};
}

function specView(node: PMNode, view: EditorView): NodeView {
	const spec = node.type.spec.toDOM!(node);
	return DOMSerializer.renderSpec(view.dom.ownerDocument, spec) as NodeView;
}

const isImage = (node: PMNode | null | undefined): node is PMNode =>
	node?.type.name === 'island_inline' && node.attrs.islandType === 'image';

class ImageView implements NodeView {
	dom: HTMLElement;
	#img: HTMLImageElement;
	#alt: HTMLInputElement;
	#node: PMNode;
	#url: string | undefined;
	#key: string | undefined;
	#caption: HTMLElement;
	#captionView: EditorView | undefined;
	#captionJson = '';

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
		this.#alt.hidden = true;
		this.#alt.addEventListener('change', () => this.#commitAlt());
		this.#alt.addEventListener('blur', () => {
			if (!this.dom.classList.contains('ProseMirror-selectednode')) this.#alt.hidden = true;
		});
		this.#alt.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter' && e.key !== 'Escape') return;
			e.preventDefault();
			if (e.key === 'Enter') this.#commitAlt();
			else this.#alt.value = this.#altOf(this.#node);
			this.view.focus();
		});
		this.#caption = document.createElement('span');
		this.#caption.className = 'qm-image-caption';
		this.dom.append(this.#img, this.#alt, this.#caption);
		this.update(node);
	}

	#altOf(node: PMNode): string {
		const alt = (node.attrs.props as { alt?: unknown } | null)?.alt;
		return typeof alt === 'string' ? alt : '';
	}

	#commitAlt(): void {
		const alt = this.#alt.value.trim();
		const pos = this.getPos();
		if (pos === undefined || alt === this.#altOf(this.#node)) return;
		const props = { ...(this.#node.attrs.props ?? {}), alt };
		this.view.dispatch(
			this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.#node.attrs, props })
		);
	}

	update(node: PMNode): boolean {
		if (!isImage(node)) return false;
		this.#node = node;
		const props = (node.attrs.props ?? {}) as { url?: unknown };
		const key = typeof props.url === 'string' ? props.url : '';
		const alt = this.#altOf(node);
		this.dom.setAttribute('data-qm-island', 'image');
		this.dom.setAttribute('data-qm-island-id', node.attrs.id as string);
		this.dom.setAttribute('data-qm-island-props', JSON.stringify(node.attrs.props ?? null));
		this.dom.setAttribute('data-qm-island-slots', JSON.stringify(node.attrs.slots ?? null));
		this.#img.alt = alt;
		this.#img.title = alt;
		if (this.#alt.ownerDocument.activeElement !== this.#alt) this.#alt.value = alt;
		const words = this.strings().imageAlt;
		this.#alt.placeholder = words;
		this.#alt.setAttribute('aria-label', words);
		if (key !== this.#key) this.#load(key);
		this.#syncCaption(node);
		return true;
	}

	selectNode(): void {
		this.dom.classList.add('ProseMirror-selectednode');
		this.#alt.hidden = false;
	}

	deselectNode(): void {
		this.dom.classList.remove('ProseMirror-selectednode');
		if (this.#alt.ownerDocument.activeElement !== this.#alt) this.#alt.hidden = true;
	}

	stopEvent(e: Event): boolean {
		return e.target === this.#alt || this.#caption.contains(e.target as Node);
	}

	/** The caption's content as the node holds it, `undefined` where it has none. */
	#captionOf(node: PMNode): Content | undefined {
		const key = (node.attrs.props as { caption?: unknown } | null)?.caption;
		const slots = node.attrs.slots as Record<string, Content> | null;
		return typeof key === 'string' ? slots?.[key] : undefined;
	}

	/** Mount or refresh the caption's own editor: one paragraph that holds text, marks, equations
	 *  and references, written back onto the image node as its `caption` slot on each change. */
	#syncCaption(node: PMNode): void {
		const held = this.#captionOf(node);
		const json = JSON.stringify(held ?? null);
		if (json === this.#captionJson && this.#captionView) return;
		this.#captionJson = json;
		const content: Content = held ?? { text: '', blocks: [{ id: 'b0', kind: 'para' }] };
		const doc = decode(content, blockSchema);
		if (this.#captionView) {
			this.#captionView.updateState(CaptionState.create({ doc }));
			return;
		}
		this.#captionView = new EditorView(this.#caption, {
			state: CaptionState.create({ doc }),
			nodeViews: { island_inline: (n, v, g) => atomView(n, v, g, () => DEFAULT_ATOM_STRINGS) },
			dispatchTransaction: (tr) => {
				const view = this.#captionView!;
				view.updateState(view.state.apply(tr));
				if (tr.docChanged) this.#commitCaption(pmToContent(view.state.doc));
			}
		});
		(this.#caption as unknown as { qmView: EditorView }).qmView = this.#captionView;
	}

	#commitCaption(caption: Content): void {
		const pos = this.getPos();
		if (pos === undefined) return;
		const attrs = this.#node.attrs;
		const props = { ...(attrs.props ?? {}) } as Record<string, unknown>;
		const slots = { ...((attrs.slots as Record<string, Content> | null) ?? {}) };
		if (caption.text === '') {
			delete props.caption;
			delete slots.caption;
		} else {
			props.caption = 'caption';
			slots.caption = caption;
		}
		this.#captionJson = JSON.stringify(slots.caption ?? null);
		this.view.dispatch(
			this.view.state.tr.setNodeMarkup(pos, undefined, {
				...attrs,
				props,
				slots: Object.keys(slots).length ? slots : null
			})
		);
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
		this.#captionView?.destroy();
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
				input.hidden = false;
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

/**
 * A pasted PNG or JPEG, kept in `store` and landed as an image island over the range pasted
 * over, once the store answers its key. A paste whose HTML carries text, and any other paste,
 * passes on.
 */
export function imagePaste(store: AttachmentStore, onError?: EditorErrorHandler): Plugin {
	let next = 0;
	return new Plugin<Pending[]>({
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
				const files = [...(data?.files ?? [])].filter((f) =>
					(IMAGE_TYPES as readonly string[]).includes(f.type)
				);
				if (!files.length || !view.state.schema.nodes.island_inline) return false;
				if (data && writes(data.getData('text/html'))) return false;
				const { from, to } = view.state.selection;
				const id = next++;
				view.dispatch(
					view.state.tr.setMeta(pasteKey, { add: { id, from, to } } satisfies PendingMeta)
				);
				const settle = (land?: (tr: Transaction, at: Pending) => void) => {
					if (view.isDestroyed) return;
					const at = pasteKey.getState(view.state)?.find((p) => p.id === id);
					const tr = view.state.tr.setMeta(pasteKey, { drop: id } satisfies PendingMeta);
					if (at && land) land(tr, at);
					view.dispatch(tr);
				};
				Promise.all(files.map((f) => keep(store, f))).then(
					(keys) =>
						settle((tr, at) => {
							tr.delete(at.from, at.to);
							let pos = at.from;
							for (const key of keys) {
								const node = view.state.schema.nodes.island_inline.create({
									id: mintIslandId(tr.doc),
									islandType: 'image',
									props: { url: key, alt: '' }
								});
								tr.insert(pos, node);
								pos += node.nodeSize;
							}
						}),
					(cause: unknown) => {
						settle();
						reportUnkept(onError, cause);
					}
				);
				return true;
			}
		}
	});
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
