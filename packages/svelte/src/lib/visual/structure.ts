// The schema × payload join, as pure functions. The reactive
// orchestration lives in VisualEditor.svelte.
import {
	VARIANT_DISCRIMINANT_KEY,
	type Card,
	type Content,
	type Document,
	type PathStep,
	type Quill,
	type QuillCardSchema,
	type QuillFieldSchema,
	type QuillFieldType,
	type ResolvedField,
	type Resolved
} from '@quillmark/wasm';
import type { TextCap } from '../core/codec/index.js';
import { ISLAND_SLOT } from '../core/codec/islands.js';
import { core } from '../core/lifecycle.js';
import { readNumber } from '../core/number.js';
import { BIBLIOGRAPHY, hasBibliography, isBibliography, TITLE } from '../core/schema.js';

/** The control a field type maps to. */
export type ControlKind =
	| 'prose'
	| 'text'
	| 'enum'
	| 'variant'
	| 'number'
	| 'boolean'
	| 'date'
	| 'image'
	| 'bibliography'
	| 'array'
	| 'object'
	| 'matrix';

/** The container controls: the ones a nested address walks into and a deep
 *  diagnostic routes through. */
export function isContainer(kind: ControlKind): boolean {
	return kind === 'array' || kind === 'object' || kind === 'variant' || kind === 'matrix';
}

/** One field, projected: its schema, the control it renders as, and its layout hints. */
export interface FieldModel {
	name: string;
	schema: QuillFieldSchema;
	control: ControlKind;
	group: string | undefined;
	/** Asks to share a row with adjacent compacts: `ui.compact` when declared, else
	 * {@link packsByDefault}. A request, not a guarantee: `placeFields` declines it for
	 * the shapes that grow (see `packable`). */
	compact: boolean;
	label: string;
	/** Chrome-only; never gates. */
	description: string | undefined;
	/** Prose-leaf flags, from {@link leafFlags}. */
	inline: boolean;
	plaintext: boolean;
	paragraphs: boolean;
}

/** A panel section, a top-level `object`'s or a legacy `ui.group`'s: its label and the
 *  fields (declaration order) inside it. */
export interface GroupSection {
	group: string | undefined;
	label: string;
	fields: FieldModel[];
	/** The object the section's header names in place of a label of its own: the
	 * object a panel is, or a group section's one field where that field is an
	 * `object`. Its properties draw flat, the panel being their frame. */
	head?: FieldModel;
}

/** One card instance projected for rendering. Identity is `id` (a session key), not array index. */
export interface CardModel {
	/** `'document'` for the document card. */
	id: string;
	isDocument: boolean;
	kind: string;
	/**
	 * The card's `kind` has no projectable schema: a foreign kind under
	 * a schema that declares others, or a card under a schema declaring no card kind at
	 * all. Such a card renders a recovery shell (humanized title + retype + delete)
	 * instead of a field list, so its content is never dropped or trapped: retyping
	 * to a declared kind re-projects it, delete removes it. Always `false` for `document`.
	 */
	unschemable: boolean;
	/** The card's title as words, empty where it has none. The leaf that edits it is the first of
	 *  {@link CardModel.sections} ({@link titleOf}). */
	title: string;
	/** What a reference names the card by. */
	label?: string;
	/** What the card is called while its title is blank: its kind, or the document's quill. */
	name: string;
	/** The page prints the card's title. */
	printsTitle: boolean;
	values: Record<string, unknown>;
	/**
	 * Field name → its resolved provenance row (`{ value, source }`), parallel to
	 * `values` (FIELD_PROVENANCE). The channel that feeds chrome (the ghosted
	 * `default:` and any authored/default/zero affordance), never the control
	 * value. Empty when `quill.resolve` is unavailable.
	 */
	provenance: Record<string, ResolvedField>;
	sections: GroupSection[];
	hasBody: boolean;
	/**
	 * The empty body's invitation, or undefined when the card renders no body. Never empty
	 * for a card that does, so a body leaf always has
	 * something in it to write into, which a field at rest deliberately does not: it
	 * draws what prints or what its quill declares, and an invented ghost would read as
	 * a value.
	 */
	bodyGhost?: string;
}

/** A card's resolved rows keyed by field name, parallel to {@link CardModel.values}. */
export function provenanceMap({
	fields,
	title
}: Pick<ResolvedCardRows, 'fields' | 'title'>): Record<string, ResolvedField> {
	return Object.fromEntries((title ? [title, ...fields] : fields).map((f) => [f.name, f]));
}

/** A card's resolved fields and their `title` and `body` siblings. */
export interface ResolvedCardRows {
	fields: ResolvedField[];
	title: ResolvedField | null;
	body: ResolvedField | null;
}

/** Shared so a per-card miss allocates nothing. */
export const NO_RESOLVED_ROWS: ResolvedCardRows = { fields: [], title: null, body: null };

/**
 * Resolved rows keyed by `ResolvedCard.index`, not array position. Empty when `resolved` is absent:
 * a `resolve` failure degrades to no ghosts, never a blank form.
 */
export function resolvedByCardIndex(resolved: Resolved | undefined): Map<number, ResolvedCardRows> {
	return new Map((resolved?.cards ?? []).map((c) => [c.index, c]));
}

/** What an unset field shows of its `default:`: the resolved value the render would
 * use (`source === 'default'`), else undefined: an `authored` field shows its value,
 * a `blank` field has no default to show. */
export function ghostDefault(row: ResolvedField | undefined): unknown {
	return row?.source === 'default' ? row.value : undefined;
}

/**
 * A stored `boolean` cell as the render reads it (Quillmark's coercion, held to `reader.resolve()`
 * by the suite); undefined where the render refuses it.
 */
