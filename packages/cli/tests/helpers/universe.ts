/**
 * Typst Universe, in memory: the index and each package's archive, served to `adopt` in place
 * of the network.
 */

import { gzipSync } from 'node:zlib';
import type { Fetch } from '../../src/quill/universe.js';

export interface Package {
	name: string;
	version: string;
	license?: string;
	authors?: string[];
	template?: { path: string; entrypoint: string };
	files: Record<string, string>;
}

/** A ustar archive of `files`, gzipped. */
export function tarball(files: Record<string, string>): Uint8Array {
	const blocks: Buffer[] = [];
	for (const [path, text] of Object.entries(files)) {
		const body = Buffer.from(text);
		const header = Buffer.alloc(512);
		header.write(path, 0, 100);
		header.write('0000644\0', 100);
		header.write(body.length.toString(8).padStart(11, '0') + '\0', 124);
		header.write('        ', 148);
		header.write('0', 156);
		header.write('ustar\0' + '00', 257);
		const sum = header.reduce((total, byte) => total + byte, 0);
		header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
		blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
	}
	blocks.push(Buffer.alloc(1024));
	return gzipSync(Buffer.concat(blocks));
}

/** A fetch that serves `packages` as Typst Universe does, and fails on any other address. */
export function universe(packages: Package[]): Fetch {
	const base = 'https://packages.typst.org/preview/';
	return async (url) => {
		if (url === `${base}index.json`)
			return new TextEncoder().encode(JSON.stringify(packages.map(({ files: _, ...row }) => row)));
		const found = packages.find((p) => url === `${base}${p.name}-${p.version}.tar.gz`);
		if (found === undefined) throw new Error(`${url} is not served`);
		return tarball({
			'typst.toml': `[package]\nname = "${found.name}"\nversion = "${found.version}"\nentrypoint = "lib.typ"\n`,
			...found.files
		});
	};
}
