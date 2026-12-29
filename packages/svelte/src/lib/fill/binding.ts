// Fill's hold on the document: the cell an address resolves to, and the write that changes it.
// Every write goes through the typed writer, as the editor's own controls do, so a value the
// schema refuses is refused here too and the document is left as it was.
import type { Document, DocPathSeg, Quill, QuillFieldSchema, Resolved } from '@quillmark/wasm';
import { core } from '../core/lifecycle.js';
import { BIBLIOGRAPHY, schemaOf, TITLE } from '../core/schema.js';
import type { DocPath } from '../core/address.js';
import type { Cell } from './model.js';

/** A cell, with what Fill says of it beside its value. */
export interface Bound extends Cell {
	/** Whether the document holds an answer here, rather than a default or nothing. */
	readonly answered: boolean;
	/** The card kind the address is in, `document` for the document card. */
	readonly kind: string;
	/** The last name on the path: the field, or the property inside it. */
	readonly name: string;
}

export interface Binding {
	/** Read the document again: every `at` until the next call answers from this read. */
	read(): void;
	/** The cell at `field`, or `undefined` where the schema declares none there. */
	at(field: DocPath): Bound | undefined;
	/**
	 * Write `value` at `field`, or clear it with `undefined`. A cleared field is removed, so it
	 * rests as the schema leaves it, except one whose default is not empty: there removing would
	 * print the default the reader just deleted, so it is written empty. Throws what the writer
	 * throws.
	 */
	write(field: DocPath, value: unknown): void;
	/** What the document itself holds in the card field `field` lies in, `undefined` for nothing. */
	held(field: DocPath): unknown;
	/** Put back what {@link held} read: the card field `field` lies in, whole. */
	put(field: DocPath, held: unknown): void;
}

type Step = string | number;

interface Route {
	addr: { card?: number; field: string };
	kind: string;
	steps: Step[];
}

function routeOf(path: DocPath): Route | undefined {
	let segs: DocPathSeg[];
	try {
		segs = core().parseDocPath(path);
	} catch {
		return undefined;
	}
	const [head, field, ...rest] = segs;
	const name =
		field?.seg === 'title'
			? TITLE
			: field?.seg === 'bibliography'
				? BIBLIOGRAPHY
				: field?.seg === 'field'
					? field.name
					: undefined;
	if (!head || name === undefined) return undefined;
	const steps: Step[] = [];
	for (const seg of rest) {
		if (seg.seg === 'field') steps.push(seg.name);
		else if (seg.seg === 'index') steps.push(seg.index);
		else return undefined;
	}
	if (head.seg === 'document') return { addr: { field: name }, kind: 'document', steps };
	if (head.seg === 'card' && head.kind)
		return { addr: { card: head.index, field: name }, kind: head.kind, steps };
	return undefined;
}

const typeOf = (schema: QuillFieldSchema | undefined): string | undefined =>
	schema?.type.replace(/\?$/, '');

/**
 * The schema one step inside `schema`. A matrix's member is a tick with the matrix's columns
 * inside it: held or not, so a `boolean` to the box that binds it.
 */
function stepInto(schema: QuillFieldSchema | undefined, step: Step): QuillFieldSchema | undefined {
	if (typeof step === 'number') return schema?.items;
	if (typeOf(schema) !== 'matrix') return schema?.properties?.[step];
	const title = schema?.members?.[step];
	return title === undefined
		? undefined
		: { type: 'boolean', title, properties: schema?.properties };
}

const valueInto = (value: unknown, step: Step): unknown =>
	value != null && typeof value === 'object' ? (value as Record<Step, unknown>)[step] : undefined;

/**
 * A resolved value as the typed writer takes it back: a `text` field rests as plain content at
 * any depth, and is written as the string it spells.
 */
function literal(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(literal);
	if (!value || typeof value !== 'object') return value;
	if ((value as { codec?: unknown }).codec === 'plain')
		return core().exportMarkdown(value as Parameters<ReturnType<typeof core>['exportMarkdown']>[0]);
	return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, literal(v)]));
}