export function renderedBoolean(value: unknown): boolean | undefined {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'number') return value !== 0;
	if (typeof value === 'string' && /^(true|false)$/i.test(value))
		return value.toLowerCase() === 'true';
	return undefined;
}

/**
 * A ghost value's string form, or undefined for null/object. A content field's default resolves as
 * `Content` and is read by its text ({@link titleText}).
 */
export function stringifyGhost(ghost: unknown): string | undefined {
	return ghost != null && typeof ghost !== 'object' ? String(ghost) : undefined;
}

/** What a {@link BodyPlaceholder} is told about the body it words. The card's
 *  identity, not its chrome: `cardId` is what per-card wording keys off, `kind` keys
 *  the consumer's own `quill.schema` for anything richer, and a renamed card must not
 *  shift its ghost. */
export interface BodyPlaceholderContext {
	/**
	 * The card's session key (`CardId`), `'document'` for the document card. Follows its card
	 * across a reorder and a retype, and is re-minted when the surface re-keys on a new
	 * document handle. Opaque: wording keyed off it hashes it rather than reads it.
	 */
	cardId: string;
	/** The card's kind; `'document'` for the document card. */
	kind: string;
	/** The document card: the one `schema.document` describes. */
	isDocument: boolean;
}

/**
 * Consumer wording for an empty body, in place of the kind's `body.description` and the
 * flat `bodyGhost` string; returning `undefined` takes them. Consulted per card on every derive and never
 * cached, so it must be pure: a hook sampling a set at random re-rolls on every
 * keystroke. Per-card wording is a function of `cardId`, per-kind wording a function
 * of `kind`, and either is stable because the function is.
 */
export type BodyPlaceholder = (ctx: BodyPlaceholderContext) => string | undefined;

/** A body description's first sentence: what the body is for. What follows it is the syntax a
 *  document written by hand or by a model needs, and the editor's menus stand in for that. */
export function bodyInvitation(description: string | undefined): string | undefined {
	return description?.trim().match(/^[^]*?[.!?](?=\s+\p{Lu}|$)|^[^]+$/u)?.[0];
}

/** Whether a cell is optional: a `t?` type, which renders `none` unanswered and so
 *  never declares a `default:` (quillmark `docs/quills/quill-yaml-reference.md`
 *  §"Optional fields"). */
export function optionalCell(f: QuillFieldSchema): boolean {
	return f.type.endsWith('?');
}

/**
 * The declared type with an optional cell's `?` stripped; the `?` moves the render floor and
 * nothing else.
 */
export function baseType(f: QuillFieldSchema): QuillFieldType {
	return (optionalCell(f) ? f.type.slice(0, -1) : f.type) as QuillFieldType;
}

/** A text field's kind: how its characters read, literally (`text`) or as marks (`richtext`), and
 *  how much it holds, each shape holding all the one before it does. */
export interface TextKind {
	type: 'text' | 'richtext';
	shape: 'line' | 'lines' | 'blocks';
}

/** A field's text kind, read once from its schema; `undefined` for a field that is not text. A
 *  field that declares no `shape` is one line. */
export function textKind(f: QuillFieldSchema): TextKind | undefined {
	const type = baseType(f);
	if (type !== 'text' && type !== 'richtext') return undefined;
	return { type, shape: f.shape ?? 'line' };
}

/** What a prose leaf is built from: the kind, spelled as the leaf schema reads it. */
export function leafFlags(f: QuillFieldSchema | undefined): {
	inline: boolean;
	plaintext: boolean;
	paragraphs: boolean;
} {
	const kind = f && textKind(f);
	return {
		inline: kind?.shape === 'line',
		plaintext: kind?.type === 'text',
		paragraphs: kind?.type === 'richtext' && kind.shape === 'lines'
	};
}

/** The character cap a content field's `max:` declares, `undefined` on any other. */
export function textCap(f: QuillFieldSchema | undefined): TextCap | undefined {
	if (f?.max == null || controlKind(f) !== 'prose') return undefined;
	const kind = textKind(f);
	return { max: f.max, trimEnd: kind?.type === 'text' && kind.shape === 'line' };
}

/** Whether a count is worth drawing: its cap a quarter or less away, reached or passed. */
export const nearCap = (count: number, max: number): boolean =>
	max - count <= Math.max(1, Math.floor(max / 4));

/**
 * A scalar `default:` as the text an unset control holds, where it prints: as
 * declared, `undefined` for none, a blank or a non-scalar. A default of spaces prints
 * nothing a reader sees, so a control holds none.
 */
export function printedText(v: unknown): string | undefined {
	const text = stringifyGhost(v);
	return text?.trim() ? text : undefined;
}

/**
 * A declared content literal as the `Content` it holds: a `richtext` one's markdown
 * imported, a `text` one's text taken literally, one paragraph whose later lines
 * continue it, as the literal codec reads a stored one. What a cell's static
 * `default:` stands in its leaf as, where no resolved row reaches it. `undefined` for
 * a blank or a non-scalar.
 */
export function declaredContent(v: unknown, markdown: boolean): Content | undefined {
	const text = printedText(v);
	if (text === undefined) return undefined;
	if (markdown) return core().importMarkdown(text).content;
	return { text: text.replaceAll('\n', '\u2028'), blocks: [{ id: 'b0', kind: 'para' }] };
}

/** A field's `{#each}` key: its name and what a mounted leaf reads once, its type,
 *  `shape` and `max:`, and its elements'. A retype or a quill swap that changes
 *  any of them under a name remounts the field, where a kept leaf would commit on the old
 *  schema. */
export function mountKey(name: string, f: QuillFieldSchema): string {
	const items = f.items;
	return [
		name,
		f.type,
		f.shape ?? '',
		f.max ?? '',
		items?.type ?? '',
		items?.shape ?? '',
		items?.max ?? ''
	].join('\u0000');
}

