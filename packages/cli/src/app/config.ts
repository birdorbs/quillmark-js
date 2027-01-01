/**
 * `app.yaml`, the deployer's configuration of an app over quills: its name, what it serves,
 * where it listens and the limits it holds requests to. Only `serve` and `build`
 * read it (INVARIANTS §"The app"). Every key is optional and an unknown one is refused, so a
 * misspelled limit never runs as the default.
 */

import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { QUILL_YAML, Usage } from '../quill/target.js';

export const APP_YAML = 'app.yaml';
export const APP_CSS = 'app.css';

const MIB = 1 << 20;

export interface Limits {
	workers: number;
	queue: number;
	render_timeout_ms: number;
	document_bytes: number;
	attachment_bytes: number;
	request_bytes: number;
	max_ppi: number;
}

/** Requests waiting per worker where `limits.queue` is unset. */
const QUEUE_PER_WORKER = 16;

/** Attachments one request may carry. */
export const MAX_ATTACHMENTS = 32;

/** Jobs a render process takes before it is replaced. */
export const RECYCLE_AFTER = 200;

/** Resident memory past which a render process is replaced after its job, since WASM memory
 *  only grows. */
export const RECYCLE_RSS_MB = 1536;

export interface App {
	/** The `app.yaml` read, or undefined where there is none. */
	file?: string;
	/** The directory relative paths in the file resolve against: the file's, else the working
	 *  directory. */
	dir: string;
	name?: string;
	description?: string;
	/** The target `quills:` names, resolved. */
	quills?: string;
	drafts: boolean;
	listen: { host?: string; port?: number };
	allowHosts: string[];
	web: {
		enabled: boolean;
		theme?: string;
		authorControls: boolean;
		save: boolean;
		links: Link[];
		/** The Markdown file each quill named here opens on, in its own example's place. */
		examples: Record<string, string>;
	};
	api: { enabled: boolean; mcp: boolean; corsOrigins: string[] };
	limits: Limits;
}

/** A link the page's head carries past its verbs, as `web.links` gives it. */
export interface Link {
	label: string;
	href: string;
}

export function defaultLimits(): Limits {
	const workers = Math.min(4, Math.max(1, availableParallelism() - 1));
	return {
		workers,
		queue: workers * QUEUE_PER_WORKER,
		render_timeout_ms: 30_000,
		document_bytes: MIB,
		attachment_bytes: 10 * MIB,
		request_bytes: 25 * MIB,
		max_ppi: 300
	};
}

type Kind = 'string' | 'boolean' | 'port' | 'count' | 'strings' | 'links' | 'files';

/** Every key the file takes, by its path, and what its value must be. */
const KEYS: Record<string, Kind> = {
	name: 'string',
	description: 'string',
	quills: 'string',
	drafts: 'boolean',
	'listen.host': 'string',
	'listen.port': 'port',
	allow_hosts: 'strings',
	'web.enabled': 'boolean',
	'web.theme': 'string',
	'web.author_controls': 'boolean',
	'web.save': 'boolean',
	'web.links': 'links',
	'web.examples': 'files',
	'api.enabled': 'boolean',
	'api.mcp': 'boolean',
	'api.cors_origins': 'strings',
	...Object.fromEntries(Object.keys(defaultLimits()).map((k) => [`limits.${k}`, 'count']))
};

const SECTIONS = new Set(['listen', 'web', 'api', 'limits']);

/** A refusal of the file, naming it and the key. */
export class AppError extends Usage {
	override readonly helps = false;
}

function fits(kind: Kind, value: unknown): boolean {
	switch (kind) {
		case 'string':
			return typeof value === 'string' && value !== '';
		case 'boolean':
			return typeof value === 'boolean';
		case 'port':
			return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 65535;
		case 'count':
			return Number.isInteger(value) && (value as number) >= 0;
		case 'strings':
			return Array.isArray(value) && value.every((v) => typeof v === 'string' && v !== '');
		case 'links':
			return (
				value !== null &&
				typeof value === 'object' &&
				!Array.isArray(value) &&
				Object.entries(value).every(([label, href]) => label !== '' && isAddress(href))
			);
		case 'files':
			return (
				value !== null &&
				typeof value === 'object' &&
				!Array.isArray(value) &&
				Object.values(value).every((path) => typeof path === 'string' && path !== '')
			);
	}
}

/** An `https://` address, or one relative to the page, which opens with `/`, `./` or `../`: a
 *  bare `example.org` is an address short of its scheme, not a path. */
const isAddress = (href: unknown): boolean =>
	isHttps(href) || (typeof href === 'string' && /^\.{0,2}\/(?![/\\])/.test(href));

function isHttps(href: unknown): boolean {
	if (typeof href !== 'string') return false;
	try {
		return new URL(href).protocol === 'https:';
	} catch {
		return false;
	}
}

const WANTS: Record<Kind, string> = {
	string: 'a string',
	boolean: 'true or false',
	port: 'a port number',
	count: 'a whole number, 0 or more',
	strings: 'a list of strings',
	links: 'labels, each naming an https:// address or a relative one, as ../',
	files: 'quill names, each naming a Markdown file'
};

