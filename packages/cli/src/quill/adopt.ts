/**
 * `adopt`: a quill around a Typst project, or around a Typst Universe template's example, and
 * the top-up of one already adopted (INVARIANTS §"Where a quill comes from"). The project is
 * kept as written; what it reaches beyond itself is laid inside it: each `@preview` package
 * under `packages/`, and each of the Typst CLI's own families it sets text in, out of
 * `@quillmark/fonts`, under `assets/fonts/`. A PDF form becomes an acroform quill that fills
 * the form's own fields, converted by the skill's `form-quill.mjs`.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import type { Diagnostic } from '@quillmark/wasm';
import { texGyreFonts, typstFonts } from '@quillmark/fonts/node';
import { readQuillTree } from '@quillmark/quiver/node';
import { within } from './paths.js';
import { Usage, typstMain } from './target.js';
import { NAMESPACE, Universe, type Fetch, type Listed } from './universe.js';

type Files = Map<string, Uint8Array>;

export interface Adopted {
	/** `plate` is a Typst quill's alone. */
	quill: { name: string; version: string; path: string; plate?: string };
	/** The project's main file, the PDF form, or the Universe package as `@preview/name:version`. */
	source: string;
	/** Each package vendored, in the order it was reached. */
	packages: { spec: string; license?: string }[];
	/** Each of the Typst CLI's families carried into `assets/fonts/`. */
	fonts: string[];
	warnings: Diagnostic[];
	/** What a PDF form became, where the source is one. */
	form?: Converted;
	/** Each file written, relative to the working directory. */
	files: string[];
	/** What to run or do next. */
	next: string;
}

/** A PDF form as `form-quill.mjs` reads it, less the files it writes. */
export interface Converted {
	/** A form with fillable fields, or a pure XFA form, whose background is drawn from its layout. */
	kind: 'acroform' | 'xfa';
	pages: number;
	/** How many fields of each schema type. */
	fields: Record<string, number>;
	/** The boxes `Form.yaml` places, one per widget a field fills. */
	boxes: number;
	signatures: number;
	/** What was substituted or not carried over, a line each. */
	notes: string[];
}

export interface AdoptOptions {
	/** A main `.typ` file, a PDF form, a directory holding `Quill.yaml`, or `@preview/name`
	 *  with an optional `:version`. Without one, the nearest `Quill.yaml` at or above `cwd`. */
	source?: string;
	/** Where the quill is laid. Without one a local project is adopted where it stands, and a
	 *  Universe template or a PDF form is laid in a new directory named after the quill, as
	 *  `typst init` does. */
	out?: string;
	name?: string;
	cwd: string;
	fetch?: Fetch;
}

/** The first released version, as `init` writes, so every verb serves and builds the quill. */
const VERSION = '0.1.0';
const FONTS = 'assets/fonts';
const PACKAGES = 'packages';
/** The package a render generates from a document's data; `typstWorkspace` returns it. */
const HELPER = '@local/quillmark-helper';

/** The converter a PDF form goes through, beside the skill's PDF scripts, whose readers and
 *  installed packages it shares (`pdf-modules.mjs`). */
const FORM_QUILL = new URL('../../skill/scripts/form-quill.mjs', import.meta.url);

const UNIVERSE_SPEC = /^@([a-z0-9-]+)\/([a-z0-9][a-z0-9-]*)(?::(\d+\.\d+\.\d+))?$/;
const IMPORTED = /"@([a-z0-9-]+)\/([a-z0-9][a-z0-9-]*):(\d+\.\d+\.\d+)"/g;
const UNKNOWN_FAMILY = 'unknown font family: ';
const ESCAPES_ROOT = 'would escape the project root';

/** `name` as a quill name: lowercase ASCII, digits and `_`, opening with a letter. */
export function snakeCase(name: string): string {
	const out = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '');
	return /^[a-z]/.test(out) ? out : `project_${out}`.replace(/_+$/, '');
}

async function writeTree(root: string, files: Files): Promise<void> {
	for (const [path, bytes] of files) {
		const at = join(root, path);
		await mkdir(dirname(at), { recursive: true });
		await writeFile(at, bytes);
	}
}

/** `manifest` with `namespace` under `[package]`: a vendored manifest names none, and loads
 *  as `@local`, where its importers name `@preview`. */