/** An array's element control is this over `items`; an unknown type takes the text input. */
export function controlKind(f: QuillFieldSchema): ControlKind {
	if (isBibliography(f)) return 'bibliography';
	switch (baseType(f)) {
		case 'richtext':
		case 'text':
			return 'prose';
		case 'enum':
			// `variants:` is the one key that changes a field's resting shape (quillmark
			// `docs/quills/quill-yaml-reference.md` §Variants): with it the field rests as a container, without it a bare string.
			return f.variants ? 'variant' : 'enum';
		case 'number':
		case 'integer':
			return 'number';
		case 'boolean':
			return 'boolean';
		case 'date':
		case 'datetime':
			return 'date';
		case 'image':
			return 'image';
		case 'array':
			return 'array';
		case 'object':
			return 'object';
		case 'matrix':
			return 'matrix';
		default:
			return 'text';
	}
}

/** The discriminant cell of a variant container, off the boundary's own constant: it
 *  crosses inside untyped container data with no type to read it off, so a literal here
 *  would be a second spelling of a reserved key. No variant may declare it. */
export const VARIANT_DISCRIMINANT = VARIANT_DISCRIMINANT_KEY;

/** The label key of an open matrix's added item, the one cell a roster member never
 *  stores. The boundary exports no constant for it, so the package spells it once
 *  (quillmark `docs/quills/quill-yaml-reference.md` §Matrix). */
export const MATRIX_TITLE = 'title';

// ── The matrix ───────────────────────────────────────────────────────────────
// A cell holding the members it ticks: a member is held by being present, as a bare
// tick or a mapping of the columns. `members` is the roster; `open` admits items a
// document adds beside it, each a snake_case key whose mapping carries a `title`. The
// object a member is, roster or added, is derived at parse and not serialized, so the
// control composes it from `members` × `properties` here.

/** One item of a matrix: its id and its title. */
export interface MatrixMember {
	id: string;
	title: string;
}

/** The roster's members, in declaration order. Own keys only: a schema map is indexed
 *  by a document-supplied id, and `'toString' in members` is true of every roster. */
export function matrixMembers(roster: Record<string, string> | undefined): MatrixMember[] {
	return roster ? Object.keys(roster).map((id) => ({ id, title: roster[id] })) : [];
}

/** A value by own key: a document key or a declared id can be spelled `constructor`. */
export function own<T>(map: Record<string, T> | undefined, key: string): T | undefined {
	return map && Object.hasOwn(map, key) ? map[key] : undefined;
}

/** The value a matrix prints: the stored map, else a mapping `default:`. */
export function matrixPrinted(
	value: unknown,
	schema: QuillFieldSchema
): Record<string, unknown> | undefined {
	const map = (v: unknown) =>
		typeof v === 'object' && v !== null && !Array.isArray(v)
			? (v as Record<string, unknown>)
			: undefined;
	return value == null ? map(schema.default) : map(value);
}

/**
 * Whether a stored member is held: by being present. A mapping is held whatever it
 * carries, `{}` included, and a bare scalar is the tick itself, read as Quillmark's
 * coercion reads it: `false`, `0`, `"false"` and `null` unheld, every other present
 * scalar held, so a spelling Quillmark would refuse still draws the tick it claims.
 */
export function matrixHeld(stored: unknown): boolean {
	if (typeof stored === 'object' && stored !== null) return true;
	return tickOf(stored);
}

/** A tick's scalar reading: absent and Quillmark's false spellings unheld, the rest held. */
function tickOf(v: unknown): boolean {
	if (v === undefined || v === null) return false;
	if (typeof v === 'boolean') return v;
	if (typeof v === 'number') return v !== 0;
	if (typeof v === 'string') return v !== 'false';
	return true;
}

/** The keys no column may take (`quill::matrix_reserved_column`): an added item's
 *  label, and the `held` a member never stores. */
const MATRIX_RESERVED = [MATRIX_TITLE, 'held'];

/** A member's columns: its mapping without the reserved keys, `{}` for a bare tick or an
 *  absent member. What the columns subform takes as its value, so an edit writes back
 *  no `held` a document stored (`validation::held_stored`). */
export function matrixColumns(stored: unknown): Record<string, unknown> {
	if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return {};
	const rest = { ...(stored as Record<string, unknown>) };
	for (const key of MATRIX_RESERVED) delete rest[key];
	return rest;
}

/** What a matrix holding nothing commits: the unset field where unset prints nothing
 *  held, and the authored `{}` where it would print a `default:` or `none` instead. */
export function matrixEmpty(matrix: QuillFieldSchema): Record<string, unknown> | undefined {
	return matrix.default !== undefined || optionalCell(matrix) ? {} : undefined;
}

/**
 * The map after one member moves: `next` written under `id`, or the key dropped where
 * `next` is `undefined`; a map left holding nothing is an unset field. Every other
 * member rides through in the spelling the document had.
 */
export function commitMember(
	map: Record<string, unknown> | undefined,
	id: string,
	next: unknown
): Record<string, unknown> | undefined {
	const out = { ...(map ?? {}) };
	if (next === undefined) delete out[id];
	else out[id] = next;
	return Object.keys(out).length ? out : undefined;
}

/**
 * The held member a tick or an edit writes: its columns, the bare tick `true` where
 * it answers none, and an added item's `title` beside them. Unticking is removal
 * ({@link commitMember} with `undefined`), never a write.
 */
export function memberWrite(columns: Record<string, unknown>, title?: string): unknown {
	if (title !== undefined) return { [MATRIX_TITLE]: title, ...columns };
	return Object.keys(columns).length ? columns : true;
}

