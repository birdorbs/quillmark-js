/**
 * The app's document link (`client/doclink.ts`), in Node: the compressor, base64 and the
 * fragment's parsing are the platform's, so what a browser does with a link is what runs here,
 * with `window` stood in by an address.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	decode,
	digest,
	encode,
	linkedId,
	linkedName,
	linkedPayload,
	linkTo
} from '../client/doclink.js';

/** Non-ASCII on purpose: the payload is UTF-8 bytes, and `btoa` takes Latin-1 alone. */
const STORED = JSON.stringify({ quill: 'memo@1.0.0', body: 'Héllo — wörld' });

/**
 * `STORED` as a link sent today carries it. Links outlive releases in mail and chat, so a
 * change that stops this decoding breaks every link already sent; a new encoding takes a new
 * format version and keeps reading this one.
 */
const SENT = '1.q1YqLM3MyVGyUspNzc13MNQz0DNQ0lFKyk-pVLJS8ji8MicnX-FRwxSF8sPbinJSlGoB';

/** The page at `href`, as far as the link reads and writes it. */
function at(href: string): void {
	vi.stubGlobal('window', { location: new URL(href) });
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('a document link', () => {
	it('carries the stored JSON there and back', async () => {
		expect(await decode(await encode(STORED))).toBe(STORED);
	});

	it('refuses one that unpacks past what a tab should hold', async () => {
		const bomb = await encode('0'.repeat(64 * 1024 * 1024));
		await expect(decode(bomb)).rejects.toThrow(/over/);
	});

	it('carries it in a fragment that survives a URL', async () => {
		at('https://example.test/app/?quill=memo#doc=stale');
		const link = await linkTo(STORED, '  Q3 memo & notes = draft  ');
		at(link);
		const payload = linkedPayload();
		expect(payload).toBeDefined();
		expect(await decode(payload!)).toBe(STORED);
		expect(linkedName()).toBe('Q3 memo & notes = draft');
		expect(new URL(link).search, 'the query is kept, the old fragment replaced').toBe(
			'?quill=memo'
		);
	});

	it('names nothing where the sender named nothing', async () => {
		at('https://example.test/app/');
		at(await linkTo(STORED, '   '));
		expect(linkedName()).toBeUndefined();
	});

	it('finds no document in an address that carries none', () => {
		at('https://example.test/app/?quill=memo');
		expect(linkedPayload()).toBeUndefined();
		at('https://example.test/app/#name=memo');
		expect(linkedPayload()).toBeUndefined();
	});
});

describe('the format version', () => {
	it('still opens a link sent under it', async () => {
		expect(await decode(SENT)).toBe(STORED);
	});

	it('leads every link encoded today', async () => {
		const version = SENT.slice(0, SENT.indexOf('.') + 1);
		expect((await encode(STORED)).startsWith(version)).toBe(true);
	});

	it('refuses a version it does not know, rather than guessing at its body', async () => {
		const body = SENT.slice(SENT.indexOf('.'));
		await expect(decode(`9${body}`)).rejects.toThrow();
		await expect(decode(body.slice(1))).rejects.toThrow();
	});
});

describe('a bad link', () => {
	const body = SENT.slice(SENT.indexOf('.') + 1);
	const version = SENT.slice(0, SENT.indexOf('.'));

	it.each([
		['is not base64url', `${version}.!!not*base64`],
		['is not deflate', `${version}.${btoa('plain text').replace(/=+$/, '')}`],
		['was cut short in transit', `${version}.${body.slice(0, body.length / 2)}`],
		['carries nothing', `${version}.`]
	])('throws where its body %s', async (_, payload) => {
		await expect(decode(payload)).rejects.toThrow();
	});
});

describe('a link with a wrong character', () => {
	const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

	/** What the page opens from `fragment`, or undefined where it opens nothing. */
	async function opens(fragment: string, checked: boolean): Promise<string | undefined> {
		at(`https://example.test/app/${fragment}`);
		return decode(linkedPayload() ?? '', checked ? linkedId() : undefined).catch(() => undefined);
	}

	it('opens the document that was sent or none, where unchecked it can open another', async () => {
		at('https://example.test/app/');
		const { hash } = new URL(await linkTo(STORED));
		expect(await opens(hash, true)).toBe(STORED);
		const unchecked = new Set<string | undefined>();
		const checked = new Set<string | undefined>();
		for (let i = 1; i < hash.length; i++) {
			const typos = [...ALPHABET].filter((c) => c !== hash[i]);
			// Changed, dropped, and typed twice.
			for (const typed of [...typos, '', hash[i]! + hash[i]!]) {
				const typo = hash.slice(0, i) + typed + hash.slice(i + 1);
				unchecked.add(await opens(typo, false));
				checked.add(await opens(typo, true));
			}
		}
		expect(unchecked.size).toBeGreaterThan(2);
		expect([...checked].filter((stored) => stored !== undefined && stored !== STORED)).toEqual([]);
	}, 60_000);

	it('opens one that carries no digest, as links already sent do', async () => {
		at(`https://example.test/app/#doc=${SENT}`);
		expect(linkedId()).toBeUndefined();
		expect(await decode(linkedPayload()!, linkedId())).toBe(STORED);
	});
});

describe('the digest a kept copy remembers its link by', () => {
	it('is the same for the same link, so the link finds the copy again', async () => {
		const once = await encode(STORED);
		const again = await encode(STORED);
		expect(again).toBe(once);
		expect(digest(again)).toBe(digest(once));
	});

	it("is the document's, whatever name the link gives it", async () => {
		at('https://example.test/app/');
		at(await linkTo(STORED, 'Mine'));
		const named = linkedPayload()!;
		at(await linkTo(STORED));
		expect(digest(linkedPayload()!)).toBe(digest(named));
	});

	it('tells apart documents a character apart', async () => {
		const other = await encode(STORED.replace('Héllo', 'Hello'));
		expect(digest(other)).not.toBe(digest(await encode(STORED)));
		expect(digest(`${SENT}a`)).not.toBe(digest(SENT));
		expect(digest(`${SENT.slice(0, -1)}C`)).not.toBe(digest(SENT));
	});
});
