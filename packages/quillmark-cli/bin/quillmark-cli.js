#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// `quillmark` exports nothing, so its bin is found where node resolution would find the package.
const bin = createRequire(import.meta.url)
	.resolve.paths('quillmark')
	.map((dir) => join(dir, 'quillmark', 'dist', 'bin', 'quillmark.js'))
	.find(existsSync);
if (!bin) {
	console.error(
		'quillmark-cli on npm is quillmark, and quillmark is not installed: run npx quillmark'
	);
	process.exit(1);
}
if (!process.argv.includes('--json'))
	console.error('quillmark-cli on npm is quillmark: run npx quillmark');
await import(pathToFileURL(bin).href);
