/**
 * The link that carries its document (`client/doclink.ts`), which people hold in mail and chat
 * and the app still opens, in Node: the compressor, base64 and the
 * fragment's parsing are the platform's, so what a browser does with a link is what runs here,
 * with `window` stood in by an address.
 */

import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decode, digest, linkedId, linkedName, linkedPayload } from '../client/doclink.js';

/** Non-ASCII on purpose: the payload is UTF-8 bytes, and `btoa` takes Latin-1 alone. */
const STORED = JSON.stringify({ quill: 'memo@1.0.0', body: 'Héllo — wörld' });

/** `STORED` as a link carries it: a change that stops this decoding breaks every link sent. */
const SENT = '1.q1YqLM3MyVGyUspNzc13MNQz0DNQ0lFKyk-pVLJS8ji8MicnX-FRwxSF8sPbinJSlGoB';

const encode = (stored: string): string => `1.${deflateRawSync(stored).toString('base64url')}`;

/** A link to `STORED`, named `name`. */
function sent(name: string): string {
	const at = new URL('https://example.test/app/?quill=memo');
	at.hash = String(new URLSearchParams({ doc: encode(STORED), id: digest(STORED), name }));
	return at.href;
}

/** The page at `href`, as far as the link reads and writes it. */
function at(href: string): void {
	vi.stubGlobal('window', { location: new URL(href) });
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('a document link', () => {
	it('refuses one that unpacks past what a tab should hold', async () => {
		const bomb = encode('0'.repeat(64 * 1024 * 1024));
		await expect(decode(bomb)).rejects.toThrow(/over/);
	});

	it('carries it in a fragment that survives a URL', async () => {
		at(sent('  Q3 memo & notes = draft  '));
		expect(await decode(linkedPayload()!, linkedId())).toBe(STORED);
		expect(linkedName()).toBe('Q3 memo & notes = draft');
	});
});

describe('the format version', () => {
	it('still opens a link sent under it', async () => {
		expect(await decode(SENT)).toBe(STORED);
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
		['was cut short in transit', `${version}.${body.slice(0, body.length / 2)}`]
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
		const { hash } = new URL(sent('memo'));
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
	});
});
