/**
 * Typst Universe, as `adopt` reads it: the index that names every package version, and a
 * version's archive. The one place this package reaches the network
 * (INVARIANTS §"Where a quill comes from").
 */

import { untar } from './tar.js';

const REGISTRY = 'https://packages.typst.org';

/** The one namespace Typst Universe serves. */
export const NAMESPACE = 'preview';

/** `url`'s bytes. Tests hand `adopt` their own, so no test reaches the network. */
export type Fetch = (url: string) => Promise<Uint8Array>;

/** Why a fetch that failed may not have used the proxy the environment names: Node's fetch
 *  reads `HTTPS_PROXY` only under `NODE_USE_ENV_PROXY=1` or `--use-env-proxy`. */
function proxyUnused(): string {
	const named = ['HTTPS_PROXY', 'https_proxy'].find((name) => process.env[name]);
	const used =
		process.env.NODE_USE_ENV_PROXY === '1' ||
		process.execArgv.includes('--use-env-proxy') ||
		(process.env.NODE_OPTIONS ?? '').includes('--use-env-proxy');
	return named === undefined || used
		? ''
		: `: ${named} is set, and Node's fetch goes through it only with NODE_USE_ENV_PROXY=1 set too, from Node 22.21`;
}

export const fetchBytes: Fetch = async (url) => {
	let response: Response;
	try {
		response = await fetch(url);
	} catch (err) {
		throw new Error(`could not reach ${url}${proxyUnused()}`, { cause: err });
	}
	if (!response.ok) throw new Error(`${url} answered ${response.status}`);
	return new Uint8Array(await response.arrayBuffer());
};

/** One package version's row in the index: its manifest's `[package]` and `[template]`. */
export interface Listed {
	name: string;
	version: string;
	license?: string;
	authors?: string[];
	repository?: string;
	homepage?: string;
	description?: string;
	template?: { path: string; entrypoint: string };
}

const numbers = (version: string): number[] => version.split('.').map(Number);

function later(a: string, b: string): number {
	const [x, y] = [numbers(a), numbers(b)];
	return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
}

export class Universe {
	#index: Promise<Listed[]> | undefined;
	readonly #fetch: Fetch;

	constructor(fetch: Fetch = fetchBytes) {
		this.#fetch = fetch;
	}

	/** `name` at `version`, or at its latest where none is named. */
	async find(name: string, version?: string): Promise<Listed> {
		this.#index ??= this.#fetch(`${REGISTRY}/${NAMESPACE}/index.json`).then(
			(bytes) => JSON.parse(new TextDecoder().decode(bytes)) as Listed[]
		);
		const versions = (await this.#index).filter((row) => row.name === name);
		if (versions.length === 0) throw new Error(`Typst Universe has no package named ${name}`);
		const found =
			version === undefined
				? versions.sort((a, b) => later(a.version, b.version)).at(-1)
				: versions.find((row) => row.version === version);
		if (found === undefined)
			throw new Error(
				`Typst Universe has no ${name}:${version}; it has ${versions.map((v) => v.version).join(', ')}`
			);
		return found;
	}

	/** The package's files, by their path from its root. */
	async files({ name, version }: Listed): Promise<Map<string, Uint8Array>> {
		return untar(await this.#fetch(`${REGISTRY}/${NAMESPACE}/${name}-${version}.tar.gz`));
	}
}
