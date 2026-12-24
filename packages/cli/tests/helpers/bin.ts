/** The built bin, spawned as an author runs it. */

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const BIN = fileURLToPath(new URL('../../dist/bin/quillmark.js', import.meta.url));
if (!existsSync(BIN)) throw new Error(`${BIN} is missing: run \`npm run build\` at the root first`);

const run = promisify(execFile);

/** What a verb that succeeds prints; one that fails rejects. A PDF on stdout survives `latin1`. */
export const quillmark = (
	args: readonly string[],
	cwd: string,
	encoding: BufferEncoding = 'utf8'
) => run(process.execPath, [BIN, ...args], { cwd, encoding, maxBuffer: 1 << 26 });

/** A verb that fails: the message carries stderr, and `code` the exit code. */
export const refused = (
	args: readonly string[],
	cwd: string
): Promise<Error & { stdout: string; code: number }> =>
	quillmark(args, cwd).then(
		() => {
			throw new Error(`quillmark ${args.join(' ')} succeeded`);
		},
		(err) => err
	);

/** The report a verb prints under `--json`. */
export interface Report {
	ok: boolean;
	files: string[];
	diagnostics: { severity: string; code?: string; message: string; path?: string; file?: string }[];
	checked: { what: string; ok: boolean }[];
}

const servers: ChildProcess[] = [];

/** A verb that serves: the front door it prints, the process, and what it has said so far. */
export async function serving(
	args: readonly string[],
	cwd: string,
	env: NodeJS.ProcessEnv = {}
): Promise<{ url: URL; child: ChildProcess; said: () => string }> {
	const child = spawn(process.execPath, [BIN, ...args, '-p', '0'], {
		cwd,
		env: { ...process.env, ...env },
		stdio: ['ignore', 'pipe', 'pipe']
	});
	servers.push(child);
	let out = '';
	const url = await new Promise<URL>((ok, no) => {
		child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
		child.stdout.on('data', (chunk: Buffer) => {
			out += chunk.toString();
			const match = /http:\/\/\S+(?=\s)/.exec(out);
			if (match) ok(new URL(match[0]));
		});
		child.on('exit', (code) => no(new Error(`exited ${code}: ${out}`)));
		child.on('error', no);
	});
	return { url, child, said: () => out };
}

export function stopServers(): void {
	for (const child of servers.splice(0)) child.kill('SIGTERM');
}
