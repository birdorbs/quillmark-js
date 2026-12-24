/** A new quill's files on disk, as `init --from` and `adopt` lay them. */

import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** A quill's files, by their path from its root. */
export type Files = Map<string, Uint8Array>;

/** Where `out` may be laid: nowhere that holds anything. */
export async function assertEmpty(out: string): Promise<void> {
	if (!existsSync(out)) return;
	if (!(await stat(out)).isDirectory()) throw new Error(`${out} is a file; name a directory`);
	if ((await readdir(out)).length > 0)
		throw new Error(`${out} is not empty; name an empty or new directory`);
}

export async function writeTree(root: string, files: Files): Promise<void> {
	for (const [path, bytes] of files) {
		const at = join(root, path);
		await mkdir(dirname(at), { recursive: true });
		await writeFile(at, bytes);
	}
}
