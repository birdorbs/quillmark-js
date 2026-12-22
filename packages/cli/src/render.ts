/**
 * `render`, in the grammar the native `qmcli render` shares (INVARIANTS §"The shared
 * grammar"): one quill's example, blank form or a markdown document, rendered through the
 * engine and font suite `check` renders through. `-o` is a file whose extension picks the
 * format; `-o -` is stdout.
 */

import { existsSync } from 'node:fs';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Diagnostic, Document, Quill } from '@quillmark/wasm';
import type { OutputFormat } from '@quillmark/wasm';
import { loadSuite, texGyreFonts, typstFonts } from '@quillmark/fonts/node';
import { unique } from './report.js';
import { Usage, type QuillAt } from './quill/target.js';
import { OUT } from './quill/paths.js';

const FORMATS: readonly OutputFormat[] = ['pdf', 'svg', 'png', 'docx'];
/** The formats that render one file a page. */
const PAGED: readonly OutputFormat[] = ['svg', 'png'];

export interface RenderRequest {
	quill: QuillAt;
	/** The markdown document, absolute; absent for the quill's own. */
	document?: string;
	blank: boolean;
	/** A file, `-` for stdout, or absent to derive one. */
	out?: string;
	format?: string;
	fonts: string[];
	today?: string;
	ppi?: number;
	title?: string;
	/** The directory an image's `src` names a file in, from `cwd`; absent for the document's. */
	attachments?: string;
	cwd: string;
}

export interface Rendered {
	/** The files written, in page order; empty under `-o -`. */
	files: string[];
	/** The files beside them that read as pages of this render and are not. */
	others: string[];
	/** The bytes, when they go to stdout. */
	stdout?: Uint8Array;
	diagnostics: Diagnostic[];
	/** What was rendered: `example`, `blank` or the document's path. */
	what: string;
}

/** Thrown with the diagnostics a failed render drew, warnings beside the errors; its
 *  message names what failed as the author knows it. */
export class RenderFailed extends Error {
	constructor(
		readonly what: string,
		readonly diagnostics: Diagnostic[],
		said = `${what} does not render`
	) {
		super(said);
	}
}

/** Whether the quill declares nothing a document fills, so its empty document and its
 *  blank form are one page: the plate as it stands, as every adopted project starts. */
export function fieldless(quill: Quill): boolean {
	const { main, ...kinds } = quill.schema;
	return Object.keys(kinds).length === 0 && Object.keys(main.fields).length === 0 && !main.body;
}

/** The plate file of the quill at `at`, a path from `cwd` for a directory, else the `.quill`
 *  file's; undefined where the quill is no Typst quill or names no plate. */
export async function plateOf(quill: Quill, at: string, cwd: string): Promise<string | undefined> {
	if (quill.backendId !== 'typst') return undefined;
	const { init, Engine, typstWorkspace } = await import('@quillmark/wasm');
	await init();
	const doc = quill.emptyDocument();
	try {
		const { plateFile } = await typstWorkspace(new Engine(), quill, doc);
		const dir = existsSync(at) && (await stat(at)).isDirectory();
		return relative(cwd, dir ? join(at, plateFile) : at) || plateFile;
	} catch {
		return undefined;
	} finally {
		doc.free();
	}
}

/** `d` with a location inside the quill directory at `quill` named from `cwd`, the path an
 *  author opens from where they ran the verb. A location in a package, a generated file or a
 *  `.quill` file is left as the engine gave it. */
export function located(d: Diagnostic, quill: string, cwd: string): Diagnostic {
	const file = d.location?.file;
	if (file === undefined || file.startsWith('@') || isAbsolute(file)) return d;
	const at = join(quill, file);
	if (!existsSync(at)) return d;
	return { ...d, location: { ...d.location!, file: relative(cwd, at) || file } } as Diagnostic;
}

const isFormat = (word: string): word is OutputFormat =>
	(FORMATS as readonly string[]).includes(word);

/** An `-o` extension naming a format states it a second time: it supplies an omitted `-f`
 *  and must agree with a given one. Any other `-o` needs `-f`, and is written as given. */
export function formatOf(flag: string | undefined, out: string | undefined): OutputFormat {
	if (flag !== undefined && !isFormat(flag))
		throw new Usage(`-f takes one of ${FORMATS.join(', ')}, got "${flag}"`);
	const ext = out === undefined || out === '-' ? '' : extname(out).slice(1).toLowerCase();
	const named = isFormat(ext) ? ext : undefined;
	if (flag !== undefined && named !== undefined && flag !== named)
		throw new Usage(
			`-f ${flag} disagrees with -o ${out}, which names ${named}; drop -f to write ${named}, or give -o a .${flag} extension`
		);
	if (flag === undefined && ext === 'doc' && out !== undefined)
		throw new Usage(
			`quillmark writes pdf, docx, png and svg, and ${out} is none of them: for Word, give -o ${out}x`
		);
	if (flag === undefined && named === undefined && out !== undefined && out !== '-')
		throw new Usage(
			`-o ${out} names no format: give it a .pdf, .docx, .png or .svg extension, or pass -f`
		);
	return flag ?? named ?? 'pdf';
}