/** The flat `section.key` values of a parsed file, each held to its kind. */
function flatten(file: string, raw: unknown): Map<string, unknown> {
	if (raw === null || raw === undefined) return new Map();
	if (typeof raw !== 'object' || Array.isArray(raw))
		throw new AppError(`${file} holds ${Array.isArray(raw) ? 'a list' : 'a value'}, not keys`);
	const out = new Map<string, unknown>();
	for (const [key, value] of Object.entries(raw)) {
		if (SECTIONS.has(key)) {
			if (value === null || typeof value !== 'object' || Array.isArray(value))
				throw new AppError(`${file}: ${key} holds keys`);
			for (const [inner, v] of Object.entries(value)) out.set(`${key}.${inner}`, v);
		} else out.set(key, value);
	}
	for (const [key, value] of out) {
		const kind = KEYS[key];
		if (kind === undefined) throw new AppError(`${file}: no key ${key}`);
		if (!fits(kind, value)) throw new AppError(`${file}: ${key} takes ${WANTS[kind]}`);
	}
	return out;
}

/** The quill directory `path` sits in, where it sits in one: anything there but `out/` rides in
 *  the quill's next pack. */
function quillAround(path: string): string | undefined {
	let at = dirname(resolve(path));
	for (;;) {
		if (existsSync(join(at, QUILL_YAML))) return at;
		const up = dirname(at);
		if (up === at) return undefined;
		at = up;
	}
}

function refuseInQuill(file: string): void {
	const quill = quillAround(file);
	if (quill !== undefined)
		throw new AppError(
			`${file} is inside the quill at ${quill}, whose next pack would carry it: move the quill under quills/ beside it, or keep the file outside and name it with --config`
		);
}

/**
 * The app configured by `config`, else by `app.yaml` in `cwd` where one is there; no walk up,
 * since the file belongs to whoever runs the app, in the directory they run it from.
 */
export async function readApp(cwd: string, config?: string): Promise<App> {
	const file =
		config !== undefined
			? resolve(cwd, config)
			: existsSync(join(cwd, APP_YAML))
				? join(cwd, APP_YAML)
				: undefined;
	if (config !== undefined && !existsSync(file!)) throw new AppError(`${config} does not exist`);
	const dir = file === undefined ? cwd : dirname(file);
	let values = new Map<string, unknown>();
	if (file !== undefined) {
		refuseInQuill(file);
		let raw: unknown;
		try {
			raw = parseYaml(await readFile(file, 'utf8'));
		} catch (err) {
			throw new AppError(`${file} is not YAML: ${err instanceof Error ? err.message : err}`);
		}
		values = flatten(file, raw);
	}
	const get = <T>(key: string): T | undefined => values.get(key) as T | undefined;

	const said = get<string>('web.theme');
	const theme =
		said !== undefined
			? resolve(dir, said)
			: existsSync(join(dir, APP_CSS)) && statSync(join(dir, APP_CSS)).isFile()
				? join(dir, APP_CSS)
				: undefined;
	if (said !== undefined && !existsSync(theme!))
		throw new AppError(`${file}: web.theme names ${said}, which does not exist`);
	if (theme !== undefined) refuseInQuill(theme);

	const examples: Record<string, string> = {};
	for (const [name, path] of Object.entries(get<Record<string, string>>('web.examples') ?? {})) {
		const at = resolve(dir, path);
		if (!existsSync(at))
			throw new AppError(`${file}: web.examples names ${path}, which does not exist`);
		refuseInQuill(at);
		examples[name] = at;
	}

	const limits = defaultLimits();
	for (const key of Object.keys(KEYS).filter((k) => k.startsWith('limits.'))) {
		const value = get<number>(key);
		if (value !== undefined) (limits as unknown as Record<string, number>)[key.slice(7)] = value;
	}
	if (get('limits.workers') !== undefined && get('limits.queue') === undefined)
		limits.queue = limits.workers * QUEUE_PER_WORKER;
	if (limits.workers === 0) throw new AppError(`${file}: limits.workers takes 1 or more`);

	const quills = get<string>('quills');
	return {
		file,
		dir,
		name: get('name'),
		description: get('description'),
		quills: quills === undefined ? undefined : resolve(dir, quills),
		drafts: get('drafts') ?? false,
		listen: { host: get('listen.host'), port: get('listen.port') },
		allowHosts: get('allow_hosts') ?? [],
		web: {
			enabled: get('web.enabled') ?? true,
			theme,
			authorControls: get('web.author_controls') ?? false,
			save: get('web.save') ?? true,
			links: Object.entries(get<Record<string, string>>('web.links') ?? {}).map(
				([label, href]) => ({ label, href })
			),
			examples
		},
		api: {
			enabled: get('api.enabled') ?? true,
			mcp: get('api.mcp') ?? false,
			corsOrigins: get('api.cors_origins') ?? []
		},
		limits
	};
}

/** What the page's head names the site: `app.yaml`'s name and description, else the
 *  directory or file the quills come from. */
export function siteName(app: App, root: string): { name: string; description?: string } {
	const name = app.name ?? basename(resolve(root));
	return app.description === undefined ? { name } : { name, description: app.description };
}