/** Whether `id` is spelled as a matrix id: snake_case, the rule the roster's ids and
 *  an added item's key share. */
function matrixId(id: string): boolean {
	return /^[a-z][a-z0-9_]*$/.test(id);
}

export function onRoster(matrix: QuillFieldSchema, id: string): boolean {
	return matrix.members != null && Object.hasOwn(matrix.members, id);
}

/**
 * Whether a step under the matrix names a member, judged on the schema alone as an
 * index step is: a roster id, or on an open matrix any key spelled as an id, the added
 * item it would be. So an unheld member's address resolves.
 */
export function matrixDeclares(matrix: QuillFieldSchema, id: string): boolean {
	return onRoster(matrix, id) || (!!matrix.open && matrixId(id));
}

/**
 * The added items a stored map holds, sorted by id as the plate orders them: on an
 * open matrix, each key off the roster spelled as an id whose mapping carries a
 * `title`. Any other key off the roster is Quillmark's refusal, drawn nowhere and
 * ridden through.
 */
export function addedItems(
	matrix: QuillFieldSchema,
	map: Record<string, unknown> | undefined
): MatrixMember[] {
	if (!matrix.open || !map) return [];
	const out: MatrixMember[] = [];
	for (const id of Object.keys(map)) {
		if (onRoster(matrix, id) || !matrixId(id)) continue;
		const stored = map[id];
		if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) continue;
		const title = (stored as Record<string, unknown>)[MATRIX_TITLE];
		if (title == null) continue;
		out.push({ id, title: titleText(title) });
	}
	return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * The id an item added under `title` takes: the title folded to snake_case, prefixed
 * where it opens on no letter, and suffixed past every id `taken` names, the roster's
 * and the document's alike. The id is the wire's and never drawn, so a later retitle
 * leaves it where it is.
 */
export function addedId(title: string, taken: (id: string) => boolean): string {
	const folded = title
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '');
	const base = /^[a-z]/.test(folded) ? folded : `item${folded ? `_${folded}` : ''}`;
	if (!taken(base)) return base;
	let n = 2;
	while (taken(`${base}_${n}`)) n++;
	return `${base}_${n}`;
}

/** The `object` a matrix member is, for the schema walk: the declared columns, and an
 *  added item's `title`, a one-line `text` cell, beside them. Composed here because the
 *  boundary serializes the roster and the columns alone. */
export function matrixMemberSchema(matrix: QuillFieldSchema, id: string): QuillFieldSchema {
	const columns = matrix.properties ?? {};
	return {
		type: 'object',
		properties: onRoster(matrix, id) ? columns : { [MATRIX_TITLE]: { type: 'text' }, ...columns }
	};
}

// ── The schema walk ──────────────────────────────────────────────────────────

/**
 * The schema at `steps` under `field`, or `undefined` where the schema declares no such
 * place: an index under an `array`, a key under an `object`'s properties, a member id
 * under a `matrix` and a key under that member, a cell of any world (or the
 * discriminant) under a variant-bearing `enum`. The editor's copy of the boundary's
 * `schema_at`, held here because the landing lane checks an address against the schema
 * before it asks the mounted tree for it.
 */
export function schemaAt(
	field: QuillFieldSchema,
	steps: readonly PathStep[]
): QuillFieldSchema | undefined {
	let cursor: QuillFieldSchema | undefined = field;
	for (const step of steps) {
		if (!cursor) return undefined;
		cursor = stepInto(cursor, step);
	}
	return cursor;
}

/** What an array declaring no `items` holds, the walk's copy of the element control
 *  {@link controlKind} names for one: a text element, so an index into such an array is
 *  a place and not a refusal. */
const UNDECLARED_ELEMENT: QuillFieldSchema = { type: 'text' };

function stepInto(schema: QuillFieldSchema, step: PathStep): QuillFieldSchema | undefined {
	switch (controlKind(schema)) {
		case 'array':
			return typeof step === 'number' ? (schema.items ?? UNDECLARED_ELEMENT) : undefined;
		case 'object':
			return typeof step === 'string' && Object.hasOwn(schema.properties ?? {}, step)
				? schema.properties![step]
				: undefined;
		case 'matrix':
			return typeof step === 'string' && matrixDeclares(schema, step)
				? matrixMemberSchema(schema, step)
				: undefined;
		case 'variant': {
			if (typeof step !== 'string') return undefined;
			if (step === VARIANT_DISCRIMINANT) return { type: 'enum', values: schema.values };
			// Which world is live is a value-time fact, so the walk unions the worlds, as
			// the boundary's does.
			for (const cells of Object.values(schema.variants ?? {}))
				if (Object.hasOwn(cells, step)) return cells[step];
			return undefined;
		}
		default:
			return undefined;
	}
}

/**
 * Where the place at `steps` under `field` is drawn among the places inside the field, a number
 * for each step: a list's member by its index, a record's cell by its declared order, a matrix's
 * member by the roster's and one `value` adds after them, a variant's discriminant ahead of its
 * cells. A step the schema does not declare is last.
 */