/** `path` with `-<page>` after its stem: `out.svg` at page 2 is `out-2.svg`. */
export function pagePath(path: string, page: number): string {
	const ext = extname(path);
	return join(dirname(path), `${basename(path, ext)}-${page}${ext}`);
}

export async function render(req: RenderRequest): Promise<Rendered> {
	if (req.out !== undefined && req.out !== '-') {
		const at = resolve(req.cwd, req.out);
		if (existsSync(at) && (await stat(at)).isDirectory())
			throw new Usage(
				`-o names a file, and ${req.out} is a directory: give -o ${join(req.out, `<name>.${req.format !== undefined && isFormat(req.format) ? req.format : 'pdf'}`)}`
			);
	}
	const format = formatOf(req.format, req.out);
	const { init, Engine, isQuillmarkError } = await import('@quillmark/wasm');
	await init();
	const quill = await req.quill.load();
	const { doc, what } = await documentOf(quill, req);
	const said: Diagnostic[] = [...quill.warnings, ...doc.warnings];
	let artifacts: { bytes: Uint8Array }[];
	const read = [req.quill.locate(), ...req.fonts.map((f) => resolve(req.cwd, f))];
	if (req.document !== undefined) read.push(req.document);
	try {
		const own = await Promise.all(
			req.fonts.map(async (f) => new Uint8Array(await readFile(resolve(req.cwd, f))))
		);
		const engine = new Engine({ fonts: [...own, ...(await loadSuite())] });
		const options = {
			format,
			...(req.ppi === undefined ? {} : { ppi: req.ppi }),
			...(req.title === undefined ? {} : { title: req.title })
		};
		const images = imagesDir(req);
		const attachments =
			images === undefined ? undefined : await readAttachments(images, quill.references(doc));
		if (images !== undefined)
			for (const key of attachments?.keys() ?? []) read.push(join(images, key));
		const result = await engine.render(quill, doc, options, req.today, attachments);
		artifacts = result.artifacts;
		said.push(...result.warnings.map((d) => attachmentHint(d, images, req.cwd)));
	} catch (err) {
		if (!isQuillmarkError(err)) throw err;
		const plate =
			req.document === undefined && fieldless(quill)
				? await plateOf(quill, req.quill.locate(), req.cwd)
				: undefined;
		throw new RenderFailed(
			what,
			await withAdoptHints(unique([...said, ...err.diagnostics]), req.quill.locate(), req.cwd),
			plate === undefined ? `${shown(quill, what)} does not render` : `${plate} does not compile`
		);
	} finally {
		doc.free();
	}
	const diagnostics = await withAdoptHints(unique(said), req.quill.locate(), req.cwd);
	if (artifacts.length === 0) throw new Error(`${shown(quill, what)} rendered no pages`);

	if (req.out === '-') {
		if (artifacts.length > 1)
			throw new Usage(
				`${format} renders ${artifacts.length} pages, one file each, and -o - carries one; give -o a file to write the pages`
			);
		return { files: [], others: [], stdout: artifacts[0]!.bytes, diagnostics, what };
	}
	const out =
		req.out !== undefined
			? resolve(req.cwd, req.out)
			: await intoOut(
					req.document !== undefined
						? join(
								dirname(req.document),
								`${basename(req.document, extname(req.document))}.${format}`
							)
						: resolve(req.cwd, `${quill.metadata.name}.${format}`),
					req.quill.locate()
				);
	const files = artifacts.length === 1 ? [out] : artifacts.map((_, i) => pagePath(out, i + 1));
	await refuseSources(files, read, req.cwd);
	await mkdir(dirname(out), { recursive: true });
	await Promise.all(files.map((file, i) => writeFile(file, artifacts[i]!.bytes)));
	const others = PAGED.includes(format) ? await otherPages(out, artifacts.length) : [];
	const shownFrom = (paths: string[]) => paths.map((f) => relative(req.cwd, f) || f);
	return { files: shownFrom(files), others: shownFrom(others), diagnostics, what };
}

/** Where an image's `src` is read: `--attachments`, else the named document's directory. */
function imagesDir(req: RenderRequest): string | undefined {
	if (req.attachments !== undefined) return resolve(req.cwd, req.attachments);
	return req.document === undefined ? undefined : dirname(req.document);
}

/** The bytes under each key, a relative path, that names a file inside `dir` through any link. A
 *  key reaching out of `dir` reads nothing. */
export async function readAttachments(
	dir: string,
	keys: readonly string[]
): Promise<Map<string, Uint8Array>> {
	let root: string;
	try {
		root = await realpath(dir);
		if (!(await stat(root)).isDirectory()) throw new Error();
	} catch {
		throw new Usage(`--attachments ${dir} is not a directory`);
	}
	const read = new Map<string, Uint8Array>();
	for (const key of keys) {
		try {
			const at = await realpath(join(root, key));
			if (!at.startsWith(root + sep) || !(await stat(at)).isFile()) continue;
			read.set(key, new Uint8Array(await readFile(at)));
		} catch {
			continue;
		}
	}
	return read;
}

