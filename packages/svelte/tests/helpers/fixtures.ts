// Node-side fixture loading for Vitest: walk a quill directory into the `Map<string, Uint8Array>`
// `Quill.fromTree` accepts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { init, type Document, type Quill } from '@quillmark/wasm';

/** The core surface, for the classes and free functions `init` is the only door to. */
export const core = await init();

// `fixtures/` is the workspace's, shared with the harness.
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..', '..', '..', '..');

/**
 * The reference quiver's quills (fixtures/README.md). `showcase` is the default; `usaf_memo` is a
 * copy of a shipped quill, `sample_form` the harness's copy of quillmark's acroform fixture, and `fill_lab` a form with the boxes that one lacks.
 */
const ROOTS = {
	showcase: join(REPO_ROOT, 'fixtures', 'quills', 'showcase', '1.0.0'),
	usaf_memo: join(REPO_ROOT, 'fixtures', 'quills', 'usaf_memo', '0.0.0'),
	sample_form: join(REPO_ROOT, 'packages', 'harness', 'showcase', 'sample_form', '0.1.0'),
	fill_lab: join(REPO_ROOT, 'packages', 'harness', 'showcase', 'fill_lab', '0.1.0')
} as const;

export type FixtureName = keyof typeof ROOTS;

/** A fixture quill's tree, keyed by `"/"`-joined paths relative to its root, bytes undecoded. */
export function loadFixtureTree(name: FixtureName = 'showcase'): Map<string, Uint8Array> {
	const root = ROOTS[name];
	const tree = new Map<string, Uint8Array>();
	const walk = (dir: string): void => {
		for (const entry of readdirSync(dir)) {
			const abs = join(dir, entry);
			if (statSync(abs).isDirectory()) {
				walk(abs);
			} else {
				tree.set(relative(root, abs).split(sep).join('/'), new Uint8Array(readFileSync(abs)));
			}
		}
	};
	walk(root);
	return tree;
}

/**
 * A fixture quill, parsed once per worker and never freed: suites only read its schema or open
 * documents off it.
 */
const cached = new Map<FixtureName, Quill>();
export function quill(name: FixtureName = 'showcase'): Quill {
	let held = cached.get(name);
	if (!held) cached.set(name, (held = core.Quill.fromTree(loadFixtureTree(name))));
	return held;
}

/**
 * The reference quill cut to `fields` of its document card and to `kinds` beside it, over a one-line
 * plate: a mount costs what it draws, so a suite mounts the shapes it is about.
 */
export function cut(fields: string[], kinds: string[] = []): Quill {
	const yaml = readFileSync(join(ROOTS.showcase, 'Quill.yaml'), 'utf8');
	let schema = false;
	let kind = '';
	let inFields = false;
	let kept = true;
	const lines = yaml.split('\n').filter((line) => {
		if (line === 'schema:') return (schema = true);
		if (!schema) return true;
		const [, indent, key] = /^( *)(\w+):/.exec(line) ?? [];
		if (indent?.length === 2) {
			kind = key;
			inFields = false;
			kept = kind === 'document' || kinds.includes(kind);
		} else if (kind === 'document' && indent?.length === 4) {
			inFields = key === 'fields';
			kept = true;
		} else if (kind === 'document' && inFields && indent?.length === 6) kept = fields.includes(key);
		return kept;
	});
	return quillFromYaml(lines.join('\n'));
}

/**
 * A quill's example document, every field and body filled. A fresh `Document` per call, the
 * caller's to free.
 */
export function example(of: FixtureName | Quill = 'showcase'): Document {
	const doc = (typeof of === 'string' ? quill(of) : of).exampleDocument();
	if (!doc) throw new Error('the quill declares no example');
	return doc;
}

/**
 * A quill of its `Quill.yaml` alone over a one-line plate, for a field shape the reference quill
 * lacks. Fresh per call. Bytes are re-wrapped in this realm's `Uint8Array` because under jsdom the
 * encoder's output is from another realm and the boundary refuses it.
 */
export function quillFromYaml(yaml: string): Quill {
	const bytes = (s: string): Uint8Array => new Uint8Array(new TextEncoder().encode(s));
	return core.Quill.fromTree(
		new Map([
			['Quill.yaml', bytes(yaml)],
			['plate.typ', bytes('#set page(width: 200pt)\n')]
		])
	);
}

/**
 * A stored value with each `text` field's content, a `codec: "plain"` value at any depth, read as
 * the literal text it spells: what a test asserts a plain field rests as.
 */
export function literal(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(literal);
	if (!value || typeof value !== 'object') return value;
	if ((value as { codec?: unknown }).codec === 'plain')
		return core.exportMarkdown(value as Parameters<typeof core.exportMarkdown>[0]);
	return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, literal(v)]));
}