function withNamespace(manifest: string, namespace: string): string {
	const out: string[] = [];
	let inPackage = false;
	let placed = false;
	for (const line of manifest.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed.startsWith('[')) inPackage = trimmed === '[package]';
		else if (inPackage && /^namespace\s*=/.test(trimmed)) continue;
		out.push(line);
		if (trimmed === '[package]' && !placed) {
			out.push(`namespace = "${namespace}"`);
			placed = true;
		}
	}
	return out.join('\n');
}

const yaml = (value: string): string => JSON.stringify(value);

function quillYaml(name: string, plate: string, listed: Listed | undefined): string {
	const quill = [
		`name: ${yaml(name)}`,
		`version: ${VERSION}`,
		'backend: typst',
		`description: ${yaml(listed?.description ?? `Adopted from the Typst project ${plate}.`)}`
	];
	if (listed !== undefined) {
		const authors = (listed.authors ?? []).map((author) =>
			author.replace(/\s*<[^>]*>/g, '').trim()
		);
		if (authors.length > 0) quill.push(`author: ${yaml(authors.join(', '))}`);
		if (listed.license !== undefined) quill.push(`license: ${yaml(listed.license)}`);
		const home = [listed.homepage, listed.repository].find((url) => /^https?:\/\//.test(url ?? ''));
		quill.push(`homepage: ${yaml(home ?? `https://typst.app/universe/package/${listed.name}`)}`);
	}
	return [
		'quill:',
		...quill.map((line) => `  ${line}`),
		'',
		'typst:',
		`  plate_file: ${yaml(plate)}`,
		'',
		'schema:',
		'  main:',
		'    description: The plate renders the project as it is; no field fills it yet.',
		''
	].join('\n');
}

/** `dir` where it holds `Quill.yaml`. */
function quillDirectory(dir: string): string | undefined {
	return existsSync(join(dir, 'Quill.yaml')) ? dir : undefined;
}

/** The nearest directory at or above `from` holding `Quill.yaml`. */
function enclosingQuill(from: string): string | undefined {
	for (let dir = from; ; dir = dirname(dir)) {
		if (quillDirectory(dir) !== undefined) return dir;
		if (dirname(dir) === dir) return undefined;
	}
}

/** The name and plate an existing `Quill.yaml` declares, read as a render reads them. */
async function declared(project: Files): Promise<{ name: string; plate: string }> {
	const { init, Engine, typstWorkspace } = await import('@quillmark/wasm');
	const { Quill } = await init();
	const quill = Quill.fromTree(project);
	const doc = quill.seedDocument();
	try {
		if (quill.backendId !== 'typst')
			throw new Error(
				`the quill's backend is ${quill.backendId}, and adopt tops up a Typst quill alone`
			);
		const { plateFile } = await typstWorkspace(new Engine(), quill, doc);
		return { name: quill.metadata.name, plate: plateFile };
	} finally {
		doc.free();
		quill.free();
	}
}

/** Where `out` may be laid: nowhere that holds anything. */
async function assertEmpty(out: string): Promise<void> {
	if (!existsSync(out)) return;
	if (!(await stat(out)).isDirectory()) throw new Error(`${out} is a file; name a directory`);
	if ((await readdir(out)).length > 0)
		throw new Error(`${out} is not empty; name an empty or new directory`);
}

/** The quill name `name` asks for, else one made from `fallback`. */
function quillNameOf(name: string | undefined, fallback: string): string {
	const quillName = name ?? snakeCase(fallback);
	if (!/^[a-z][a-z0-9_]*$/.test(quillName))
		throw new Error(`a quill's name is snake_case, and "${quillName}" is not`);
	return quillName;
}

/** A PDF form as an acroform quill, rendered once before anything is written. */
async function adoptForm(
	source: string,
	{ out, name, cwd }: Omit<AdoptOptions, 'source' | 'fetch'>
): Promise<Adopted> {
	const at = resolve(cwd, source);
	if (!existsSync(at) || !(await stat(at)).isFile())
		throw new Usage(`${source} is not a file: name the PDF form to make a quill of`);
	const quillName = quillNameOf(name, basename(at).replace(/\.pdf$/i, ''));
	const target = resolve(cwd, out ?? quillName);
	await assertEmpty(target);
	const said = relative(cwd, at).split(sep).join('/') || basename(at);

	const { formQuill } = (await import(FORM_QUILL.href)) as {
		formQuill: (
			source: string,
			quill: { name: string; version: string }
		) => Promise<Converted & { files: Files }>;
	};
	const { files, ...form } = await formQuill(at, { name: quillName, version: VERSION });

	const { init, Engine, isQuillmarkError } = await import('@quillmark/wasm');
	const { Quill, formatDiagnostic } = await init();
	const warnings: Diagnostic[] = [];
	const quill = Quill.fromTree(files);
	const doc = quill.seedDocument();
	try {
		const result = await new Engine().render(quill, doc, { format: 'pdf' });
		warnings.push(...quill.warnings, ...result.warnings);
	} catch (err) {
		if (!isQuillmarkError(err)) throw err;
		throw new Error(
			`${said} does not convert to a quill that renders, and nothing was written\n${err.diagnostics.map((d) => formatDiagnostic(d)).join('\n')}`
		);
	} finally {
		doc.free();
		quill.free();
	}

	await writeTree(target, files);
	const path = relative(cwd, target) || '.';
	const inQuiver = path.split(sep).join('/') === `quills/${quillName}/${VERSION}`;
	const shown = /^[\w./-]+$/.test(path) ? path : JSON.stringify(path);
	return {
		quill: { name: quillName, version: VERSION, path },
		source: said,
		packages: [],
		fonts: [],
		warnings,
		form,
		files: [...files.keys()].map((file) => relative(cwd, join(target, file)).split(sep).join('/')),
		next: [
			'npx quillmark render',
			inQuiver ? quillName : shown === '.' ? [] : shown,
			`-o ${quillName}-example.pdf`
		]
			.flat()
			.join(' ')
	};
}

export async function adopt({ source, out, name, cwd, fetch }: AdoptOptions): Promise<Adopted> {
	if (source !== undefined && /\.pdf$/i.test(source)) return adoptForm(source, { out, name, cwd });
	const universe = new Universe(fetch);
	const fetched = new Map<string, { listed: Listed; files: Files }>();
	const obtain = async (packageName: string, version?: string) => {
		const listed = await universe.find(packageName, version);
		const spec = `@${NAMESPACE}/${listed.name}:${listed.version}`;
		let got = fetched.get(spec);
		if (got === undefined)
			fetched.set(spec, (got = { listed, files: await universe.files(listed) }));
		return { spec, ...got };
	};

	/** The project as it stands, and what adopt lays in it. */
	let project: Files;
	const laid: Files = new Map();
	let plate: string;
	let target: string;
	let template: Listed | undefined;
	let said: string;
	let named: string;
	/** What to do where the plate reads a file above the quill, for a project on disk. */
	let escaped: string | undefined;
	/** The quill's own name and plate, where the project already holds a `Quill.yaml`. */
	let adopted: { name: string; plate: string } | undefined;

	const spec = source === undefined ? null : UNIVERSE_SPEC.exec(source);
	if (spec !== null) {
		if (spec[1] !== NAMESPACE)
			throw new Error(`${source} is not on Typst Universe, which serves @${NAMESPACE} alone`);
		const got = await obtain(spec[2]!, spec[3]);
		if (got.listed.template === undefined)
			throw new Error(
				`${got.spec} is a library, with no template to adopt: write a main.typ that imports it, and adopt that`
			);
		const dir = got.listed.template.path.replace(/^\.?\/+|\/+$/g, '');
		const under = dir === '' || dir === '.' ? '' : `${dir}/`;
		project = new Map(
			[...got.files]
				.filter(([path]) => path.startsWith(under))
				.map(([path, bytes]) => [path.slice(under.length), bytes])
		);
		plate = got.listed.template.entrypoint;
		if (!project.has(plate))
			throw new Error(
				`${got.spec} names ${under}${plate} as its template, and carries no such file`
			);
		out ??= name ?? snakeCase(got.listed.name);
		target = resolve(cwd, out);
		await assertEmpty(target);
		template = got.listed;
		said = got.spec;
		named = got.listed.name;
	} else {
		const at = resolve(cwd, source ?? '.');
		const held = source === undefined ? enclosingQuill(at) : quillDirectory(at);
		const root = held ?? dirname(at);
		if (held === undefined && source === undefined) {
			const main = typstMain(at);
			throw new Usage(
				main !== undefined
					? `adopt takes the project's main file: \`npx quillmark adopt ${main}\` makes this project a quill`
					: `no Quill.yaml here or above: name the project's main .typ file, or @${NAMESPACE}/<name>`
			);
		}
		if (held === undefined && (!existsSync(at) || !(await stat(at)).isFile()))
			throw new Usage(
				`${source} is not a file: name the project's main .typ file, or @${NAMESPACE}/<name>`
			);
		if (held === undefined && !/\.typ$/i.test(at))
			throw new Usage(
				`${source} is not a Typst file or a PDF: adopt takes the project's main .typ file, or a PDF form`
			);
		const main = relative(cwd, at) || basename(at);
		project = await readQuillTree(
			root,
			existsSync(join(root, 'Quill.yaml'))
				? {}
				: {
						over: (path, why) =>
							new Usage(
								`${path} is ${why}. Everything in ${relative(cwd, root) || '.'} becomes the quill: move ${path} out of it and run \`npx quillmark adopt ${main}\` again`
							)
					}
		);
		if (project.has('Quill.yaml')) {
			adopted = await declared(project);
			if (held === undefined && relative(root, at).split(sep).join('/') !== adopted.plate)
				throw new Error(
					`${relative(cwd, join(root, 'Quill.yaml')) || 'Quill.yaml'} names ${adopted.plate} as the plate, not ${source}: run adopt with no file to top the quill up`
				);
			if (name !== undefined && name !== adopted.name)
				throw new Usage(
					`the quill is named "${adopted.name}" by its Quill.yaml, which adopt leaves as it is: rename it there`
				);
			plate = adopted.plate;
		} else {
			if (existsSync(join(root, PACKAGES)))
				throw new Error(
					`${relative(cwd, root) || '.'} holds ${PACKAGES}/ and no Quill.yaml, and adopt writes into ${PACKAGES}/: move it aside, or write the Quill.yaml yourself and run adopt again`
				);
			plate = basename(at);
			escaped = `the quill is ${relative(cwd, root) || '.'}, the main file's directory: move ${plate} up to the directory that holds everything it reads, or name a main file there, and adopt that`;
		}
		if (out === undefined) {
			target = root;
		} else {
			target = resolve(cwd, out);
			if (within(root, target))
				throw new Error(`${out} is inside the project, which would copy it into itself`);
			await assertEmpty(target);
		}
		said = relative(cwd, join(root, plate)).split(sep).join('/') || plate;
		named = basename(root);
	}
	const quillName = adopted?.name ?? quillNameOf(name, named);

	if (adopted === undefined)
		laid.set('Quill.yaml', new TextEncoder().encode(quillYaml(quillName, plate, template)));

	const packages: Adopted['packages'] = [];
	const warnings: Diagnostic[] = [];
	const vendored = new Set<string>();
	const decoder = new TextDecoder();
	let unread: Files = project;
	while (unread.size > 0) {
		const reached: Files = new Map();
		for (const [path, bytes] of unread) {
			if (!path.endsWith('.typ')) continue;
			for (const [, namespace, packageName, version] of decoder.decode(bytes).matchAll(IMPORTED)) {
				const wanted = `@${namespace}/${packageName}:${version}`;
				if (vendored.has(wanted)) continue;
				vendored.add(wanted);
				if (`@${namespace}/${packageName}` === HELPER) {
					if (adopted !== undefined) continue;
					throw new Error(
						`${path} imports ${wanted}, which a render generates from a document's data: this is a workspace export, whose quill already exists`
					);
				}
				const dir = `${PACKAGES}/${packageName}-${version}`;
				if (project.has(`${dir}/typst.toml`)) continue;
				if (namespace !== NAMESPACE)
					throw new Error(
						`${path} imports ${wanted}, and Typst Universe serves @${NAMESPACE} alone: lay that package under ${PACKAGES}/ by hand`
					);
				const got = await obtain(packageName!, version);
				for (const [file, contents] of got.files) {
					const text =
						file === 'typst.toml'
							? new TextEncoder().encode(withNamespace(decoder.decode(contents), NAMESPACE))
							: contents;
					laid.set(`${dir}/${file}`, text);
					reached.set(`${dir}/${file}`, text);
				}
				packages.push({ spec: wanted, license: got.listed.license });
				if (got.listed.license === undefined)
					warnings.push({
						severity: 'warning',
						code: 'adopt::license_unknown',
						message: `${wanted} names no licence`,
						hint: 'Find its terms before you share this quill.'
					} as Diagnostic);
			}
		}
		unread = reached;
	}

	const { init, Engine, isQuillmarkError } = await import('@quillmark/wasm');
	const { Quill, formatDiagnostic } = await init();
	const engine = new Engine();
	const tree = new Map([...project, ...laid]);
	/** The pages `tree` renders to, as a digest, and what the render said. */
	const pages = async (files: Files): Promise<{ digest: string; said: Diagnostic[] }> => {
		const quill = Quill.fromTree(files);
		const doc = quill.seedDocument();
		try {
			const result = await engine.render(quill, doc, { format: 'svg' });
			const hash = createHash('sha256');
			for (const artifact of result.artifacts) hash.update(artifact.bytes);
			return { digest: hash.digest('hex'), said: [...quill.warnings, ...result.warnings] };
		} finally {
			doc.free();
			quill.free();
		}
	};

	const carried = new Map<string, Files>();
	const offered = [...(await typstFonts()).families, ...(await texGyreFonts()).families];
	for (const { name: family, files, license } of offered) {
		const own: Files = new Map();
		for (const url of [...files, license]) {
			const path = `${FONTS}/${basename(url.pathname)}`;
			if (!project.has(path)) own.set(path, new Uint8Array(await readFile(url)));
		}
		carried.set(family, own);
	}
	const withFamilies = (families: string[]): Files =>
		new Map([...tree, ...families.flatMap((family) => [...carried.get(family)!])]);

	const every = [...carried.keys()];
	let whole: { digest: string; said: Diagnostic[] };
	try {
		whole = await pages(withFamilies(every));
	} catch (err) {
		if (!isQuillmarkError(err)) throw err;
		const lines = err.diagnostics.map((d) => formatDiagnostic(d));
		if (escaped && err.diagnostics.some((d) => d.message.includes(ESCAPES_ROOT)))
			lines.push(escaped);
		throw new Error(
			`${said} does not render as a quill, and nothing was written\n${lines.join('\n')}`
		);
	}
	const unknown = (said: Diagnostic[]): string =>
		said
			.map((d) => d.message)
			.filter((message) => message.startsWith(UNKNOWN_FAMILY))
			.sort()
			.join('\n');
	// A family is carried when the pages or the families the render misses change without it: the render reports no face it used.
	const fonts: string[] = [];
	for (const family of every) {
		const without = await pages(withFamilies(every.filter((other) => other !== family)));
		if (without.digest !== whole.digest || unknown(without.said) !== unknown(whole.said))
			fonts.push(family);
	}
	for (const family of fonts)
		for (const [path, bytes] of carried.get(family)!) laid.set(path, bytes);

	for (const diagnostic of whole.said) {
		warnings.push(
			diagnostic.message.startsWith(UNKNOWN_FAMILY)
				? {
						...diagnostic,
						hint: `No file supplies this family, so its text sets in another: put the font's files in ${FONTS}/.`
					}
				: diagnostic
		);
	}

	const written = out === undefined ? laid : new Map([...project, ...laid]);
	await writeTree(target, written);

	const path = relative(cwd, target) || '.';
	const inQuiver = path.split(sep).join('/') === `quills/${quillName}/${VERSION}`;
	const shown = /^[\w./-]+$/.test(path) ? path : JSON.stringify(path);
	return {
		quill: { name: quillName, version: VERSION, path, plate },
		source: said,
		packages,
		fonts,
		warnings,
		files: [...written.keys()].map((file) =>
			relative(cwd, join(target, file)).split(sep).join('/')
		),
		next: ['npx quillmark render', inQuiver ? quillName : shown === '.' ? [] : shown, '-f docx']
			.flat()
			.join(' ')
	};
}
