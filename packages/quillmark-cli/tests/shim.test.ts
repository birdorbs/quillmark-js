import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const run = (bin: string, args: string[]) =>
	spawnSync(process.execPath, [fileURLToPath(new URL(bin, import.meta.url)), ...args], {
		encoding: 'utf8'
	});

const SHIM = '../bin/quillmark-cli.js';
const TOOL = '../../cli/dist/bin/quillmark.js';

describe('quillmark-cli', () => {
	it('prints what quillmark prints, and exits as it exits', () => {
		const shim = run(SHIM, ['--version']);
		const tool = run(TOOL, ['--version']);
		expect(shim.stdout).toBe(tool.stdout);
		expect(shim.status).toBe(tool.status);
	});

	it('names quillmark on stderr', () => {
		expect(run(SHIM, ['--version']).stderr).toMatch(/quillmark/);
	});

	it('adds nothing to stderr under --json', () => {
		const args = ['render', '--json', 'no-such-target'];
		expect(run(SHIM, args).stderr).toBe(run(TOOL, args).stderr);
	});
});
