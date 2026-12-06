// The playground's attachment store: a writer's images held in memory for the page's life, keyed
// by their bytes so pasting one picture twice names it once. A host keeps them where its
// documents are kept.
import type { AttachmentStore } from '@quillmark/svelte';

export function memoryStore(): AttachmentStore {
	const held = new Map<string, Uint8Array>();
	return {
		async store(file) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
			const hex = [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
			const key = `images/${hex}.${file.type === 'image/jpeg' ? 'jpg' : 'png'}`;
			held.set(key, bytes);
			return key;
		},
		async get(key) {
			return held.get(key);
		}
	};
}
