// The key a store mints for a picture's bytes (svelte/INVARIANTS §Hosting): the same picture
// always takes the same key, a different one never does, and every key is one the engine takes.
import { describe, expect, it } from 'vitest';
import { attachmentKey } from '$lib/core/codec/index.js';
import { core } from '../helpers/fixtures.js';

const PNG = Uint8Array.from(
	atob(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
	),
	(c) => c.charCodeAt(0)
);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describe('attachmentKey', () => {
	it('names one picture by one key, and another picture by another', async () => {
		const key = await attachmentKey(PNG);
		expect(key).toBeDefined();
		expect(await attachmentKey(PNG.slice())).toBe(key);
		const changed = PNG.slice();
		changed[changed.length - 1] ^= 1;
		expect(await attachmentKey(changed)).not.toBe(key);
	});

	it('mints a key the engine takes, its extension the bytes’ own format', async () => {
		const png = await attachmentKey(PNG);
		const jpeg = await attachmentKey(JPEG);
		for (const key of [png, jpeg]) expect(core.isAttachmentKey(key!)).toBe(true);
		expect(png).toMatch(/\.png$/);
		expect(jpeg).toMatch(/\.jpg$/);
	});

	it('mints none for bytes no render draws', async () => {
		expect(await attachmentKey(new TextEncoder().encode('GIF89a'))).toBeUndefined();
	});
});
