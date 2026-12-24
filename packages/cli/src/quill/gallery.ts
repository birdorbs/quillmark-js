/**
 * `init --from`: a quill of Quillmark Gallery as the start of the person's own, under its own
 * name and version (INVARIANTS §"Where a quill comes from").
 */

import { basename, resolve } from 'node:path';
import { Quiver, QuiverError } from '@quillmark/quiver';
import { isScalar, parseDocument } from 'yaml';
import { identity, placed } from './identity.js';
import type { Laid } from './starter.js';
import { QUILL_YAML, Usage, isName } from './target.js';
import { assertEmpty, writeTree } from './tree.js';
import { proxyUnused } from './universe.js';

const GALLERY = 'https://gallery.quillmark.dev/';

/** The gallery's quills. Tests hand `layFrom` their own, so no test reaches the network. */
export type OpenGallery = () => Promise<Quiver>;

const openGallery: OpenGallery = () => Quiver.fromBuiltUrl(`${GALLERY}app/quiver/`);

export interface LaidFrom extends Laid {
	/** The gallery's quill, as `name@version`. */
	source: string;
	license?: string;
}

/** What the copy's `Quill.yaml` opens with: an agent working in the copy reads that file, and not
 *  what `init` printed. */
function guide(files: ReadonlyMap<string, Uint8Array>): string {
	const under = (dir: string) => [...files.keys()].some((path) => path.startsWith(dir));
	const page = !files.has('plate.typ')
		? 'the page is the PDF form beside it'
		: under('packages/')
			? 'plate.typ lays out the page, and packages/ holds its design'
			: 'plate.typ draws the page';
	return `# A Quillmark quill: this file names its fields; ${page}.
# \`npx quillmark docs\` lists the guides, and \`npx quillmark check\` tests a change.
`;
}

/** `yaml` with `quill.name` and `quill.version` replaced where they stand, so its comments and
 *  layout stay the author's. */
function renamed(yaml: string, id: { name: string; version: string }): string {
	const doc = parseDocument(yaml);
	const edits = Object.entries(id).map(([key, value]) => {
		const node = doc.getIn(['quill', key], true);
		if (!isScalar(node) || !node.range) throw new Error(`its ${QUILL_YAML} has no quill.${key}`);
		return { from: node.range[0], to: node.range[1], text: JSON.stringify(value) };
	});
	return edits
		.sort((a, b) => b.from - a.from)
		.reduce((text, { from, to, text: put }) => text.slice(0, from) + put + text.slice(to), yaml);
}

/** The gallery quill `ref` names, laid in `dir`, else in a new directory named after it. */
export async function layFrom(
	ref: string,
	dir: string | undefined,
	cwd: string,
	open: OpenGallery = openGallery
): Promise<LaidFrom> {
	const wanted = ref.replaceAll('-', '_');
	if (!isName(wanted))
		throw new Usage(`--from takes the name of a quill in ${GALLERY}, such as invoice, not ${ref}`);
	const at = placed(resolve(cwd, dir ?? wanted.split('@')[0]!));
	const id = identity(at, basename(at));
	await assertEmpty(at);

	let source: string;
	let tree: Map<string, Uint8Array>;
	let license: unknown;
	try {
		const gallery = await open();
		const versions = gallery.versionsOf(wanted.split('@')[0]!);
		try {
			source = gallery.resolve(wanted);
		} catch {
			throw new Error(
				versions.length > 0
					? `${GALLERY} has no ${wanted}; it has ${versions.join(', ')}`
					: `${GALLERY} has no quill named ${wanted}. It has:\n  ${gallery.quillNames().join(', ')}`
			);
		}
		const quill = await gallery.getQuill(source);
		tree = quill.toTree();
		license = quill.metadata.license;
	} catch (err) {
		if (!(err instanceof QuiverError)) throw err;
		if (err.code === 'transport_error')
			throw new Error(`could not reach ${GALLERY}${proxyUnused()}`, { cause: err });
		throw new Error(
			`this quillmark does not read ${GALLERY} as it is built now: run it as npx quillmark@latest`,
			{ cause: err }
		);
	}

	const files = new Map(tree);
	const yaml = new TextDecoder().decode(files.get(QUILL_YAML));
	files.set(QUILL_YAML, new TextEncoder().encode(guide(files) + renamed(yaml, id)));
	await writeTree(at, files);
	return {
		at,
		...id,
		files: [...files.keys()].sort(),
		source,
		...(typeof license === 'string' ? { license } : {})
	};
}
