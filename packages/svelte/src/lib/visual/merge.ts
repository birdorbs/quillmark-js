// What taking a step back writes where another writer has been since: their change kept, and the
// step's side put back beside it. Two changes that meet have no such value, and the step stands
// aside for theirs.
import type { Change, Content } from '@quillmark/wasm';
import { valueEqual } from '../core/codec/reconcile.js';
import { changedNames, changedSpan, isContent, sameToReader, type Shot } from './timeline.js';

/** `change` made to `content`, `undefined` where it cannot be. */
export type Edit = (content: Content, change: Change) => Content | undefined;

export interface Plan {
	/** The step changes the document as it stands. */
	readonly moves: boolean;
	readonly writes: readonly { card: string; name: string; value: unknown }[];
}

/** What going from `from` to `to` writes over `held`, `undefined` where any part of it meets
 *  another writer's change: half a step would lose what it moved from one place to another. `whole`
 *  off, a part that meets one is left out, and theirs stands there. */
export function planStep(
	held: Shot,
	from: Shot,
	to: Shot,
	edit: Edit,
	whole = true
): Plan | undefined {
	let moves = false;
	const writes: { card: string; name: string; value: unknown }[] = [];
	for (const id of from.order) {
		const now = held.cards.get(id);
		if (to.cards.has(id) || !now) continue;
		if (changedNames(now, from.cards.get(id)!).length) return undefined;
		moves = true;
	}
	for (const [card, want] of to.cards) {
		const left = from.cards.get(card);
		const now = held.cards.get(card);
		if (left === want) continue;
		if (!left) {
			moves ||= !now;
			continue;
		}
		const names = changedNames(left, want);
		const retyped = left.card.kind !== want.card.kind;
		if (!names.length && !retyped) continue;
		if (!now || (retyped && now.card.kind !== left.card.kind)) {
			if (whole) return undefined;
			continue;
		}
		moves ||= retyped;
		for (const name of names) {
			const merged = merge(now.values[name], left.values[name], want.values[name], edit);
			if (!merged) {
				if (whole) return undefined;
				continue;
			}
			moves ||= !sameToReader(merged.value, now.values[name]);
			writes.push({ card, name, value: merged.value });
		}
	}
	const both = (order: readonly string[]) =>
		order.filter((id) => from.cards.has(id) && to.cards.has(id) && held.cards.has(id)).join();
	moves ||= both(from.order) !== both(to.order) && both(held.order) !== both(to.order);
	return { moves, writes };
}

type Merged = { value: unknown } | undefined;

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
