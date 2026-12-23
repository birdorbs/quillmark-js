// The host's attachment store, published to the tree: an image control eight components down
// reads it without a prop at each level, and its absence is what keeps image authoring off.
import { getContext, setContext } from 'svelte';
import type { AttachmentStore } from '../core/codec/index.js';
import type { EditorErrorHandler } from '../core/errors.js';

const KEY = Symbol('qm-attachments');

interface Channel {
	readonly store: AttachmentStore | undefined;
	/** Where a picture the store refused is reported. */
	readonly onError?: EditorErrorHandler;
}

export function setAttachments(channel: Channel): void {
	setContext(KEY, channel);
}

/** The store under a mounted editor, `undefined` where the host passed none or off-tree. */
export function attachments(): AttachmentStore | undefined {
	return getContext<Channel | undefined>(KEY)?.store;
}

/** Where an image control reports a picture the store refused. */
export function attachmentErrors(): EditorErrorHandler | undefined {
	return getContext<Channel | undefined>(KEY)?.onError;
}