/** `d` with the hint saying where an image was looked for, when it reports one the render was
 *  handed no bytes for. */
function attachmentHint(d: Diagnostic, dir: string | undefined, cwd: string): Diagnostic {
	if (d.code !== 'image::missing') return d;
	return {
		...d,
		hint:
			dir === undefined
				? 'an image is read only beside a named document, or in the directory --attachments names.'
				: `an image's src is read as the file at that relative path inside ${relative(cwd, dir) || '.'}. --attachments names another directory.`
	};
}

const PACKAGE_NOT_FOUND = 'typst::package_not_found';
const UNKNOWN_FAMILY = 'unknown font family: ';

/**
 * `diagnostics` with a hint naming what fixes a package or font the quill directory at `quill`
 * lacks: `adopt` fetches a `@preview` package and carries a family `@quillmark/fonts` lays,
 * and any other family's files go in `assets/fonts/`. Render itself fetches nothing. A `.quill`
 * file is no directory adopt tops up, and its diagnostics keep the engine's hints.
 */
export async function withAdoptHints(
	diagnostics: Diagnostic[],
	quill: string,
	cwd: string
): Promise<Diagnostic[]> {
	if (!existsSync(quill) || !(await stat(quill)).isDirectory()) return diagnostics;
	const path = relative(cwd, quill).split(sep).join('/');
	const shown = /^[\w./-]+$/.test(path) ? path : JSON.stringify(path);
	const adopt = ['npx quillmark adopt', ...(path === '' ? [] : [shown])].join(' ');
	const fonts = `${path === '' ? '' : `${path}/`}assets/fonts/`;
	let carried: Set<string> | undefined;
	const carries = async (family: string): Promise<boolean> => {
		carried ??= new Set(
			[...(await typstFonts()).families, ...(await texGyreFonts()).families].map(({ name }) =>
				name.toLowerCase()
			)
		);
		return carried.has(family.toLowerCase());
	};
	return Promise.all(
		diagnostics.map(async (d) => {
			const spec = d.args?.package;
			if (d.code === PACKAGE_NOT_FOUND && typeof spec === 'string' && spec.startsWith('@preview/'))
				return { ...d, hint: `${adopt} fetches the packages it imports` };
			if (d.message.startsWith(UNKNOWN_FAMILY)) {
				const family = d.message.slice(UNKNOWN_FAMILY.length);
				return {
					...d,
					hint: (await carries(family))
						? `${adopt} carries it into ${fonts}`
						: `adopt carries no font of this family: put its files in ${fonts}`
				};
			}
			return d;
		})
	);
}

/** The files that read as pages of a render of `pages` to `out` and are not: the unnumbered
 *  `out` beside numbered pages, and the numbered run above `pages`, stopping at the first
 *  number that is not a file. An earlier render left them, or they are the author's own. */
async function otherPages(out: string, pages: number): Promise<string[]> {
	const found = pages > 1 && (await isFile(out)) ? [out] : [];
	for (let n = pages > 1 ? pages + 1 : 1; await isFile(pagePath(out, n)); n++)
		found.push(pagePath(out, n));
	return found;
}

const isFile = async (path: string): Promise<boolean> =>
	existsSync(path) && (await stat(path)).isFile();

/** Refuses `files` where one is a file at `read`, through any link. */
async function refuseSources(files: string[], read: string[], cwd: string): Promise<void> {
	const real = async (path: string) => (existsSync(path) ? await realpath(path) : undefined);
	const sources = new Set(await Promise.all(read.map(real)));
	for (const file of files) {
		const at = await real(file);
		if (at !== undefined && sources.has(at))
			throw new Usage(
				`the output ${relative(cwd, file) || file} is a file this render reads: name another with -o`
			);
	}
}

/** `out` moved into the quill's `out/` when it would land inside the quill, so a render nobody
 *  pointed with `-o` is never part of the quill. */
async function intoOut(out: string, quill: string): Promise<string> {
	if (!(await stat(quill)).isDirectory()) return out;
	const [dir, root] = await Promise.all([realpath(dirname(out)), realpath(quill)]);
	return dir === root || dir.startsWith(root + sep) ? join(root, OUT, basename(out)) : out;
}

/** What was rendered, as its author names it: the document's path, or the quill's example
 *  or blank form. */
const shown = (quill: Quill, what: string): string =>
	what === 'example'
		? `${quill.metadata.name}'s example`
		: what === 'blank'
			? `${quill.metadata.name}'s blank form`
			: what;

/** The document asked for: a file, the blank form under `--blank`, else the example where
 *  the quill declares one and the blank form where it does not. */
async function documentOf(
	quill: Quill,
	req: RenderRequest
): Promise<{ doc: Document; what: string }> {
	if (req.document !== undefined)
		return {
			doc: quill.parse(await readFile(req.document, 'utf8')),
			what: relative(req.cwd, req.document) || req.document
		};
	if (!req.blank) {
		const example = quill.exampleDocument();
		if (example) return { doc: example, what: 'example' };
	}
	return { doc: quill.seedDocument(), what: 'blank' };
}