export function rankAt(
	field: QuillFieldSchema,
	steps: readonly PathStep[],
	value?: unknown
): number[] {
	const out: number[] = [];
	let cursor: QuillFieldSchema | undefined = field;
	let held = value;
	const among = (keys: readonly string[], step: PathStep): number => {
		const at = keys.indexOf(String(step));
		return at < 0 ? Number.MAX_SAFE_INTEGER : at;
	};
	for (const step of steps) {
		if (!cursor) {
			out.push(Number.MAX_SAFE_INTEGER);
			continue;
		}
		switch (controlKind(cursor)) {
			case 'array':
				out.push(typeof step === 'number' ? step : Number.MAX_SAFE_INTEGER);
				break;
			case 'object':
				out.push(among(Object.keys(cursor.properties ?? {}), step));
				break;
			case 'matrix': {
				const map =
					held && typeof held === 'object' ? (held as Record<string, unknown>) : undefined;
				const drawn = [...matrixMembers(cursor.members), ...addedItems(cursor, map)];
				out.push(
					among(
						drawn.map((m) => m.id),
						step
					)
				);
				break;
			}
			case 'variant': {
				const world = Object.values(cursor.variants ?? {}).find((cells) =>
					Object.hasOwn(cells, String(step))
				);
				out.push(step === VARIANT_DISCRIMINANT ? 0 : 1 + among(Object.keys(world ?? {}), step));
				break;
			}
			default:
				out.push(Number.MAX_SAFE_INTEGER);
		}
		cursor = stepInto(cursor, step);
		held = held && typeof held === 'object' ? (held as Record<PathStep, unknown>)[step] : undefined;
	}
	return out;
}

// ── Short cells and layouts ──────────────────────────────────────────────────

/**
 * Whether a cell is one line tall by declaration: what a table column can hold.
 */
export function shortCell(sub: QuillFieldSchema): boolean {
	const kind = controlKind(sub);
	if (kind === 'prose') return textKind(sub)?.shape === 'line';
	return (
		kind === 'text' || kind === 'enum' || kind === 'number' || kind === 'boolean' || kind === 'date'
	);
}

/**
 * The words of the first one-line `text` or `richtext` cell in declaration order, picked by schema
 * alone so one cell names an instance whatever the others hold.
 */
export function firstShortText(
	cells: Record<string, QuillFieldSchema> | undefined,
	values: Record<string, unknown>
): string | undefined {
	const named = Object.entries(cells ?? {}).find(([, sub]) => {
		const kind = controlKind(sub);
		return (kind === 'text' || kind === 'prose') && shortCell(sub);
	});
	if (!named) return undefined;
	const value = own(values, named[0]);
	const text =
		typeof value === 'string' && baseType(named[1]) === 'richtext'
			? titleText(declaredContent(value, true))
			: titleText(value);
	return text.trim() || undefined;
}

/**
 * The rows of cells a paste holds where it is a spreadsheet's: text with a tab in it, or
 * several lines the clipboard also carries as an HTML table, which is how one column
 * copies. Anything else is one cell's text and `undefined` here.
 */
export function pastedGrid(text: string, html = ''): string[][] | undefined {
	const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
	const cells = text.includes('\t') || (lines.length > 1 && /<table[\s>]/i.test(html));
	return cells ? lines.map((line) => line.split('\t')) : undefined;
}

/**
 * What a pasted cell's text writes to a cell of `sub`'s type: `value` is the cell's, an
 * `undefined` one the cleared cell. No answer where the text is not one the type holds, so
 * a paste leaves that cell as it stands rather than writing what the engine would refuse.
 * A content cell takes the text as plain words, never as markdown.
 */
export function pastedCell(sub: QuillFieldSchema, raw: string): { value: unknown } | undefined {
	const text = raw.trim();
	const kind = controlKind(sub);
	if (kind === 'boolean') {
		if (/^(true|yes)$/i.test(text)) return { value: true };
		return /^(false|no)$/i.test(text) ? { value: false } : undefined;
	}
	if (text === '')
		return {
			value: kind === 'prose' && !optionalCell(sub) ? declaredContent('', false) : undefined
		};
	if (kind === 'number') {
		const n = readNumber(text);
		if (!Number.isFinite(n) || (baseType(sub) === 'integer' && !Number.isInteger(n)))
			return undefined;
		return { value: n };
	}
	if (kind === 'enum') {
		const values = sub.values ?? [];
		const hit =
			values.find((v) => v === text) ??
			values.find((v) => String(v).toLowerCase() === text.toLowerCase());
		return hit === undefined ? undefined : { value: hit };
	}
	if (kind === 'date') {
		const shape =
			baseType(sub) === 'datetime' ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/ : /^\d{4}-\d{2}-\d{2}$/;
		return shape.test(text) ? { value: text } : undefined;
	}
	if (kind === 'prose') return { value: declaredContent(text, false) };
	return kind === 'text' ? { value: text } : undefined;
}

/** How an `array` draws its elements. */
export type ArrayLayout = 'list' | 'table';

/**
 * The layout an array takes: `'table'` where the array's own `ui.layout` asks for it
 * and every cell of the row is short (a block prose cell declines it, at load width and
 * every width after), else `'list'`. That every column is a leaf is the loader's
 * contract (`quill::table_column_not_leaf`); whether a leaf fits a cell is the surface's
 * answer (quillmark `docs/quills/quill-yaml-reference.md` §layout): a table composes by position, so a row that would stack
 * inside a cell is not one.
 */
export function arrayLayout(field: QuillFieldSchema): ArrayLayout {
	if (field.ui?.layout !== 'table') return 'list';
	const items = field.items;
	if (!items || controlKind(items) !== 'object') return 'list';
	const cells = Object.values(items.properties ?? {});
	return cells.length > 0 && cells.every(shortCell) ? 'table' : 'list';
}

/**
 * Which world's cells to draw: the authored discriminant when the container carries
 * one, else the ghosted default's member — an unset field renders its `default:`, so a
 * defaulted world whose cells were hidden would print answers the form never asked
 * for. The blank owns no world, and neither does a member declaring no cells.
 */
export function variantMember(
	value: Record<string, unknown> | undefined,
	ghostMember: string | undefined
): string | undefined {
	const authored = value?.[VARIANT_DISCRIMINANT];
	return (typeof authored === 'string' ? authored : ghostMember) || undefined;
}

