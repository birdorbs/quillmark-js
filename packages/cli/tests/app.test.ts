/**
 * `app.yaml` and `app.css`: what a deployer may say, and what is refused before anything is
 * served. A key the file takes and gets wrong is the failure that matters here, since a
 * misspelled limit read as absent would run as the default without a word.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AppError, defaultLimits, readApp, siteName } from '../src/app/config.js';
import { DIALS, ThemeError, checkTheme } from '../src/app/theme.js';
import { isLoopback, originPolicy } from '../src/serve/policy.js';
import { scratch } from './helpers/collection.js';

const temp = scratch('quillmark-app-');
afterEach(() => temp.cleanup());

async function appWith(yaml: string, files: Record<string, string> = {}): Promise<string> {
	const dir = await temp.dir();
	await writeFile(join(dir, 'app.yaml'), yaml);
	for (const [name, text] of Object.entries(files)) await writeFile(join(dir, name), text);
	return dir;
}

describe('app.yaml', () => {
	it('is optional, and every key has a default', async () => {
		const dir = await temp.dir();
		const app = await readApp(dir);
		expect(app.file).toBeUndefined();
		expect(app.web).toEqual({
			enabled: true,
			theme: undefined,
			authorControls: false,
			documents: true,
			links: []
		});
		expect(app.api).toEqual({ enabled: true, corsOrigins: [] });
		expect(app.limits).toEqual(defaultLimits());
		expect(siteName(app, join(dir, 'forms'))).toEqual({ name: 'forms' });
	});

	it('reads every key, with paths from its own directory', async () => {
		const dir = await appWith(
			[
				'name: Office forms',
				'description: The forms the office fills in.',
				'quills: ./collection',
				'drafts: true',
				'listen: { host: 0.0.0.0, port: 8080 }',
				'allow_hosts: [forms.example.org]',
				'web: { author_controls: true, documents: false, links: { GitHub: "https://github.com/o/r", Docs: "https://o.dev/" } }',
				'api: { cors_origins: ["https://example.org"] }',
				'limits: { workers: 2, max_ppi: 150 }'
			].join('\n'),
			{ 'app.css': ':root { --qm-accent: teal; }' }
		);
		const app = await readApp(await temp.dir(), join(dir, 'app.yaml'));
		expect(app.quills).toBe(join(dir, 'collection'));
		expect(app.drafts).toBe(true);
		expect(app.listen).toEqual({ host: '0.0.0.0', port: 8080 });
		expect(app.allowHosts).toEqual(['forms.example.org']);
		expect(app.web).toEqual({
			enabled: true,
			theme: join(dir, 'app.css'),
			authorControls: true,
			documents: false,
			links: [
				{ label: 'GitHub', href: 'https://github.com/o/r' },
				{ label: 'Docs', href: 'https://o.dev/' }
			]
		});
		expect(app.api.corsOrigins).toEqual(['https://example.org']);
		expect(app.limits).toMatchObject({ workers: 2, queue: 32, max_ppi: 150 });
		expect(siteName(app, dir)).toEqual({
			name: 'Office forms',
			description: 'The forms the office fills in.'
		});
	});

	it('refuses an unknown key, a value of the wrong kind, and a theme that is not there', async () => {
		for (const [yaml, said] of [
			['nmae: forms', /no key nmae/],
			['limits: { worker: 2 }', /no key limits.worker/],
			['listen: { port: http }', /listen.port takes a port number/],
			['drafts: "yes"', /drafts takes true or false/],
			['limits: { workers: 0 }', /limits.workers takes 1 or more/],
			['web: { theme: brand.css }', /web.theme names brand.css/],
			[
				'web: { links: [https://o.dev] }',
				/web.links takes labels, each naming an https:\/\/ address/
			],
			['web: { links: { Docs: "javascript:alert(1)" } }', /web.links takes labels/],
			['web: { links: { Docs: "http://o.dev" } }', /web.links takes labels/],
			['- a list', /holds a list/]
		] as const)
			await expect(readApp(await appWith(yaml)), yaml).rejects.toThrow(said);
		await expect(readApp(await appWith('name: x'), 'nowhere.yaml')).rejects.toThrow(AppError);
	});

	it("refuses an app.yaml or an app.css inside a quill, which the quill's next pack would carry", async () => {
		const quill = await appWith('name: forms', { 'Quill.yaml': 'quill: {}' });
		await expect(readApp(quill)).rejects.toThrow(/inside the quill/);

		const other = await temp.dir();
		await writeFile(join(other, 'Quill.yaml'), 'quill: {}');
		await writeFile(join(other, 'app.css'), ':root {}');
		await expect(readApp(other)).rejects.toThrow(/inside the quill/);
	});
});

describe('app.css', () => {
	it('takes the dials on :root, inside @media too, with comments', () => {
		expect(() =>
			checkTheme(
				[
					'/* the office palette */',
					':root { --qm-accent: #0b7285; --qm-font: ui-serif, Georgia, serif; color-scheme: light dark; }',
					'@media (prefers-color-scheme: dark) {',
					'  :root { --qm-bg: #111; --qm-fg: #eee; }',
					'}'
				].join('\n')
			)
		).not.toThrow();
		expect(() => checkTheme(DIALS.map((d) => `:root { ${d}: 1px; }`).join('\n'))).not.toThrow();
		expect(() => checkTheme('')).not.toThrow();
	});

	it('refuses a selector, another property, a fetch or an at-rule, by its line', () => {
		for (const [css, said] of [
			[':root {}\nbody { color: red; }', /app.css:2: a theme holds :root rules/],
			[':root { --st-panel: 40rem; }', /--st-panel is not a theme dial/],
			[':root { color: red; }', /color is not a theme dial/],
			[':root {\n  --qm-bg: url(https://x.test/a.png);\n}', /app.css:2: --qm-bg's value fetches/],
			[':root { --qm-font: \\75rl(x); }', /fetches/],
			['@import "x.css";', /@import is not allowed/],
			['@font-face { font-family: x; }', /@font-face is not allowed/],
			['@media screen { body {} }', /a theme holds :root rules/],
			[':root { --qm-bg: red', /not closed/]
		] as const)
			expect(() => checkTheme(css), css).toThrow(said);
		expect(() => checkTheme('p {}', 'brand.css')).toThrow(ThemeError);
		expect(() => checkTheme('p {}', 'brand.css')).toThrow(/^brand.css:1:/);
	});
});

describe('the address serve binds', () => {
	it('is loopback only for the machine itself', () => {
		for (const host of ['127.0.0.1', '127.1.2.3', 'localhost', '::1', '[::1]'])
			expect(isLoopback(host), host).toBe(true);
		for (const host of ['0.0.0.0', '::', '192.168.1.4', 'forms.example.org'])
			expect(isLoopback(host), host).toBe(false);
	});
});

describe('who may call the API', () => {
	it('lets through no origin and its own, adds CORS for listed ones, and refuses the rest', () => {
		const verdict = originPolicy(['https://forms.example.org/']);
		expect(verdict(undefined, 'localhost:4175')).toEqual({ headers: {} });
		expect(verdict('http://localhost:4175', 'localhost:4175')).toEqual({ headers: {} });
		expect(verdict('https://forms.example.org', 'api.example.org')).toMatchObject({
			headers: { 'access-control-allow-origin': 'https://forms.example.org', vary: 'Origin' }
		});
		expect(verdict('https://evil.example', 'api.example.org')).toEqual({
			refused: 'https://evil.example'
		});
		expect(originPolicy(['*'])('https://any.example', 'x')).toMatchObject({
			headers: { 'access-control-allow-origin': '*' }
		});
	});
});
