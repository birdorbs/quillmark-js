/**
 * The app target's inputs, read: what `App.yaml` may say, which quills the app opens, and
 * what `app.css` reaches for. The layout they land in is `deploy.test.ts`'s. The `strings:`
 * keys are read off the built `dist/strings.json`, so the suite needs `dist/`.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromDir, isDraft } from '@quillmark/quiver/node';
import { APP_YAML, PROMISED, appRefs, prepareApp, readAppYaml, scanCss } from '../src/app-files.js';
import { SETTABLE } from '../src/paths.js';
import { englishTables, settable, type Settable } from '../settable.js';
import { scratch } from './helpers/collection.js';

const THEMING = fileURLToPath(new URL('../../svelte/THEMING.md', import.meta.url));

const KEYS = JSON.parse(readFileSync(SETTABLE, 'utf8')) as Settable;
const PLAIN = KEYS.editor.plain[0]!;
const VALUED = KEYS.editor.valued[0]!;

const temp = scratch('quillkit-app-');
afterEach(() => temp.cleanup());

async function withAppYaml(text: string): Promise<string> {
	const at = await temp.dir();
	await writeFile(join(at, APP_YAML), text);
	return at;
}

describe('App.yaml', () => {
	it('is optional', async () => {
		expect(readAppYaml(await temp.dir())).toBeUndefined();
	});

	it('reads what the app is', async () => {
		const at = await withAppYaml('title: Memos\ndescription: Fill it in.\n');
		expect(readAppYaml(at)).toEqual({ title: 'Memos', description: 'Fill it in.' });
	});

	it('refuses a key it does not know, which is how a look would creep in', async () => {
		for (const key of ['theme', 'quills', 'icon'])
			await expect(withAppYaml(`${key}: x\n`).then(readAppYaml), key).rejects.toThrow(
				new RegExp(`unknown key "${key}"`)
			);
	});

	it('refuses a value of the wrong shape', async () => {
		for (const text of ['title: [a]\n', "title: ''\n", 'description: 1\n'])
			await expect(withAppYaml(text).then(readAppYaml), text).rejects.toThrow(/App\.yaml/);
	});

	it('reads the language and the wording, each group partial', async () => {
		const at = await withAppYaml(
			`lang: fr-ca\nstrings:\n  app:\n    downloadPdf: Télécharger\n  editor:\n    ${PLAIN}: Mot\n`
		);
		expect(readAppYaml(at)).toEqual({
			lang: 'fr-CA',
			strings: { app: { downloadPdf: 'Télécharger' }, editor: { [PLAIN]: 'Mot' } }
		});
	});

	it('refuses a language that is no BCP 47 tag', async () => {
		for (const text of ['lang: fr_FR_x\n', "lang: ''\n", 'lang: [fr]\n'])
			await expect(withAppYaml(text).then(readAppYaml), text).rejects.toThrow(
				/"lang" is a BCP 47 language tag/
			);
	});

	it('refuses wording it does not know, naming the key', async () => {
		const refused: [string, RegExp][] = [
			['strings: [a]\n', /"strings" is a mapping/],
			['strings:\n  footer:\n    x: y\n', /unknown group "strings\.footer"/],
			['strings:\n  editor: text\n', /"strings\.editor" is a mapping/],
			[
				`strings:\n  editor:\n    ${PLAIN}x: y\n`,
				new RegExp(`unknown key "strings\\.editor\\.${PLAIN}x"`)
			],
			[
				`strings:\n  preview:\n    ${PLAIN}: y\n`,
				new RegExp(`unknown key "strings\\.preview\\.${PLAIN}"`)
			],
			[
				`strings:\n  editor:\n    ${PLAIN}: 3\n`,
				new RegExp(`"strings\\.editor\\.${PLAIN}" is a string`)
			],
			[
				`strings:\n  editor:\n    ${PLAIN}: ''\n`,
				new RegExp(`"strings\\.editor\\.${PLAIN}" is a string`)
			]
		];
		for (const [text, said] of refused)
			await expect(withAppYaml(text).then(readAppYaml), text).rejects.toThrow(said);
	});

	it('refuses a key that inserts a value, which only a custom shell sets', async () => {
		await expect(
			withAppYaml(`strings:\n  editor:\n    ${VALUED}: x\n`).then(readAppYaml)
		).rejects.toThrow(
			new RegExp(
				`"strings\\.editor\\.${VALUED}" takes a value, so it is set only from a custom shell`
			)
		);
	});

	it('resolves into app.json', async () => {
		const root = await temp.collection();
		await writeFile(
			join(root, APP_YAML),
			`lang: fr\nstrings:\n  app:\n    downloadPdf: Télécharger\n  preview:\n    noPages: Rien\n`
		);
		const { app } = await prepareApp(root, await fromDir(root), true);
		expect(app.lang).toBe('fr');
		expect(app.strings).toEqual({
			app: { downloadPdf: 'Télécharger' },
			preview: { noPages: 'Rien' }
		});
	});

	it('resolves a language when App.yaml names none', async () => {
		const root = await temp.collection();
		const { app } = await prepareApp(root, await fromDir(root), true);
		expect(typeof app.lang).toBe('string');
		expect(app.strings).toBeUndefined();
	});
});

describe('the settable strings', () => {
	it('are the keys whose English is text, read off the tables the client compiles in', async () => {
		const tables = await englishTables();
		expect(KEYS).toEqual(settable(tables));
		for (const [group, table] of Object.entries(tables) as [
			keyof Settable,
			Record<string, unknown>
		][]) {
			const plain = Object.keys(table).find((key) => typeof table[key] === 'string');
			const valued = Object.keys(table).find((key) => typeof table[key] === 'function');
			expect(KEYS[group].plain, group).toContain(plain);
			if (valued !== undefined) {
				expect(KEYS[group].plain, group).not.toContain(valued);
				expect(KEYS[group].valued, group).toContain(valued);
			}
		}
	});
});

describe('the quills', () => {
	it('are every quill the quiver holds, at its latest version', async () => {
		const quiver = await fromDir(await temp.collection());

		expect(appRefs(quiver, true)).toEqual(quiver.quillNames().map((name) => quiver.resolve(name)));
	});

	it('admit a draft only under --drafts', async () => {
		const quiver = await fromDir(await temp.collection());
		const draft = quiver
			.quillNames()
			.find((name) => quiver.versionsOf(name).every((v) => isDraft(v)));
		expect(draft, 'the reference quiver holds a quill only in drafts').toBeDefined();

		expect(appRefs(quiver, true)).toContain(quiver.resolve(draft!));
		expect(appRefs(quiver, false)).not.toContain(quiver.resolve(draft!));
	});
});

describe('app.css', () => {
	it('names the files its url()s reach beside it, and no one else’s', () => {
		const { urls, absolute } = scanCss(`
			/* url(commented.woff2) */
			@font-face { src: url("fonts/a.woff2?v=1#x") format('woff2'), url(fonts/b%20c.woff); }
			header { background: url(data:image/png;base64,AAAA), url(https://cdn.example/x.png); }
			.x { mask: url(#m); background-image: url('/root.png'); }
		`);
		expect(urls).toEqual(['fonts/a.woff2', 'fonts/b c.woff']);
		expect(absolute).toEqual(['/root.png']);
	});

	it('flags what it aims at beyond the promise', () => {
		const { stray } = scanCss(`
			.qm-app-header .qm-app-title { color: white }
			[data-qm-card="indorsement"] { border-left: 3px solid }
			.qm-bar, [data-qm-prop='to'] { gap: 0 }
			.mine { content: ".qm-not-a-selector" }
		`);
		expect(stray.sort()).toEqual(['.qm-bar', '[data-qm-prop]']);
	});

	it('is promised nothing THEMING.md does not promise', () => {
		const promised = new Set(
			[...readFileSync(THEMING, 'utf8').matchAll(/`\.(qm-[\w-]+)`/g)].map((m) => m[1])
		);
		for (const name of PROMISED) expect(promised, name).toContain(name);
	});
});
