// The document's one history: every edit the editor lands is a step here, whatever control
// made it, and undo takes the latest back.
//
// A step is the document before the edit and after it, as the editor keys it: the order of the
// cards, and each card's values by name. An untouched value is the same object on both sides,
// so a step costs what it changed. Taking a step back writes only what the two sides differ in,
// and keeps what another writer has changed since (`merge.ts`). A step that meets their change
// is passed over whole for the one before it, and on the way forward ends the redo.
//
// No leaf and no list keeps a history of its own, since a control that unmounts would take its
// steps with it. A card keeps its session key when an undo puts it back, so the steps made in
// it before it was deleted still find it.
import type { Card, Content, PathStep } from '@quillmark/wasm';
import { valueEqual } from '../core/codec/reconcile.js';
import { fieldValues } from './structure.js';

/** The name a card's body is kept under, which no field has. */
export const BODY = '';

/** A card as a step holds it. */
export interface CardShot {
	readonly card: Card;
	readonly values: Readonly<Record<string, unknown>>;
}

/** The document as a step holds it: the stack's order, and each card by its session key, the
 *  document card under `document`. */
export interface Shot {
	readonly order: readonly string[];
	readonly cards: ReadonlyMap<string, CardShot>;
}

/** Where the writer was. */
export interface Spot {
	readonly card: string;
	readonly name: string;
	/** The way down to a row or a cell of the field. */
	readonly steps?: readonly PathStep[];
	readonly pos?: number;
}

export interface Step {
	readonly before: Shot;
	after: Shot;
	/** Where the writer was as the edit was made, and after it. */
	readonly from?: Spot;
	to?: Spot;
	/** What else the step did, taken back and made again with it: a review answer. */
	readonly undone: (() => void)[];
	readonly redone: (() => void)[];
}

/** How an edit joins the step before it. */
export interface Landed {
	/** The text typed into, for an edit that is typing. */
	typed?: Spot;
	from?: Spot;
	/** The edit is a review answer's, which {@link Timeline.tie} then ties. */
	answer?: boolean;
}

/** How long a pause in the typing starts a new step. */
export const PAUSE_MS = 500;
/** How many steps are kept. */
const DEPTH = 200;

export interface Timeline {
	readonly canUndo: boolean;
	readonly canRedo: boolean;
	/** The document as the timeline last saw it. */
	readonly shot: Shot;
	/** An edit of the writer's landed, leaving the document as `next`. */
	record(next: Shot, how?: Landed): void;
	/** Another writer, or the host, changed the document to `next`. */
	follow(next: Shot): void;
	/** Every edit `run` lands is one step. */
	group<T>(run: () => T): T;
	/** Tie a side of the edit just recorded to its step, or to a step of its own where it
	 *  changed nothing. */
	tie(undone: () => void, redone: () => void): void;
	/** The caret came to rest at `spot`, after the edit just recorded where there was one. */
	rest(spot: Spot): void;
	/** Take the latest step that `apply` moves back, or forward with `redo`. `apply` answers whether
	 *  it moved the document, and `undefined` where the step no longer stands. `read` is the document
	 *  afterwards. */
	travel(
		redo: boolean,
		apply: (step: Step, from: Shot, to: Shot) => boolean | undefined,
		read: () => Shot
	): Step | undefined;
	/** Whether a step back, or forward with `redo`, has anything `stands` answers true for. */
	can(redo: boolean, stands: (step: Step, from: Shot, to: Shot) => boolean): boolean;
}