/** The cells a member declares, or `undefined` where that world has none. */
export function variantCells(
	schema: QuillFieldSchema,
	member: string | undefined
): Record<string, QuillFieldSchema> | undefined {
	return member ? schema.variants?.[member] : undefined;
}

/**
 * The container a discriminant pick commits, and the discriminant cell alone the unset
 * sentinel clears: sibling cells are **kept** either way, since the boundary carries an
 * answer its world does not select rather than dropping it (INVARIANTS
 * §Enums). A container left holding nothing is an unset field, which commits
 * `undefined`.
 */
export function commitDiscriminant(
	value: Record<string, unknown> | undefined,
	member: string | undefined
): Record<string, unknown> | undefined {
	const next = { ...(value ?? {}) };
	if (member !== undefined) return { ...next, [VARIANT_DISCRIMINANT]: member };
	delete next[VARIANT_DISCRIMINANT];
	return Object.keys(next).length ? next : undefined;
}

/** `foo_bar` → `Foo bar`. */
export function humanize(name: string): string {
	const spaced = name.replace(/_/g, ' ').trim().replace(/^us\b/i, 'US');
	return spaced ? spaced[0].toUpperCase() + spaced.slice(1) : spaced;
}

/** What a field or property is called: its `title:`, else its key humanized. */
export function fieldTitle(key: string, schema: QuillFieldSchema): string {
	return schema.title ?? humanize(key);
}

/** The longest choice, in characters, that reads on one line in half a phone's column. */
const SHORT_CHOICE = 14;

/**
 * Whether the type alone bounds a value to half a line: a date, a number, a switch, or a
 * choice of short words. A time beside a date does not fit one, and a choice among long
 * names is as long as its longest. Text never is, its type saying nothing of whether a
 * value is a rank or a subject line.
 */
function shortByType(schema: QuillFieldSchema): boolean {
	switch (controlKind(schema)) {
		case 'date':
			return baseType(schema) !== 'datetime';
		case 'enum':
			return (schema.values ?? []).every((v) => String(v).length <= SHORT_CHOICE);
		case 'number':
		case 'boolean':
			return true;
		default:
			return false;
	}
}

/** Project a card schema's `fields` map (declaration = key order) into models. A
 *  card-level object's `properties` project the same way. */
export function fieldModels(cardSchema: Pick<QuillCardSchema, 'fields'>): FieldModel[] {
	return Object.entries(cardSchema.fields).map(([name, schema]) => {
		const control = controlKind(schema);
		return {
			name,
			schema,
			control,
			group: schema.ui?.group,
			compact: schema.ui?.compact ?? shortByType(schema),
			label: fieldTitle(name, schema),
			description: schema.description,
			...leafFlags(schema)
		};
	});
}

/**
 * Group-section order: the `ui.groups` key order,
 * else first appearance of each field's `ui.group`.
 */
export function groupOrder(cardSchema: QuillCardSchema): string[] {
	const groups = cardSchema.ui?.groups;
	if (groups) return Object.keys(groups);
	const order: string[] = [];
	for (const f of Object.values(cardSchema.fields)) {
		const g = f.ui?.group;
		if (g && !order.includes(g)) order.push(g);
	}
	return order;
}

/** A group's `ui.groups[g].title`, else the humanized id. */
export function groupLabel(cardSchema: QuillCardSchema, group: string): string {
	return cardSchema.ui?.groups?.[group]?.title ?? humanize(group);
}

/**
 * Declared groups first (in `order`), then any remaining groups, including the ungrouped bucket, in
 * first-appearance order.
 */
export function groupSections(
	fields: FieldModel[],
	order: string[],
	labelFor: (group: string) => string
): GroupSection[] {
	const sections: GroupSection[] = [];
	const emitted = new Set<string | undefined>();
	for (const g of order) {
		const fs = fields.filter((f) => f.group === g);
		if (fs.length) {
			const head = fs.length === 1 && fs[0].control === 'object' ? fs[0] : undefined;
			sections.push({ group: g, label: labelFor(g), fields: fs, head });
			emitted.add(g);
		}
	}
	for (const f of fields) {
		if (emitted.has(f.group)) continue;
		sections.push({
			group: f.group,
			label: f.group ? labelFor(f.group) : '',
			fields: fields.filter((x) => x.group === f.group)
		});
		emitted.add(f.group);
	}
	return sections;
}

/**
 * Object-panel sections: every
 * top-level `object` is a panel of its own, headed by the object, in declaration
 * order; everything else stands in one unframed section above them. The section id
 * is the field name, which a card's keys hold unique.
 */
export function objectSections(fields: FieldModel[]): GroupSection[] {
	const panel = (f: FieldModel) => f.control === 'object';
	const loose = fields.filter((f) => !panel(f));
	const sections: GroupSection[] = loose.length
		? [{ group: undefined, label: '', fields: loose }]
		: [];
	for (const f of fields)
		if (panel(f)) sections.push({ group: f.name, label: f.label, fields: [f], head: f });
	return sections;
}

/**
 * A card's sections: its ungrouped fields' {@link objectSections}, then each legacy
 * `ui.group` a panel in registry order, the order the loader settles the fields in.
 * A panel named as a group is keyed off the group's id space, which `.` never joins.
 */
export function cardSections(cardSchema: QuillCardSchema): GroupSection[] {
	const fields = fieldModels(cardSchema);
	const order = groupOrder(cardSchema);
	const panels = objectSections(fields.filter((f) => f.group === undefined)).map((s) =>
		s.head && order.includes(s.head.name) ? { ...s, group: `${s.head.name}.` } : s
	);
	const grouped = fields.filter((f) => f.group !== undefined);
	return [...panels, ...groupSections(grouped, order, (g) => groupLabel(cardSchema, g))];
}

