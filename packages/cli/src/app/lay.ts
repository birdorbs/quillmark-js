/**
 * The app's files: the client at the root with its `index.html` stamped, the theme beside it as
 * `app.css`, and the packed quills at `quiver/`, which is where the client looks
 * (`document.baseURI`). `build` lays them all into a directory; `serve` lays the
 * page into a work directory served over the client (INVARIANTS §"The deploy layout").
 */

import { existsSync, statSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import {
	build as packQuills,
	buildQuill,
	fromBuiltDir,
	fromDir,
	isDraft
} from '@quillmark/quiver/node';
import { CLIENT, inQuill, followed, within } from '../quill/paths.js';
import { misplacedIn, noQuillIn } from '../quill/target.js';
import type { ReportDiagnostic } from '../report.js';
import { APP_CSS, type Link } from './config.js';
import { message } from '../check.js';
import { MARK, assertClearable, mark } from './out.js';

/** What a site is built from: a directory holding `quills/`, one quill, its directory or its
 *  `.quill` file, or a quiver `pack` already built, which `serve` takes as it is. */
export type Source =
	| { kind: 'quills'; root: string }
	| { kind: 'quill'; path: string }
	| { kind: 'built'; root: string };

/** Pack `source` into `out` as a built quiver: every quill in a `quills/` folder, drafts only
 *  where asked, or the one quill whatever its version. */
export async function pack(source: Source, out: string, drafts: boolean): Promise<void> {
	if (source.kind === 'quills') await packQuills(source.root, out, { drafts });
	else if (source.kind === 'quill') await buildQuill(source.path, out);
	else
		await cp(source.root, out, {
			recursive: true,
			filter: (from) => resolve(from) !== join(resolve(source.root), MARK)
		});
}

/**
 * The drafts `verb` leaves out of the `quills/` folder at `root`, as refs: none where `drafts`
 * packs them. A folder that would pack no quill is refused, naming the drafts it holds and
 * `--drafts`, then `alternative` where the verb has another way to take them, since a deploy
 * of no quill is a blank page.
 */
export async function draftsLeftOut(
	root: string,
	verb: string,
	drafts: boolean,
	alternative = ''
): Promise<string[]> {
	const quiver = await fromDir(root);
	const versions = quiver
		.quillNames()
		.flatMap((name) => quiver.versionsOf(name).map((version) => ({ name, version })));
	const left = drafts
		? []
		: versions
				.filter(({ version }) => isDraft(version))
				.map(({ name, version }) => `${name}@${version}`);
	if (versions.length > left.length) return left;
	const from = join(root, 'quills');
	if (left.length === 0)
		throw new Error(`there are no quills to ${verb} from ${from}: ${noQuillIn(root, root)}`);
	const them =
		left.length === 1
			? `the one version there is a draft, below 0.1.0, which ${verb} leaves out. Pass --drafts to ${verb} it`
			: `the ${left.length} versions there are drafts, below 0.1.0, which ${verb} leaves out. Pass --drafts to ${verb} them`;
	throw new Error(`there are no quills to ${verb} from ${from}: ${them}${alternative}.`);
}

/** The warning that `verb` left the drafts `refs` out beside the quills it packed. Plain, not
 *  the engine's diagnostic, since `build` and `pack` load no wasm to format one. */
export const draftsNote = (verb: string, refs: string[]): ReportDiagnostic => ({
	severity: 'warning',
	code: `${verb}::drafts_left_out`,
	message: `${verb} left out ${refs.length === 1 ? 'a draft' : `${refs.length} drafts`}, below 0.1.0: ${refs.join(', ')}`,
	hint: `Pass --drafts to ${verb} ${refs.length === 1 ? 'it' : 'them'}.`
});

/** The warnings about files at `root` no verb reads: a `Quill.yaml` in `quills/` short of its
 *  version directory, and a `Quiver.yaml` from an earlier release. */
export function unreadNotes(verb: string, root: string, cwd: string): ReportDiagnostic[] {
	const misplaced = misplacedIn(root, cwd).map(({ file, to }): ReportDiagnostic => ({
		severity: 'warning',
		code: `${verb}::quill_skipped`,
		message: `${file} is skipped: it belongs in ${to}`
	}));
	const file = join(root, 'Quiver.yaml');
	if (!existsSync(file)) return misplaced;
	return [
		...misplaced,
		{
			severity: 'warning',
			code: `${verb}::quiver_yaml_unread`,
			message: `${relative(cwd, file) || 'Quiver.yaml'} is no longer read`,
			hint: 'A directory holding quills/ needs no other file: delete Quiver.yaml.'
		}
	];
}

/** A warning as `build`, `pack` and `serve` print it on stderr. */
export const printedNote = (note: ReportDiagnostic): string =>
	`warning: ${note.message}${note.hint === undefined ? '' : `. ${note.hint}`}`;

/** The directory a source is: a `quills/` folder's root, a quill's directory, or the file. */
export const rootOf = (source: Source): string =>
	source.kind === 'quill' ? source.path : source.root;

/** Whether `source` is a quill's directory, which packs everything inside it. */
export const isQuillDir = (source: Source): boolean =>
	source.kind === 'quill' && statSync(source.path).isDirectory();

/** What the laid page carries of the app: the site's name and description, stamped into its
 *  head, whether the author's controls show, and the theme laid beside it as `app.css`. */
export interface Page {
	name: string;
	/** Whether `app.yaml` gave the name. Only a given name reaches the page's head; the
	 *  directory's stands in as the tab's title alone. */
	named: boolean;
	description?: string;
	authorControls: boolean;
	/** Whether the page keeps the documents a visitor edits, in their browser. */
	save: boolean;
	/** The links `web.links` gives the head, in the file's order. */
	links: Link[];
	/** The Markdown file each quill named here opens on, as `web.examples` gives it. */
	examples?: Record<string, string>;
	/** The theme's text, already checked; empty for none. */
	theme: string;
	/** What the picker calls each quill where the author's controls are off, by name: the
	 *  newest version's `document.label` and description. Read from the packed quills when the
	 *  page is laid. */
	labels?: Record<string, Label>;
	/** The Markdown `examples` names, by quill, read and checked when the page is laid. */
	documents?: Record<string, string>;
}

/** A quill as the public app names it: the document's own label, and the sentence beside it. */
export interface Label {
	title?: string;
	description?: string;
}

/** Each quill's newest title and description in the built quiver at `dir`, by name, where it
 *  has either. */
async function labelsOf(dir: string): Promise<Record<string, Label>> {
	const quiver = await fromBuiltDir(dir);
	const labels: Record<string, Label> = {};
	for (const name of quiver.quillNames()) {
		// A quill that does not load is the catalog's to refuse, by its own diagnostics.
		const quill = await quiver
			.getQuill(`${name}@${quiver.versionsOf(name)[0]}`)
			.catch(() => undefined);
		const title = quill?.schema.document.label?.trim();
		const description = quill?.metadata.description?.trim();
		if (title || description)
			labels[name] = { ...(title ? { title } : {}), ...(description ? { description } : {}) };
	}
	return labels;
}

/** The Markdown each of `files` holds, by quill. One that does not fit the newest version of its
 *  quill in the built quiver at `dir` is refused, since the page would open on the quill's own
 *  example without a word. */
async function documentsOf(
	files: Record<string, string>,
	dir: string
): Promise<Record<string, string>> {
	const quiver = await fromBuiltDir(dir);
	const documents: Record<string, string> = {};
	for (const [name, file] of Object.entries(files)) {
		if (!quiver.quillNames().includes(name))
			throw new Error(`web.examples names ${name}, and no quill ${name} is served here`);
		const quill = await quiver.getQuill(`${name}@${quiver.versionsOf(name)[0]}`);
		const text = await readFile(file, 'utf8');
		let refused: string | undefined;
		try {
			const doc = quill.parse(text);
			refused = [...doc.warnings, ...quill.validate(doc)][0]?.message;
			doc.free();
		} catch (err) {
			refused = message(err);
		}
		if (refused !== undefined)
			throw new Error(`web.examples: ${file} does not fit the quill ${name}: ${refused}`);
		documents[name] = text;
	}
	return documents;
}

/** `page` with what it takes from the built quiver at `quiver`, which the author's page goes
 *  without: an author judges the quill's own name and example. */
export async function filled(page: Page, quiver: string): Promise<Page> {
	if (page.authorControls) return page;
	return {
		...page,
		labels: await labelsOf(quiver),
		documents: await documentsOf(page.examples ?? {}, quiver)
	};
}

const attr = (text: string): string =>
	text
		.replaceAll('&', '&amp;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;');

/**
 * The client's `index.html` with `page` stamped in: the title, the description and link-preview tags, data
 * attributes on `<html>` the client reads at boot, and `sheet` last in the head so the theme
 * orders after the bundle's own sheet: a link to `app.css` unless given the theme inline. No
 * script is written.
 */
export function stamp(
	html: string,
	page: Page,
	sheet = `<link rel="stylesheet" href="./${APP_CSS}" />`
): string {
	const open = /<html\b[^>]*>/i.exec(html);
	if (open === null || !/<\/head>/i.test(html) || !/<title>[\s\S]*?<\/title>/i.test(html))
		throw new Error("the client's index.html has no <html>, <head> or <title> to stamp");
	const data = [
		...(page.named ? [`data-qm-name="${attr(page.name)}"`] : []),
		...(page.description === undefined ? [] : [`data-qm-description="${attr(page.description)}"`]),
		`data-qm-author="${page.authorControls ? 'on' : 'off'}"`,
		...(page.save ? [] : ['data-qm-save="off"']),
		...(page.links.length === 0 ? [] : [`data-qm-links="${attr(JSON.stringify(page.links))}"`]),
		...(page.labels === undefined || Object.keys(page.labels).length === 0
			? []
			: [`data-qm-labels="${attr(JSON.stringify(page.labels))}"`]),
		...(page.documents === undefined || Object.keys(page.documents).length === 0
			? []
			: [`data-qm-examples="${attr(JSON.stringify(page.documents))}"`])
	].join(' ');
	return html
		.replace(open[0], () => `${open[0].slice(0, -1)} ${data}>`)
		.replace(/<title>[\s\S]*?<\/title>/i, () =>
			[
				`<title>${attr(page.name)}</title>`,
				`<meta property="og:title" content="${attr(page.name)}" />`,
				...(page.description === undefined
					? []
					: [
							`<meta name="description" content="${attr(page.description)}" />`,
							`<meta property="og:description" content="${attr(page.description)}" />`
						])
			].join('\n\t\t')
		)
		.replace(/<\/head>/i, () => `\t${sheet}\n\t</head>`);
}

/** The `index.html` stamped with `page`, already `filled`, and the `app.css` written into `dir`,
 *  from the client at `client`. */
export async function layPage(dir: string, page: Page, client = CLIENT): Promise<void> {
	const html = await readFile(join(client, 'index.html'), 'utf8');
	await writeFile(join(dir, 'index.html'), stamp(html, page));
	await writeFile(join(dir, APP_CSS), page.theme);
}

interface LayOptions {
	source: Source;
	/** The deploy's root: cleared before it is written, where `assertClearable` allows. */
	out: string;
	/** Pack the draft space too. */
	drafts?: boolean;
	/** Clear an out holding files quillmark did not write. */
	emptyOutDir?: boolean;
	page: Page;
	/** Defaults to the client quillmark ships; the suite passes a stub. */
	client?: string;
}

/**
 * The out is cleared before it is written, so an out that is or contains the source or the
 * working directory is refused, links followed. An out nested inside a `quills/` folder's root,
 * like `dist/`, is allowed; one at or under `quills/` itself is the source, and one inside a
 * quill's directory is not, since everything there but `out/` is the quill and the next pack
 * would carry the site inside it (INVARIANTS §"A build or a pack lands outside a quill").
 */
export function assertSafeOut(source: Source, out: string, verb: 'build' | 'pack' = 'build'): void {
	const at = followed(out);
	const root = followed(rootOf(source));
	const held = source.kind === 'quills' && within(followed(join(root, 'quills')), at);
	const what =
		held || within(at, root)
			? 'the source'
			: within(at, followed(process.cwd()))
				? 'the working directory'
				: undefined;
	const link = at === resolve(out) ? '' : ` ("${at}")`;
	if (what !== undefined)
		throw new Error(
			`Refusing to ${verb} into "${out}": a ${verb} clears its output, and this one ${held ? 'is inside' : 'holds'} ${what}${link}. Point -o at a directory the deploy owns.`
		);
	if (isQuillDir(source) && inQuill(root, at))
		throw new Error(
			`Refusing to build into "${out}": it is inside the quill at "${root}", which would carry the site in its next pack. Point -o outside the quill, or into its out/.`
		);
}

/** A client carrying a `quiver/` or an `app.css` of its own would shadow the laid one at the
 *  same URL. */
export function assertClient(dist: string): void {
	if (!existsSync(join(dist, 'index.html')))
		throw new Error(`No client at ${dist}: quillmark carries one beside its bin`);
	for (const laid of ['quiver', APP_CSS])
		if (existsSync(join(dist, laid)))
			throw new Error(
				`${join(dist, laid)} exists: a client carries none, and it would shadow the deploy's`
			);
}

/** A directory of this run's own beside `out`, on its filesystem, for the caller to delete. */
export async function besideOut(out: string): Promise<string> {
	await mkdir(dirname(out), { recursive: true });
	return mkdtemp(`${out}.build-`);
}

/** Returns the deploy's root, resolved. */
export async function layOut({
	source,
	out,
	drafts = false,
	emptyOutDir = false,
	page,
	client = CLIENT
}: LayOptions): Promise<string> {
	assertSafeOut(source, out);
	assertClient(client);
	await assertClearable(out, 'build', emptyOutDir);
	const at = resolve(out);
	// Packed beside the out and moved in after the clear, so a source the packer refuses or an
	// example that does not fit leaves the last deploy standing.
	const beside = await besideOut(at);
	const packed = join(beside, 'quiver');
	try {
		await pack(source, packed, drafts);
		const whole = await filled(page, packed);
		await rm(at, { recursive: true, force: true });
		await mkdir(at, { recursive: true });
		await cp(client, at, { recursive: true });
		await layPage(at, whole, client);
		await rename(packed, join(at, 'quiver'));
		await mark(at, 'build');
	} finally {
		await rm(beside, { recursive: true, force: true });
	}
	return at;
}
