// The playground's attachment store: a writer's images held in memory for the page's life, keyed
// by `attachmentKey`, so pasting one picture twice names it once. A host keeps them where its
// documents are kept.
import { attachmentKey, type AttachmentStore } from '@quillmark/svelte';

export function memoryStore(): AttachmentStore {
	const held = new Map<string, Uint8Array>();
	return {
		async store(file) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			const key = await attachmentKey(bytes);
			if (!key) throw new Error('only a PNG or JPEG image can be added');
			held.set(key, bytes);
			return key;
		},
		async get(key) {
			return held.get(key);
		}
	};
}
