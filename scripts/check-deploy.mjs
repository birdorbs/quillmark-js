// A deploy laid by an unpacked quillmark tarball, as a consumer lays one: the tool's own bin,
// run from `fixtures/`, builds the app with its drafts, and the deploy root it writes
// holds the client (`index.html`) and the quiver (`quiver/quiver.json`), then passes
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
const site = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'site-'));

const fail = (message) => {
	console.error(process.env.GITHUB_ACTIONS ? `::error::${message}` : `✗ ${message}`);
	process.exit(1);
};

const run = (args, cwd) => {
	const { status } = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
	if (status !== 0) process.exit(status ?? 1);
};

if (!existsSync(bin)) fail('the tarball carries no quillmark bin');

run([bin, 'build', '--drafts', '--out', site], join(ROOT, 'fixtures'));

if (!existsSync(join(site, 'index.html'))) fail('the tarball laid no client at the deploy root');
if (!existsSync(join(site, 'quiver/quiver.json')))
	fail('the tarball laid no quiver under the deploy');

run([join(ROOT, 'scripts/check-style.mjs'), '--built', site], ROOT);
