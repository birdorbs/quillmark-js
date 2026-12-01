/** A `.tar.gz` read into memory: what a Typst Universe package is served as. */

import { gunzipSync } from 'node:zlib';

const BLOCK = 512;

function text(block: Uint8Array, at: number, length: number): string {
	const field = block.subarray(at, at + length);
	const end = field.indexOf(0);
	return new TextDecoder().decode(end === -1 ? field : field.subarray(0, end));
}

/** A pax extended header's `path`, which replaces the name of the entry after it. */
function paxPath(body: Uint8Array): string | undefined {
	const records = new TextDecoder().decode(body);
	let path: string | undefined;
	for (let at = 0; at < records.length;) {
		const space = records.indexOf(' ', at);
		const length = Number(records.slice(at, space));
		if (space === -1 || !Number.isInteger(length) || length <= 0) break;
		const record = records.slice(space + 1, at + length - 1);
		if (record.startsWith('path=')) path = record.slice('path='.length);
		at += length;
	}
	return path;
}

/**
 * Each regular file in the archive, by its path. An archive is another party's bytes, so a
 * path that is absolute or climbs out of the root is refused; links and devices are skipped.
 */
export function untar(gz: Uint8Array): Map<string, Uint8Array> {
	const tar = gunzipSync(gz);
	const files = new Map<string, Uint8Array>();
	let long: string | undefined;
	for (let at = 0; at + BLOCK <= tar.length;) {
		const header = tar.subarray(at, at + BLOCK);
		if (header.every((byte) => byte === 0)) break;
		const size = parseInt(text(header, 124, 12).trim() || '0', 8);
		const kind = String.fromCharCode(header[156]!);
		const body = tar.subarray(at + BLOCK, at + BLOCK + size);
		at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;

		if (kind === 'x') long = paxPath(body) ?? long;
		else if (kind === 'L') long = text(body, 0, body.length);
		if (kind === 'x' || kind === 'g' || kind === 'L') continue;

		const prefix = text(header, 345, 155);
		const named = long ?? (prefix === '' ? '' : `${prefix}/`) + text(header, 0, 100);
		long = undefined;
		if (kind !== '0' && kind !== '\0') continue;

		const parts = named.split('/').filter((part) => part !== '' && part !== '.');
		if (named.startsWith('/') || parts.includes('..') || parts.some((p) => p.includes('\\')))
			throw new Error(`the archive names a file outside itself: ${named}`);
		files.set(parts.join('/'), body.slice());
	}
	return files;
}
