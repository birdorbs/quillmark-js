/**
 * The app as one page that opens from disk: the single-file client's module and sheet inline,
 * the theme after them, and every file the module fetches (the wasm, the fonts and the packed
 * quills) carried inside it as one gzip stream the page's `fetch` answers from
 * (INVARIANTS §"The single file carries its files").
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { CLIENT, SINGLE } from '../quill/paths.js';
import { assertSafeOut, besideOut, labelsOf, pack, stamp, type Page, type Source } from './lay.js';
import { assertClearable, mark } from './out.js';

const gzipped = promisify(gzip);

/** The scheme the single build names each emitted file by (`vite.config.ts`). */
const SCHEME = 'quillmark-file:';

/** Where the packed quills sit among the carried files, as they sit beside a built site. */
const QUIVER = 'quiver/';

/** A font a sheet names by that scheme. */
const SHEET_FONT = /url\(["']?quillmark-file:([^)"']+\.woff2)["']?\)/g;

interface ManifestEntry {
	file: string;
	isEntry?: boolean;
}

/** Every file under `dir`, as `/`-separated paths relative to it. */
async function walk(dir: string): Promise<string[]> {
	const entries = await readdir(dir, { recursive: true, withFileTypes: true });
	return entries
		.filter((e) => e.isFile())
		.map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join('/'))
		.sort();
}

/** `text` safe inside the element `tag` closes: the parser ends a raw-text element at the
 *  first `</tag`, which a `\/` spells the same way in a script's strings and patterns. */
function inline(text: string, tag: 'script' | 'style'): string {
	const close = new RegExp(`</(${tag})`, 'gi');
	const safe = text.replace(close, '<\\/$1');
	// An opener inside a script after a `<!--` keeps the next `</script>` from closing it.
	if (tag === 'script' && /<script/i.test(safe))
		throw new Error(
			'the single-file client spells "<script" in its module, which no page can carry inline'
		);
	return safe;
}

const attr = (text: string): string => text.replaceAll('&', '&amp;').replaceAll("'", '&#39;');

/** The page, from the single-file client at `client` and the built quiver at `quiver`. A file
 *  the single build shares with the served client, by its content-hashed name, is read from
 *  `shared`'s `assets/`. */
export async function singlePage(
	page: Page,
	quiver: string,
	client = SINGLE,
	shared = CLIENT
): Promise<string> {
	const manifestPath = join(client, '.vite', 'manifest.json');
	if (!existsSync(join(client, 'index.html')) || !existsSync(manifestPath))
		throw new Error(`No single-file client at ${client}: quillmark carries one beside its bin`);
	const manifest = Object.values(
		JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, ManifestEntry>
	);
	const entry = manifest.find((m) => m.isEntry === true);
	if (entry === undefined) throw new Error(`${manifestPath} names no entry`);
	const sheets = manifest.filter((m) => m.file.endsWith('.css')).map((m) => m.file);
	const assets = [
		...new Set(manifest.map((m) => m.file).filter((f) => f !== entry.file && !sheets.includes(f)))
	].sort();

	let html = await readFile(join(client, 'index.html'), 'utf8');
	for (const [file, tag] of [
		[entry.file, /<script\b[^>]*\bsrc="([^"]*)"[^>]*><\/script>\s*/g],
		...sheets.map((s) => [s, /<link\b[^>]*\bhref="([^"]*)"[^>]*>\s*/g] as const)
	] as const) {
		const before = html;
		html = html.replace(tag, (whole, at: string) => (at === `${SCHEME}${file}` ? '' : whole));
		if (html === before)
			throw new Error(`the single-file client's index.html does not load ${file}`);
	}

	const from = (file: string) =>
		existsSync(join(client, file)) ? join(client, file) : join(shared, 'assets', file);

	// A sheet's `url()` never passes the page's `fetch`, so what a sheet names it holds itself.
	let css = (await Promise.all(sheets.map((s) => readFile(join(client, s), 'utf8')))).join('\n');
	const named = new Set([...css.matchAll(SHEET_FONT)].map((m) => m[1]!));
	const held = new Map(
		await Promise.all([...named].map(async (f) => [f, await readFile(from(f), 'base64')] as const))
	);
	css = css.replace(SHEET_FONT, (_, f: string) => `url(data:font/woff2;base64,${held.get(f)})`);

	const labelled = page.authorControls ? page : { ...page, labels: await labelsOf(quiver) };
	const read = async (path: string, at: string): Promise<[string, Buffer]> => [
		path,
		await readFile(at)
	];
	const files = await Promise.all([
		...assets.filter((f) => !named.has(f)).map((f) => read(f, from(f))),
		...(await walk(quiver)).map((f) => read(`${QUIVER}${f}`, join(quiver, f)))
	]);
	const packed = await gzipped(Buffer.concat(files.map(([, bytes]) => bytes)), { level: 9 });
	const index = JSON.stringify(files.map(([path, bytes]) => [path, bytes.length]));

	const js = await readFile(join(client, entry.file), 'utf8');
	const head = [
		`<style>${inline(css, 'style')}</style>`,
		`<style>${inline(labelled.theme, 'style')}</style>`,
		`<script id="quillmark-files" type="application/octet-stream" data-index='${attr(index)}'>${packed.toString('base64')}</script>`,
		`<script type="module">${inline(js, 'script')}</script>`
	].join('\n\t\t');
	return stamp(html, labelled, head);
}

interface LayFileOptions {
	source: Source;
	/** The directory the page is written into: cleared before it is written, where
	 *  `assertClearable` allows. */
	out: string;
	drafts?: boolean;
	emptyOutDir?: boolean;
	page: Page;
	/** Defaults to the single-file client quillmark ships. */
	client?: string;
}

/** The app as one `index.html` in `out`, nothing beside it but the mark. Returns the page's
 *  path. */
export async function layFile({
	source,
	out,
	drafts = false,
	emptyOutDir = false,
	page,
	client = SINGLE
}: LayFileOptions): Promise<string> {
	assertSafeOut(source, out);
	await assertClearable(out, 'build', emptyOutDir);
	const at = resolve(out);
	// Packed and written beside the out before the clear, as `layOut` does, so a source the
	// packer refuses leaves the last build standing.
	const beside = await besideOut(at);
	try {
		const packed = join(beside, 'quiver');
		await pack(source, packed, drafts);
		const html = await singlePage(page, packed, client);
		await rm(at, { recursive: true, force: true });
		await mkdir(at, { recursive: true });
		await writeFile(join(at, 'index.html'), html);
		await mark(at, 'build');
	} finally {
		await rm(beside, { recursive: true, force: true });
	}
	return join(at, 'index.html');
}