/** What a cleared field is written as, where removing it would bring a default back. */
function emptied(schema: QuillFieldSchema | undefined): unknown {
	const held = schema?.default;
	if (held == null || held === '' || (Array.isArray(held) && held.length === 0)) return undefined;
	const type = typeOf(schema);
	return type === 'text' || type === 'enum' || type === 'date'
		? ''
		: type === 'array'
			? []
			: undefined;
}

/** `whole` with the leaf at `steps` set to `leaf`, the containers on the way made as needed. */
function withLeaf(whole: unknown, steps: readonly Step[], leaf: unknown): unknown {
	const [step, ...rest] = steps;
	if (step === undefined) return leaf;
	if (typeof step === 'number') {
		const list = Array.isArray(whole) ? [...whole] : [];
		while (list.length < step) list.push('');
		list[step] = withLeaf(list[step], rest, leaf);
		return list;
	}
	const map =
		whole != null && typeof whole === 'object' && !Array.isArray(whole) ? { ...whole } : {};
	const next = withLeaf((map as Record<string, unknown>)[step], rest, leaf);
	if (next === undefined) delete (map as Record<string, unknown>)[step];
	else (map as Record<string, unknown>)[step] = next;
	return map;
}

export function createBinding(quill: Quill, doc: Document): Binding {
	const schema = schemaOf(quill);
	const reader = quill.reader(doc);
	const writer = quill.writer(doc);
	let resolved: Resolved | undefined;

	function fieldOf(route: Route): { value: unknown; authored: boolean } | undefined {
		resolved ??= reader.resolve();
		const card =
			route.addr.card === undefined
				? resolved.documentCard
				: resolved.cards.find((card) => card.index === route.addr.card);
		const held =
			card?.fields.find((f) => f.name === route.addr.field) ??
			(route.addr.field === TITLE ? card?.title : undefined);
		return held ? { value: literal(held.value), authored: held.source === 'authored' } : undefined;
	}

	/** The document's own value of the card field `route` lies in: no default, no blank. */
	function stored(route: Route): unknown {
		try {
			return reader.get(route.addr);
		} catch {
			return undefined;
		}
	}

	function store({ addr }: Route, whole: unknown): void {
		if (whole === undefined) doc.removeField(addr);
		else if (addr.card === undefined) writer.set(addr.field, whole);
		else writer.card(addr.card).set(addr.field, whole);
		resolved = undefined;
	}

	return {
		read() {
			resolved = undefined;
		},
		at(field) {
			const route = routeOf(field);
			if (!route) return undefined;
			let leaf: QuillFieldSchema | undefined = schema[route.kind]?.fields[route.addr.field];
			const held = fieldOf(route);
			let value = held?.value;
			for (const step of route.steps) {
				leaf = stepInto(leaf, step);
				value = valueInto(value, step);
			}
			if (!leaf) return undefined;
			const answered = route.steps.length
				? value != null && value !== ''
				: (held?.authored ?? false);
			return {
				schema: leaf,
				value,
				answered,
				kind: route.kind,
				name: String(route.steps.at(-1) ?? route.addr.field)
			};
		},
		write(field, value) {
			const route = routeOf(field);
			if (!route) throw new Error(`${field} names no field`);
			const { addr, steps } = route;
			const top = schema[route.kind]?.fields[addr.field];
			let whole = value;
			if (steps.length) {
				let leaf = value;
				// A cleared list item stays an empty line, so the items after it keep their boxes.
				if (value === undefined && typeof steps.at(-1) === 'number') leaf = '';
				// A matrix member is unticked by leaving the document.
				if (value === false && steps.length === 1 && typeOf(top) === 'matrix') leaf = undefined;
				// Over what the document holds, so a write beside a default does not store the default.
				whole = withLeaf(stored(route) ?? fieldOf(route)?.value, steps, leaf);
				if (typeOf(top) === 'matrix' && Object.keys(whole as object).length === 0)
					whole = undefined;
			}
			store(route, whole ?? emptied(top));
		},
		held(field) {
			const route = routeOf(field);
			return route && stored(route);
		},
		put(field, held) {
			const route = routeOf(field);
			if (!route) throw new Error(`${field} names no field`);
			store(route, held);
		}
	};
}