export function createTimeline(
	seed: Shot,
	{
		changed = () => {},
		now = () => performance.now(),
		joining = () => false
	}: { changed?: () => void; now?: () => number; joining?: () => boolean } = {}
): Timeline {
	let shot = seed;
	let done: Step[] = [];
	let undone: Step[] = [];
	let grouping = 0;
	/** The step the group in hand records into. */
	let grouped: Step | undefined;
	/** The typing the latest step may still take: where, when, and the text around the caret. */
	let run: Run | undefined;
	let travelling = false;
	/** The step an answer just wrote, not yet tied. */
	let answers: Step | undefined;

	const push = (step: Step): void => {
		done = [...done.slice(1 - DEPTH), step];
		undone = [];
		if (grouping) grouped = step;
	};
	const self: Timeline = {
		get canUndo() {
			return done.length > 0;
		},
		get canRedo() {
			return undone.length > 0;
		},
		get shot() {
			return shot;
		},
		record(next, { typed, from, answer } = {}) {
			if (travelling) return;
			const before = shot;
			if (same(before, next)) return;
			shot = next;
			const at = now();
			const edit = typed && textEdit(valueAt(before, typed), valueAt(next, typed));
			const top = done.at(-1);
			const joins =
				!!top &&
				(joining() ||
					(grouping ? grouped === top : !!run && !!edit && continues(run, typed!, edit, at)));
			if (joins) {
				top!.after = next;
				undone = [];
			} else push({ before, after: next, from, undone: [], redone: [] });
			answers = answer ? done.at(-1) : undefined;
			run = edit && typed ? { spot: typed, at, edit } : undefined;
			changed();
		},
		follow(next) {
			if (travelling) return;
			shot = next;
			run = undefined;
		},
		group(inner) {
			if (!grouping++) grouped = undefined;
			try {
				return inner();
			} finally {
				if (!--grouping) {
					grouped = undefined;
					run = undefined;
				}
			}
		},
		tie(back, again) {
			if (travelling) return;
			const top = (grouping ? grouped : undefined) ?? answers;
			answers = undefined;
			const step = top ?? { before: shot, after: shot, undone: [], redone: [] };
			step.undone.unshift(back);
			step.redone.push(again);
			if (!top) push(step);
			run = undefined;
			changed();
		},
		rest(spot) {
			const top = done.at(-1);
			if (top && top.after === shot && !undone.length) top.to = spot;
		},
		travel(redo, apply, read) {
			if (travelling) return undefined;
			travelling = true;
			run = undefined;
			let taken: Step | undefined;
			try {
				for (;;) {
					const step = (redo ? undone : done).at(-1);
					if (!step) break;
					if (redo) undone = undone.slice(0, -1);
					else done = done.slice(0, -1);
					const [from, to] = redo ? [step.before, step.after] : [step.after, step.before];
					const moved = apply(step, from, to);
					// The steps after one that cannot be made again were made over it.
					if (redo && moved === undefined) {
						undone = [];
						break;
					}
					const ties = redo ? step.redone : step.undone;
					if (moved === undefined || (!moved && !ties.length)) continue;
					for (const tie of ties) tie();
					if (redo) done = [...done, step];
					else undone = [...undone, step];
					taken = step;
					break;
				}
			} finally {
				shot = read();
				travelling = false;
			}
			changed();
			return taken;
		},
		can(redo, stands) {
			const steps = redo ? undone : done;
			for (let i = steps.length - 1; i >= 0; i--) {
				const step = steps[i]!;
				const [from, to] = redo ? [step.before, step.after] : [step.after, step.before];
				if (from === shot || stands(step, from, to)) return true;
				if (redo) return false;
			}
			return false;
		}
	};
	return self;
}

/** The document as `prev` with card `key` read again as `card`, a value that reads the same
 *  staying the object it was. */
export function shotWith(prev: Shot, key: string, card: Card): Shot {
	const cards = new Map(prev.cards);
	cards.set(key, cardShot(card, prev.cards.get(key)));
	return { order: prev.order, cards };
}

export function cardShot(card: Card, prev?: CardShot): CardShot {
	const values: Record<string, unknown> = { ...fieldValues(card), [BODY]: card.body };
	if (prev)
		for (const name of Object.keys(values))
			if (Object.hasOwn(prev.values, name) && valueEqual(values[name], prev.values[name]))
				values[name] = prev.values[name];
	return { card, values };
}

/** The names whose values differ between two shots of one card. */
export function changedNames(a: CardShot, b: CardShot): string[] {
	return [...new Set([...Object.keys(a.values), ...Object.keys(b.values)])].filter(
		(name) => !sameToReader(a.values[name], b.values[name])
	);
}

function same(a: Shot, b: Shot): boolean {
	if (a.order.length !== b.order.length || a.order.some((key, i) => key !== b.order[i]))
		return false;
	for (const [key, shot] of b.cards) {
		const was = a.cards.get(key);
		if (was === shot) continue;
		if (!was || was.card.kind !== shot.card.kind || changedNames(was, shot).length) return false;
	}
	return true;
}

const valueAt = (shot: Shot, { card, name }: Spot): unknown => shot.cards.get(card)?.values[name];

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

/** The one text an edit changed, by its way down from the field, and where in the text as the edit
 *  left it. `undefined` where the edit changed more than a text, or parted or joined its blocks,
 *  which is a step of its own. */
function textEdit(was: unknown, now: unknown, way = ''): TextEdit | undefined {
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
interface TextEdit {
	readonly way: string;
	readonly start: number;
	readonly end: number;
}

/** The span of `b` that is not `a`'s. */
export function changedSpan(a: string, b: string): { start: number; end: number } {
	const least = Math.min(a.length, b.length);
	let start = 0;
	while (start < least && a[start] === b[start]) start++;
	let tail = 0;
	while (tail < least - start && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	return { start, end: b.length - tail };
}

function continues(run: Run, typed: Spot, edit: TextEdit, at: number): boolean {
	return (
		run.spot.card === typed.card &&
		run.spot.name === typed.name &&
		run.edit.way === edit.way &&
		at - run.at < PAUSE_MS &&
		edit.start <= run.edit.end + 1 &&
		edit.end >= run.edit.end - 1
	);
}
interface Run {
	readonly spot: Spot;
	readonly at: number;
	readonly edit: TextEdit;
}