/** Whether a stored value is no answer: absent, or a text, a list or a map holding nothing. */
export function blankValue(v: unknown): boolean {
	if (v == null) return true;
	if (typeof v === 'string') return v === '';
	if (typeof v !== 'object') return false;
	if (Array.isArray(v)) return v.length === 0;
	const { text, blocks } = v as Partial<Content>;
	if (typeof text === 'string' && blocks) return text === '';
	return Object.keys(v).length === 0;
}

/** Whether a field holds something, a `default:` it prints included: words past blanks, a figure, a
 *  choice, a switch that is on, or an element or a cell that does. What a shut section's name is
 *  drawn by. */
export function filled(f: QuillFieldSchema, value: unknown): boolean {
	const held = value ?? f.default;
	const cells = (typeof held === 'object' && held !== null ? held : {}) as Record<string, unknown>;
	switch (controlKind(f)) {
		case 'boolean':
			return renderedBoolean(held) === true;
		case 'object':
			return Object.entries(f.properties ?? {}).some(([key, sub]) => filled(sub, own(cells, key)));
		case 'array': {
			const { items } = f;
			return Array.isArray(held) && held.some((v) => (items ? filled(items, v) : !blankValue(v)));
		}
		case 'matrix':
			return Object.values(cells).some(matrixHeld);
		case 'variant':
			return titleText(held).trim() !== '';
		case 'prose':
			return titleText(held).trim() !== '' || !!(cells as Partial<Content>).islands?.length;
		default:
			return typeof held === 'string' ? held.trim() !== '' : !blankValue(held);
	}
}

/** Whether a field's format lets it stay blank: an optional cell, or a `default:` that is
 *  itself blank. */
export function mayStayBlank(f: QuillFieldSchema): boolean {
	return optionalCell(f) || (f.default !== undefined && blankValue(f.default));
}

/** Whether `v` stands as a blank the format allows, which the control says in the empty box. An
 *  optional cell answered with an empty value prints empty and is no longer unanswered. */
export function restsBlank(f: QuillFieldSchema, v: unknown): boolean {
	return optionalCell(f) ? v == null : mayStayBlank(f) && blankValue(v);
}

/** Whether a field, or a property inside an object, still owes an answer: blank, with no
 *  `default:` to print and no leave to stay blank. */
function owed(f: QuillFieldSchema, value: unknown): boolean {
	if (optionalCell(f) || f.default !== undefined) return false;
	if (controlKind(f) !== 'object') return blankValue(value);
	const held = (value ?? {}) as Record<string, unknown>;
	return Object.entries(f.properties ?? {}).some(([key, sub]) => owed(sub, own(held, key)));
}

/**
 * The group section a card opens on first mount, or `null` when it opens none: the first one
 * holding a field that still owes an answer, so what a blank document asks for is on screen.
 * With nothing owed, a card with a body opens all closed, its headers leading into the body,
 * and a card without one opens its first, all closed disclosing nothing of what it holds.
 * Read once, at the mount: a section answered under the reader stays open.
 */
export function initialExpandedGroup(
	sections: GroupSection[],
	hasBody: boolean,
	values: Record<string, unknown> = {}
): string | null {
	const named = sections.filter((s) => s.group != null);
	const owing = named.find((s) => s.fields.some((f) => owed(f.schema, own(values, f.name))));
	return (owing ?? (hasBody ? undefined : named[0]))?.group ?? null;
}

/** How wide a field sits in its section grid. */
export type FieldSpan = 'cell' | 'full';

/**
 * Where a run's last cell would stand alone in its row, by capacity: `odd` at two tracks
 * (an odd run), `lone` at two and four (a run one past a multiple of four). The grid
 * reads it against the capacity it stands at (`--tail-odd`, `--tail-lone`, the ladder in
 * controls.css), so the field takes the row only where it would be alone in it.
 */
export type RunTail = 'odd' | 'lone';

export interface PlacedField {
	field: FieldModel;
	span: FieldSpan;
	tail?: RunTail;
}

/**
 * Whether a field can share a row. `compact` asks; a shape declines when the
 * document sets its height, because a row is as tall as its tallest cell and the cell
 * beside it does not grow in step: an object nests a whole field set, a multiline prose
 * leaf holds paragraphs or lines, and an array holds however many elements the
 * document carries. Any of them stands its neighbour in a column of whitespace. A
 * one-line prose leaf packs like any scalar.
 *
 * A variant declines for the same reason one step further in: its height is the live
 * world's cell count, so it is set by a pick rather than only by the document, and a
 * packed neighbour would reflow every time the discriminant moves. The hint reaches
 * nothing inside one either: a world's cells are the object subform's own grid, which
 * reads no `ui` of its own, so `ui.compact` is inert everywhere a variant carries it.
 *
 * An array declines whatever its items are: one-line elements make a one-line step,
 * but nothing holds two arrays to the same number of them, so the shorter of a packed
 * pair pays a cell of whitespace for every element the taller one has past it, and
 * pays more of it as the document is filled. A matrix declines as a roster does: its
 * height is the roster's, and grows again under every member ticked open. Its hint
 * reaches the roster instead, whose members stand abreast (`MatrixField`).
 */
function packable(f: FieldModel): boolean {
	if (!f.compact) return false;
	if (isContainer(f.control)) return false;
	return f.control === 'prose' ? f.inline : f.control !== 'bibliography';
}

/**
 * Consecutive packable fields are `cell`s the grid auto-places. A field alone in its run is
 * `full`, whatever its type: a box is narrow only where another shares its row, so its width
 * says nothing else, and an empty half never reads as a missing neighbour. A longer run's last
 * cell carries its `tail`, which the grid spends at the capacity it stands at, so the last of
 * three spans the row at two tracks and shares it at four. Everything else is `full`. Placed
 * by the schema alone, so nothing moves as a value is typed, and no width is measured.
 */
