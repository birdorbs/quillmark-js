import { describe, expect, it } from 'vitest';
import { KEPT_MS, KeptDocuments } from '../src/serve/kept.js';

const doc = (stored: string) => ({ stored, images: { 'images/a.png': new Uint8Array(100) } });

describe('the documents held for a link', () => {
	it('lets the oldest go for room, and the newest never', async () => {
		const kept = new KeptDocuments(250);
		const ids: string[] = [];
		for (const stored of ['one', 'two', 'three']) ids.push(await kept.keep(doc(stored)));
		const held = await Promise.all(ids.map((id) => kept.get(id)));
		expect(held.map((d) => d?.stored)).toEqual([undefined, 'two', 'three']);
	});

	it('lets each go at the end of its day', async () => {
		let now = 0;
		const kept = new KeptDocuments(Infinity, () => now);
		const id = await kept.keep(doc('one'));
		now = KEPT_MS - 1;
		expect((await kept.get(id))?.stored).toBe('one');
		now = KEPT_MS;
		expect(await kept.get(id)).toBeUndefined();
	});
});
