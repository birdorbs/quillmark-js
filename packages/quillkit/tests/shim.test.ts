import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const run = (bin: string, args: string[]) =>
	execFileSync(process.execPath, [new URL(bin, import.meta.url).pathname, ...args], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	});

describe('quillkit', () => {
	it('runs quillmark with the same arguments', () => {
		const cli = JSON.parse(
			readFileSync(new URL('../../cli/package.json', import.meta.url), 'utf8')
		);
		expect(run('../bin/quillkit.js', ['--version']).trim()).toBe(
			run('../../cli/dist/bin/quillmark.js', ['--version']).trim()
		);
		expect(run('../bin/quillkit.js', ['--version'])).toContain(cli.version);
	});
});
