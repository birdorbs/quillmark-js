// Putting one side of an edit to a value back where another writer has changed the value since:
// their change kept, and the edit's side put back beside it, a row of a list and a member of a
// record at a time. Two changes that meet have no such value.
import type { Change, Content } from '@quillmark/wasm';
import { valueEqual } from '../core/codec/reconcile.js';

/** `change` made to `content`, `undefined` where it cannot be. */
export type Edit = (content: Content, change: Change) => Content | undefined;

type Merged = { value: unknown } | undefined;

/** What going from `from` to `to` makes of `held`, `undefined` where it meets another change. */
export function merge(held: unknown, from: unknown, to: unknown, edit: Edit): Merged {
	if (sameToReader(held, from)) return { value: to };
	if (sameToReader(from, to) || sameToReader(held, to)) return { value: held };
	if (isContent(held) && isContent(from) && isContent(to)) return mergeText(held, from, to, edit);
	if (Array.isArray(held) && Array.isArray(from) && Array.isArray(to))
		return mergeRows(held, from, to, edit);
	if (isRecord(held) && isRecord(from) && isRecord(to)) {
		const out: Record<string, unknown> = {};
		for (const key of new Set([...Object.keys(held), ...Object.keys(from), ...Object.keys(to)])) {
			const member = merge(held[key], from[key], to[key], edit);
			if (!member) return undefined;
			if (member.value !== undefined) out[key] = member.value;
		}
		return { value: out };
	}
	return undefined;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === 'object' && !Array.isArray(v) && !isContent(v);

function mergeRows(held: unknown[], from: unknown[], to: unknown[], edit: Edit): Merged {
	if (held.length === from.length && from.length === to.length) {
		const rows = held.map((row, i) => merge(row, from[i], to[i], edit));
		if (rows.every((row) => row !== undefined)) return { value: rows.map((row) => row!.value) };
	}
	const [ours, theirs] = [spanOf(from, to), spanOf(from, held)];
	const at = placeOf(ours, theirs, held.length - from.length);
	if (at === undefined) return undefined;
	const value = held.slice();
	value.splice(at, ours.end - ours.start, ...to.slice(ours.start, ours.now));
	return { value };
}

interface Span {
	readonly start: number;
	readonly end: number;
	readonly now: number;
}
/** The rows of `a` that `b` holds other than as they were, and where they end in `b`. */
function spanOf(a: unknown[], b: unknown[]): Span {
	const least = Math.min(a.length, b.length);
	let start = 0;
	while (start < least && sameToReader(a[start], b[start])) start++;
	let tail = 0;
	while (tail < least - start && sameToReader(a[a.length - 1 - tail], b[b.length - 1 - tail]))
		tail++;
	return { start, end: a.length - tail, now: b.length - tail };
}
/** Where `ours` starts once `theirs` is made, `undefined` where the two meet. */
function placeOf(ours: Span, theirs: Span, grown: number): number | undefined {
	if (ours.end <= theirs.start) return ours.start;
	return theirs.end <= ours.start ? ours.start + grown : undefined;
}

function mergeText(held: Content, from: Content, to: Content, edit: Edit): Merged {
	if (from.text === to.text) {
		if (!valueEqual({ ...from, islands: [] }, { ...to, islands: [] })) return undefined;
		const islands = merge(held.islands, from.islands, to.islands, edit);
		return islands && { value: { ...held, islands: islands.value } };
	}
	const textSpan = (b: Content): Span => {
		const { start, end } = changedSpan(from.text, b.text);
		return { start, end: end - b.text.length + from.text.length, now: end };
	};
	const [ours, theirs] = [textSpan(to), textSpan(held)];
	const change = (at: number): Change => ({ steps: [spliceOf(from, to, ours, at)] });
	const alone = edit(from, change(ours.start));
	if (!alone || !sameToReader(alone, to)) return undefined;
	const at = placeOf(ours, theirs, held.text.length - from.text.length);
	if (at === undefined) return undefined;
	const value = edit(
		held,
		from.text === '' ? { steps: [aheadOf(held, spliceOf(from, to, ours, 0))] } : change(at)
	);
	return value && { value };
}

type Splice = Extract<Change['steps'][number], { splice: unknown }>;

function spliceOf(from: Content, to: Content, { start, end, now }: Span, at: number): Splice {
	const insert = to.text.slice(start, now);
	const before = (mark: string) => to.text.slice(0, start).split(mark).length - 1;
	const count = (mark: string) => insert.split(mark).length - 1;
	const fresh = <T extends { id: string }>(items: readonly T[] = []): T[] =>
		items.map((item) => ({ ...item, id: `?${item.id}` }));
	const [blocks, islands] = [before('\n') + 1, before('\uFFFC')];
	return {
		splice: {
			at,
			delete: from.text.slice(start, end),
			insert,
			marks: (to.marks ?? [])
				.filter((m) => m.start < now && m.end > start)
				.map((m) => ({
					...m,
					start: Math.max(m.start, start) - start,
					end: Math.min(m.end, now) - start
				})),
			blocks: fresh(to.blocks.slice(blocks, blocks + count('\n'))),
			islands: fresh(to.islands?.slice(islands, islands + count('\uFFFC')))
		}
	};
}
/** `step`, over text another writer began where there was none, as lines of its own above it. */
function aheadOf(held: Content, { splice }: Splice): Splice {
	const block = { ...held.blocks[0]!, id: '?below' };
	return {
		splice: {
			...splice,
			insert: `${splice.insert}\n`,
			blocks: [...(splice.blocks ?? []), block]
		}
	};
}

export const isContent = (v: unknown): v is Content =>
	!!v && typeof v === 'object' && Array.isArray((v as Content).blocks);

/** Whether two values are one to who reads them: a block's id is the store's name for it, which
 *  a write of the same words may move. */
export function sameToReader(a: unknown, b: unknown): boolean {
	if (valueEqual(a, b)) return true;
	return isContent(a) && isContent(b) && a.text === b.text && valueEqual(unnamed(a), unnamed(b));
}

/** `content` with each block's and container's id its place in the order they are met. */
function unnamed(content: Content): unknown {
	const names = new Map<string, number>();
	const place = (id: string): number => {
		if (!names.has(id)) names.set(id, names.size);
		return names.get(id)!;
	};
	const walk = (v: unknown, key?: string): unknown => {
		if (Array.isArray(v))
			return v.map((x) => (key === 'path' && typeof x === 'string' ? place(x) : walk(x, key)));
		if (!v || typeof v !== 'object') return v;
		return Object.fromEntries(
			Object.entries(v).map(([k, x]) => [
				k,
				k === 'id' && typeof x === 'string' ? place(x) : walk(x, k)
			])
		);
	};
	return walk({ blocks: content.blocks, containers: content.containers ?? [], ...rest(content) });
}
const rest = ({ marks = [], anchors = [], islands = [] }: Content) => ({ marks, anchors, islands });

/** The span of `b` that is not `a`'s. */
export function changedSpan(a: string, b: string): { start: number; end: number } {
	const least = Math.min(a.length, b.length);
	let start = 0;
	while (start < least && a[start] === b[start]) start++;
	let tail = 0;
	while (tail < least - start && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	return { start, end: b.length - tail };
}

/** The one text an edit changed, by its way down from the field, and where in the text as the edit
 *  left it. `undefined` where the edit changed more than a text, or parted or joined its blocks,
 *  which is a step of its own. */
export function textEdit(was: unknown, now: unknown, way = ''): TextEdit | undefined {
	if (typeof (was ?? '') === 'string' && typeof (now ?? '') === 'string')
		return { way, ...changedSpan((was as string) ?? '', (now as string) ?? '') };
	if (isContent(now) || isContent(was)) {
		const [a, b] = [was, now].map((v) => (isContent(v) ? v : undefined));
		if ((a?.blocks.length ?? 1) !== (b?.blocks.length ?? 1)) return undefined;
		// The words stand: typing in a table's cell, or a mark or a block's kind, which no typing
		// makes.
		if (a && b && a.text === b.text)
			return valueEqual({ ...a, islands: [] }, { ...b, islands: [] })
				? textEdit(a.islands, b.islands, `${way}/islands`)
				: undefined;
		return { way, ...changedSpan(a?.text ?? '', b?.text ?? '') };
	}
	if (!was || !now || typeof was !== 'object' || typeof now !== 'object') return undefined;
	const [a, b] = [was, now] as Record<string, unknown>[];
	const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
	if (Array.isArray(was) && was.length !== (now as unknown[]).length) return undefined;
	const moved = keys.filter((key) => !valueEqual(a[key], b[key]));
	return moved.length === 1
		? textEdit(a[moved[0]!], b[moved[0]!], `${way}/${moved[0]}`)
		: undefined;
}
export interface TextEdit {
	readonly way: string;
	readonly start: number;
	readonly end: number;
}
