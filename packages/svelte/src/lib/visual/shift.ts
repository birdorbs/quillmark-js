// Moving a stored change past an edit another writer has made since: what was to be done at a
// place in the text is done where that place now is.
//
// An insert goes back where its place moved to. A delete takes only what is still there of what
// it was to take, and nothing written since between. A block, an island or a container the other
// writer has changed stays as they left it.
import type { Change, Content } from '@quillmark/wasm';
import type { Delta } from '../core/codec/positions.js';
import { valueEqual } from '../core/codec/reconcile.js';
import { changedSpan } from './merge.js';

type Ops = Delta['ops'];
type Op = Ops[number];
type Step = Change['steps'][number];
type Splice = Extract<Step, { splice: unknown }>['splice'];

/** What another writer did to a text. */
export interface Outside {
	readonly delta: Delta;
	/** The blocks, containers and islands they changed, by id. */
	readonly ids: ReadonlySet<string>;
	/** The change to each text inside an island, by {@link slotKey}. */
	readonly slots: ReadonlyMap<string, Outside>;
}

export const slotKey = (island: string, slot: string): string => `${island}\n${slot}`;

/** What took `was` to `now`, `delta` where the writer named it. */
export function outsideOf(was: Content, now: Content, delta?: Delta): Outside {
	const ids = new Set<string>();
	const moved = <T extends { id: string }>(a: readonly T[] = [], b: readonly T[] = []): T[] => {
		const held = new Map(a.map((x) => [x.id, x]));
		return b.filter((x) => held.has(x.id) && !valueEqual(held.get(x.id), x));
	};
	for (const { id } of moved(was.blocks, now.blocks)) ids.add(id);
	for (const { id } of moved(was.containers, now.containers)) ids.add(id);
	const slots = new Map<string, Outside>();
	for (const island of moved(was.islands, now.islands)) {
		const old = was.islands!.find((x) => x.id === island.id)!;
		if (!valueEqual(old.props, island.props)) ids.add(island.id);
		for (const [slot, text] of Object.entries(island.slots ?? {})) {
			const before = old.slots?.[slot];
			if (before && !valueEqual(before, text))
				slots.set(slotKey(island.id, slot), outsideOf(before, text));
		}
	}
	return { delta: delta ?? deltaBetween(was.text, now.text), ids, slots };
}

export const isNothing = ({ delta, ids, slots }: Outside): boolean =>
	!delta.ops.some((op) => !('retain' in op)) && !ids.size && !slots.size;

/** The one stretch `b` holds other than as `a` did, as a delta. */
function deltaBetween(a: string, b: string): Delta {
	const { start, end } = changedSpan(a, b);
	return deltaAt(start, end - b.length + a.length - start, b.slice(start, end));
}
const deltaAt = (at: number, gone: number, insert: string): Delta => ({
	ops: [
		...(at ? [{ retain: at }] : []),
		...(insert ? [{ insert }] : []),
		...(gone ? [{ delete: gone }] : [])
	]
});

/** What `change` undone does, step by step: the edits that part the text it leaves from the text it
 *  was made over. */
export function reversed(change: Change): Outside[] {
	return change.steps.toReversed().flatMap((step): Outside[] => {
		if ('nested' in step) {
			const { island, slot, change: inner } = step.nested;
			return reversed(inner).map((o) => ({
				delta: { ops: [] },
				ids: new Set(),
				slots: new Map([[slotKey(island, slot), o]])
			}));
		}
		const [at, gone, came] =
			'splice' in step
				? [step.splice.at, step.splice.insert.length, step.splice.delete ?? '']
				: 'island' in step && 'at' in step.island
					? [step.island.at, 1, '']
					: [];
		return at === undefined
			? []
			: [{ delta: deltaAt(at, gone!, came!), ids: new Set(), slots: new Map() }];
	});
}

/** `change` as it reads once `o` is made, and `o` as it reads once that is. */
export function shifted(change: Change, o: Outside): [Change, Outside] {
	let { delta, slots } = o;
	const steps: Step[] = [];
	for (const step of change.steps) {
		if ('splice' in step) {
			const { at, delete: gone = '', insert } = step.splice;
			steps.push(...shiftedSplice(step.splice, delta));
			delta = after(delta, deltaAt(at, gone.length, insert));
		} else if ('island' in step && 'at' in step.island) {
			const { at } = step.island;
			steps.push({ island: { ...step.island, at: placed(delta, at, -1) } });
			delta = after(delta, deltaAt(at, 0, '\uFFFC'));
		} else if ('mark' in step) {
			const { quote: _, ...mark } = step.mark;
			const [start, end] = [placed(delta, mark.start, 1), placed(delta, mark.end, -1)];
			if (start < end) steps.push({ mark: { ...mark, start, end } });
		} else if ('anchor' in step && !('remove' in step.anchor)) {
			const { quote: _, ...anchor } = step.anchor;
			const start = placed(delta, anchor.start, 1);
			const end = Math.max(start, placed(delta, anchor.end, -1));
			steps.push({ anchor: { ...anchor, start, end } });
		} else if ('nested' in step) {
			const key = slotKey(step.nested.island, step.nested.slot);
			const inner = slots.get(key);
			if (!inner) {
				steps.push(step);
				continue;
			}
			const [moved, rest] = shifted(step.nested.change, inner);
			if (moved.steps.length) steps.push({ nested: { ...step.nested, change: moved } });
			slots = new Map(slots).set(key, rest);
		} else if (!o.ids.has(named(step))) steps.push(step);
	}
	return [{ steps }, { delta, ids: o.ids, slots }];
}

