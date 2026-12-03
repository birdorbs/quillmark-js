// A deploy laid by an unpacked quillmark tarball, as a consumer lays one: the tool's own bin,
// run from `fixtures/`, builds the studio with its drafts, and the deploy root it writes
// holds the studio client (`index.html`) and the quiver (`quiver/quiver.json`), then passes
// `check-style.mjs --built`. A `files` field that stopped shipping the client passes every
// worktree check and fails here. Zero deps; run as `node scripts/check-deploy.mjs <tool-dir>`
// once the tool directory has its `node_modules`, which each caller installs its own way.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const [toolArg] = process.argv.slice(2);
if (!toolArg) {
	console.error('usage: node scripts/check-deploy.mjs <tool-dir>');
	process.exit(2);
}
const tool = resolve(toolArg);
const bin = join(tool, 'dist/bin/quillmark.js');
const studio = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'studio-'));

const fail = (message) => {
	console.error(process.env.GITHUB_ACTIONS ? `::error::${message}` : `✗ ${message}`);
	process.exit(1);
};

const run = (args, cwd) => {
	const { status } = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
	if (status !== 0) process.exit(status ?? 1);
};

if (!existsSync(bin)) fail('the tarball carries no quillmark bin');

run([bin, 'build', '--drafts', '--out', studio], join(ROOT, 'fixtures'));

if (!existsSync(join(studio, 'index.html')))
	fail('the tarball laid no studio client at the deploy root');
if (!existsSync(join(studio, 'quiver/quiver.json')))
	fail('the tarball laid no quiver under the studio deploy');

run([join(ROOT, 'scripts/check-style.mjs'), '--built', studio], ROOT);
