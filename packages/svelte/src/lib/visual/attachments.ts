// The host's attachment store, published to the tree: an image control eight components down
// reads it without a prop at each level, and its absence is what keeps image authoring off.
import { getContext, setContext } from 'svelte';
import type { AttachmentStore } from '../core/codec/index.js';

const KEY = Symbol('qm-attachments');

interface Channel {
	readonly store: AttachmentStore | undefined;
}

export function setAttachments(channel: Channel): void {
	setContext(KEY, channel);
}

/** The store under a mounted editor, `undefined` where the host passed none or off-tree. */
export function attachments(): AttachmentStore | undefined {
	return getContext<Channel | undefined>(KEY)?.store;
}