const named = (step: Step): string =>
	'setBlock' in step
		? step.setBlock.id
		: 'container' in step
			? step.container.id
			: 'island' in step && 'id' in step.island
				? step.island.id
				: '';

/** Where offset `at` lands: past what was inserted there for `side` 1, before it for -1. */
export function placed({ ops }: Delta, at: number, side: 1 | -1): number {
	let from = 0;
	let out = 0;
	for (const op of ops) {
		if ('insert' in op) {
			if (from === at && side < 0) return out;
			out += op.insert.length;
			continue;
		}
		const size = 'retain' in op ? op.retain : op.delete;
		if (at < from + size) return 'retain' in op ? out + at - from : out;
		from += size;
		if ('retain' in op) out += size;
	}
	return out + at - from;
}

function shiftedSplice(splice: Splice, delta: Delta): Step[] {
	const { at, delete: gone = '', insert, removed: _, ...held } = splice;
	const own = after(deltaAt(at, gone.length, insert), delta, true);
	const steps: Step[] = [];
	const alive = [...kept(gone, at, delta)];
	let pos = 0;
	const edits = own.ops.slice();
	if (edits[0] && 'retain' in edits[0]) pos = (edits.shift() as { retain: number }).retain;
	// What it takes and what it puts back are one splice still.
	if (alive.length === gone.length && !edits.some((op) => 'retain' in op))
		return [{ splice: { ...held, at: pos, delete: gone, insert } }];
	for (const op of edits) {
		if ('retain' in op) pos += op.retain;
		else if ('insert' in op) {
			steps.push({ splice: { ...held, at: pos, insert } });
			pos += insert.length;
		} else {
			const text = alive.splice(0, op.delete).join('');
			steps.push({ splice: { at: pos, delete: text, insert: '' } });
		}
	}
	return steps;
}

/** The units of `text`, which stood at `at`, that `delta` leaves. */
function* kept(text: string, at: number, { ops }: Delta): Generator<string> {
	let from = 0;
	for (const op of [...ops, { retain: Infinity }]) {
		if ('insert' in op) continue;
		const size = 'retain' in op ? op.retain : op.delete;
		if ('retain' in op)
			yield* text.slice(Math.max(0, from - at), Math.max(0, from + size - at)).split('');
		from += size;
	}
}

/** `a` as it reads once `b`, made over the same text, is; `first` puts `a`'s insert ahead of `b`'s
 *  at one place. */
function after(a: Delta, b: Delta, first = false): Delta {
	const [left, right] = [a.ops.slice(), b.ops.slice()];
	const out: Op[] = [];
	const put = (op: Op): void => {
		const last = out.at(-1);
		if (last && 'retain' in last && 'retain' in op)
			out[out.length - 1] = { retain: last.retain + op.retain };
		else if (last && 'delete' in last && 'delete' in op)
			out[out.length - 1] = { delete: last.delete + op.delete };
		else out.push(op);
	};
	while (left.length) {
		const [x, y] = [left[0]!, right[0]];
		if ('insert' in x && (first || !y || !('insert' in y))) {
			put(x);
			left.shift();
		} else if (!y) {
			put(x);
			left.shift();
		} else if ('insert' in y) {
			put({ retain: y.insert.length });
			right.shift();
		} else if (!('insert' in x)) {
			const n = Math.min(size(x), size(y));
			if ('retain' in y) put('retain' in x ? { retain: n } : { delete: n });
			cut(left, n);
			cut(right, n);
		}
	}
	return { ops: out };
}
const size = (op: Op): number =>
	'retain' in op ? op.retain : 'delete' in op ? op.delete : op.insert.length;
function cut(ops: Op[], n: number): void {
	const op = ops[0]!;
	const left = size(op) - n;
	if (left) ops[0] = 'retain' in op ? { retain: left } : { delete: left };
	else ops.shift();
}