export function placeFields(fields: FieldModel[]): PlacedField[] {
	const out: PlacedField[] = [];
	let run = 0;
	// A run's length is only knowable at its end, so the span or tail is patched back onto
	// the field already placed.
	const flush = () => {
		const last = out[out.length - 1];
		if (run === 1) last.span = 'full';
		else if (run % 4 === 1) last.tail = 'lone';
		else if (run % 2 === 1) last.tail = 'odd';
		run = 0;
	};
	for (const f of fields) {
		if (packable(f)) {
			out.push({ field: f, span: 'cell' });
			run++;
		} else {
			flush();
			out.push({ field: f, span: 'full' });
		}
	}
	flush();
	return out;
}

/** A card's field values by key, its title among them. */
export function fieldValues({
	title,
	payloadItems
}: Pick<Card, 'title' | 'payloadItems'>): Record<string, unknown> {
	const values: Record<string, unknown> = {};
	if (title) values[TITLE] = title;
	for (const p of payloadItems) if (p.type === 'field') values[p.key] = p.value;
	return values;
}

/** The document card's field values by key, its bibliography among them where `quill` declares one.
 *  A field left under that name by an older quill is not it. */
export function documentValues(
	quill: Quill,
	doc: Document,
	card: Pick<Card, 'title' | 'payloadItems'> = doc.documentCard
): Record<string, unknown> {
	const values = fieldValues(card);
	if (!hasBibliography(quill)) return values;
	delete values[BIBLIOGRAPHY];
	const { bibliography } = doc;
	if (bibliography !== undefined) values[BIBLIOGRAPHY] = bibliography;
	return values;
}

/** A field value as title text. A text field rests as the authored string or as
 *  `Content`, whose `text` is the same words, an equation in it its TeX between dollars and
 *  any other island nothing; a scalar reads as
 *  itself; a variant container reads as its discriminant member, the one cell of it
 *  that names the world; any other container as nothing. */
export function titleText(v: unknown): string {
	if (v == null) return '';
	if (typeof v !== 'object') return String(v);
	const { text, islands } = v as Partial<Content>;
	if (typeof text === 'string') {
		let k = 0;
		return text.replaceAll(ISLAND_SLOT, () => {
			const island = islands?.[k++];
			return island?.type === 'math' ? `$${island.props.tex}$` : '';
		});
	}
	const member = (v as Record<string, unknown>)[VARIANT_DISCRIMINANT];
	return typeof member === 'string' ? member : '';
}

/** A card kind's name: its schema `label`, else the humanized kind. What names a kind
 *  before there is an instance of it: the add menu, the retype select. */
export function kindTitle(cardSchema: QuillCardSchema | undefined, kind: string): string {
	return cardSchema?.label?.trim() || humanize(kind);
}

/** The title's leaf among a card's `sections`, `undefined` for a card that draws none. */
export function titleOf(sections: readonly GroupSection[]): FieldModel | undefined {
	const first = sections[0]?.fields[0];
	return first?.name === TITLE && first.control === 'prose' ? first : undefined;
}

/** `sections` opening on the title alone, ahead of the ungrouped fields, so the order a card is
 *  read, landed in and reviewed in is the order it is drawn in. A title is one line whatever
 *  shape a field of its name declares. */
export function titleFirst(sections: GroupSection[]): GroupSection[] {
	const title = sections.flatMap((s) => s.fields).find((f) => f.name === TITLE);
	if (title?.control !== 'prose') return sections;
	return [
		{ group: undefined, label: '', fields: [{ ...title, inline: true, paragraphs: false }] },
		...sections
			.map((s) => ({ ...s, fields: s.fields.filter((f) => f !== title) }))
			.filter((s) => s.fields.length)
	];
}

export function bodyEnabled(cardSchema: QuillCardSchema | undefined): boolean {
	return cardSchema === undefined || cardSchema.body != null;
}

/** The kind `# ` starts: a quill's only kind, where a card of it is what a heading is, a printed
 *  title and the text under it with no field between them. */
export function sectionKind(schema: Readonly<Record<string, QuillCardSchema>>): string | undefined {
	const kinds = Object.keys(schema).filter((kind) => kind !== 'document');
	const only = kinds.length === 1 ? schema[kinds[0]!] : undefined;
	const fields = Object.keys(only?.fields ?? {});
	return only?.title && only.body != null && fields.length === 1 ? kinds[0] : undefined;
}

// ── Session identity ─────────────
// Cards are positional in the content and `doc.cards` re-allocates on each read,
// so a stable card-instance key cannot be the card object (a fresh object every
// derive): it is a session id held in a parallel array, reordered in lockstep
// with the structure ops and resolved to an index only at the mutation boundary.

/**
 * A monotonic per-session id source of opaque strings. An id resolves to its index by
 * `ids.indexOf(id)` at the mutation boundary, never cached.
 */
export class IdSeq {
	#n = 0;
	next(): string {
		return `c${this.#n++}`;
	}
	/** `count` fresh ids, in order. */
	take(count: number): string[] {
		return Array.from({ length: count }, () => this.next());
	}
}

/** Write `card` into `target` at `at`, under its `$id` where no card there holds that one and
 *  the document takes it, else under one the document mints. Throws where the card cannot be
 *  written. */
export function placeCardInto(target: Document, card: Card, at: number): void {
	const { id, ...bare } = card;
	const free =
		id !== undefined &&
		!Array.from({ length: target.cardCount }, (_, k) => target.cardId(k)).includes(id);
	try {
		target.unchecked.insertCard(free ? card : bare, at);
	} catch (e) {
		if (!free) throw e;
		target.unchecked.insertCard(bare, at);
	}
}
