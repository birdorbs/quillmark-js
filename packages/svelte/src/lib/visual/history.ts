// The document's one history: every edit the editor makes is a step here, whatever control made
// it, and undo takes the latest back.
//
// A step holds what takes it back, part by part. A text's part is the change that reverses the
// edit, as its write answered it; a field's is the value on either side; a card's is the card, or
// its place in the stack. Taking a step back runs its parts, and the step that makes it again is
// built from what running them did.
//
// Another writer's edit to a text moves every change kept for that text past it (`shift.ts`), so a
// step always reads against the document as it stands. Before a change runs, the text's hash is
// checked against the last one seen: a write nobody reported is found there, and moved past first.
// A field's value is merged with what others made of it (`merge.ts`) as its part runs.
//
// A step is made whole or not at all. One that meets another writer's change is passed over for
// the one before it, and on the way forward ends the redo.
//
// Cards are held by session key, which a card keeps when an undo puts it back, so the steps made in
// it before it was deleted still find it.
import type { Addr, Card, Change, Content, Document, PathStep, Receipt } from '@quillmark/wasm';
import { mapThroughDelta, type Delta } from '../core/codec/positions.js';
import { valueEqual } from '../core/codec/reconcile.js';
import type { Changed } from '../core/codec/field.js';
import { isContent, merge, sameToReader, textEdit, type Edit, type TextEdit } from './merge.js';
import { isNothing, outsideOf, reversed, shifted, type Outside } from './shift.js';
import { fieldValues } from './structure.js';

/** The name a card's body is kept under, which no field has. */
export const BODY = '';
/** The key the document's own card is held under. */
export const DOCUMENT = 'document';

/** Where the writer was. */
export interface Spot {
	readonly card: string;
	readonly name: string;
	/** The way down to a row or a cell of the field. */
	readonly steps?: readonly PathStep[];
	readonly pos?: number;
	/** The edit put the focus here itself, on what a redo of it lands on again. */
	readonly landed?: Landed;
}
/** What holds the focus at a {@link Spot}: a control of the row `steps` names, by its selector, or
 *  a cell of a table in the text. Neither is the place itself. */
export interface Landed {
	readonly control?: string;
	readonly cell?: string;
}

/** One thing running a step does. */
type Part =
	| { readonly kind: 'text'; readonly card: string; readonly name: string; change: Change }
	| {
			readonly kind: 'value';
			readonly card: string;
			readonly name: string;
			from: unknown;
			readonly to: unknown;
			/** What the text read as where `to` stores none: a field's default, or an authored string. */
			readonly read?: Content;
	  }
	| {
			readonly kind: 'insert';
			readonly card: string;
			readonly held: Card;
			readonly order: readonly string[];
	  }
	| { readonly kind: 'remove'; readonly card: string; held: Card }
	| {
			readonly kind: 'move';
			readonly card: string;
			readonly from: readonly string[];
			readonly to: readonly string[];
	  }
	| { readonly kind: 'retype'; readonly card: string; readonly from: string; readonly to: string }
	| {
			readonly kind: 'label';
			readonly card: string;
			readonly from: string | undefined;
			readonly to: string | undefined;
	  };

interface Step {
	/** In the order they run. */
	parts: Part[];
	/** Where the writer was on the side running the step leaves from, and on the side it goes to. */
	here?: Spot;
	there?: Spot;
	/** What else the step does, a review answer's side, with the document's. */
	ties: { back: () => void; again: () => void }[];
}

/** The document and its cards as the history runs steps on them. */
export interface Held {
	readonly doc: Document;
	/** The cards' keys in the stack's order. */
	order(): readonly string[];
	stored(addr: Addr): unknown;
	store(addr: Addr, value: unknown): void;
	insert(key: string, card: Card, at: number): void;
	remove(key: string): void;
	move(key: string, at: number): void;
	retype(key: string, kind: string): void;
	label(key: string, label: string | undefined): void;
}

/** What a step taken did to the document. */
export interface Taken {
	/** Where the writer was, on the side the step went to. */
	readonly spot?: Spot;
	readonly changes: readonly { card: string; name: string; was: unknown; now: unknown }[];
	/** What it did to the stack, in order. */
	readonly cards: readonly (
		| { op: 'insert'; key: string; at: number }
		| { op: 'remove'; key: string; at: number }
		| { op: 'move'; key: string; from: number; to: number }
		| { op: 'retype'; key: string; at: number }
	)[];
}

/** How an edit joins the step before it. */
export interface How {
	/** The edit is typing. */
	typing?: boolean;
	from?: Spot;
	/** What a text read as before the edit, where its field stored none. */
	read?: Content;
	/** The edit is a review answer's, which {@link History.tie} then ties. */
	answer?: boolean;
}

/** How long a pause in the typing starts a new step. */
export const PAUSE_MS = 500;
/** How many steps are kept. */
const DEPTH = 1000;
/** The longest change the document applies: a text rewritten past it is kept whole. */
const MAX_STEPS = 16384;

export interface History {
	/** A text was changed in place. */
	wrote(card: string, name: string, wrote: Changed, how?: How): void;
	/** A field went from `was` to what it holds now. */
	set(card: string, name: string, was: unknown, how?: How): void;
	inserted(card: string, how?: How): void;
	/** `held` left the stack, which stood in `order`. */
	removed(card: string, held: Card, order: readonly string[], how?: How): void;
	moved(card: string, order: readonly string[], how?: How): void;
	retyped(card: string, was: string, how?: How): void;
	/** A card was given the label a reference names it by, or lost it. */
	labelled(card: string, was: string | undefined, how?: How): void;
	/** Another writer changed a text, by `delta` where it is known. */
	heard(card: string, name: string, delta?: Delta): void;
	/** Every edit `run` makes is one step. */
	group<T>(run: () => T): T;
	/** Tie a side of the edit just made to its step, or to a step of its own where it changed
	 *  nothing. */
	tie(back: () => void, again: () => void): void;
	/** The caret came to rest at `spot`, after the edit just made where there was one. Where the
	 *  edit landed itself, that holds over wherever the caret goes next. */
	rest(spot: Spot): void;
	/** Take the latest step back, or forward with `redo`: with `within`, only one that is that
	 *  field's alone. */
	travel(redo: boolean, within?: { card: string; name: string }): Taken | undefined;
	/** Whether {@link travel} has anything to do. */
	can(redo: boolean): boolean;
}

export function createHistory(
	held: Held,
	{
		changed = () => {},
		follow = () => {},
		refused = () => {},
		now = () => performance.now(),
		joining = () => false
	}: {
		changed?: () => void;
		/** A step was made, whose ties run next. */
		follow?: (taken: Taken) => void;
		/** The document refused a part of a step. */
		refused?: (error: unknown) => void;
		now?: () => number;
		joining?: () => boolean;
	} = {}
): History {
	const { doc } = held;
	const done: Step[] = [];
	const undone: Step[] = [];
	/** Each text the steps hold a change to, as last seen. */
	const seen = new Map<string, { value: Content; hash: string }>();
	let grouping = 0;
	/** The step the group in hand makes. */
	let grouped: Step | undefined;
	/** The typing the latest step may still take. */
	let run: Run | undefined;
	let travelling = false;
	/** The step an answer just made, not yet tied. */
	let answers: Step | undefined;
	/** The latest step's edit is the writer's last. */
	let latest = false;

	// ── Reading ─────────────────────────────────────────────────────────────────
	const indexOf = (card: string): number => held.order().indexOf(card);
	const standing = (card: string): boolean => card === DOCUMENT || indexOf(card) >= 0;
	function addrOf(card: string, name: string): Addr {
		const field = name === BODY ? {} : { field: name };
		return card === DOCUMENT ? field : { card: doc.cardId(indexOf(card)), ...field };
	}
	const cardOf = (card: string): Card =>
		card === DOCUMENT ? doc.documentCard : doc.card(indexOf(card));
	const see = (card: string, name: string, value: Content, hash: string): void => {
		seen.set(keyOf(card, name), { value, hash });
	};

	// ── Moving changes past an edit they did not make ───────────────────────────
	/** Move what `steps` keep for a text, the last first, past `o`, or drop it where `o` is
	 *  `undefined`: the text they were made over is gone. */
	function pass(steps: readonly Step[], card: string, name: string, o: Outside | undefined): void {
		const here = (spot: Spot | undefined): Spot | undefined =>
			o &&
			spot?.pos !== undefined &&
			spot.card === card &&
			spot.name === name &&
			!spot.steps?.length
				? { ...spot, pos: mapThroughDelta(o.delta, spot.pos) }
				: spot;
		for (const step of steps.toReversed()) {
			if (o && isNothing(o)) return;
			step.here = here(step.here);
			for (const part of step.parts) {
				if (part.card !== card || !('name' in part) || part.name !== name) continue;
				// A value put back whole is merged as it runs, and what is under it with it.
				if (part.kind === 'value') return;
				if (o) [part.change, o] = shifted(part.change, o);
				else part.change = { steps: [] };
			}
			step.there = here(step.there);
		}
	}
	function heard(card: string, name: string, delta?: Delta): void {
		const was = seen.get(keyOf(card, name));
		if (!was || !standing(card)) return;
		const addr = addrOf(card, name);
		const value = held.stored(addr);
		if (!isContent(value)) return;
		const o = outsideOf(was.value, value, delta);
		for (const stack of [done, undone]) pass(stack, card, name, o);
		see(card, name, value, doc.hash(addr));
		if (run && !run.edit.way && run.card === card && run.name === name) {
			const [start, end] = [run.edit.start, run.edit.end].map((at) => mapThroughDelta(o.delta, at));
			run = { ...run, edit: { way: '', start: start!, end: end! } };
		}
	}
	/** Find a write to the text that nobody reported. */
	function check(card: string, name: string): void {
		const was = seen.get(keyOf(card, name));
		if (!was || !standing(card)) return;
		const addr = addrOf(card, name);
		if (isContent(held.stored(addr)) && doc.hash(addr) !== was.hash) heard(card, name);
	}
	/** The value the step running left where `to` was to stand: what is kept from before reads
	 *  against `to`. */
	function parted(stack: readonly Step[], card: string, name: string, to: unknown): void {
		const value = held.stored(addrOf(card, name));
		if (isContent(to) && isContent(value)) {
			if (!valueEqual(to, value)) pass(stack, card, name, outsideOf(to, value));
		} else if (!valueEqual(to, value)) pass(stack, card, name, undefined);
	}

	// ── Making ──────────────────────────────────────────────────────────────────
	function make(part: Part, edit: TextEdit | undefined, { from, answer }: How = {}): void {
		if (travelling) return;
		const at = now();
		const top = done.at(-1);
		const joins =
			!!top &&
			(joining() ||
				(grouping ? grouped === top : !!run && !!edit && continues(run, part, edit, at)));
		if (joins) add(top!, part);
		else push({ parts: [part], there: from, ties: [] });
		undone.length = 0;
		answers = answer ? done.at(-1) : undefined;
		run = edit && 'name' in part ? { card: part.card, name: part.name, at, edit } : undefined;
		latest = true;
		changed();
	}
	function push(step: Step): void {
		done.push(step);
		if (done.length > DEPTH) done.shift();
		undone.length = 0;
		if (grouping) grouped = step;
	}
	function add(step: Step, part: Part): void {
		const { parts } = step;
		const inserted = parts.find((p) => p.kind === 'remove' && p.card === part.card);
		if (inserted?.kind === 'remove' && part.kind !== 'insert') {
			inserted.held = cardOf(part.card);
			return;
		}
		if ('name' in part) {
			const whole = parts.find(
				(p) => p.kind === 'value' && p.card === part.card && p.name === part.name
			);
			if (whole?.kind === 'value') {
				whole.from = held.stored(addrOf(part.card, part.name));
				return;
			}
		}
		const first = parts[0];
		if (
			part.kind === 'text' &&
			first?.kind === 'text' &&
			first.card === part.card &&
			first.name === part.name
		) {
			const joined = asOne(part.change, first.change);
			if (joined) {
				first.change = joined;
				return;
			}
		}
		parts.unshift(part);
	}

	// ── Running ─────────────────────────────────────────────────────────────────
	const edit: Edit = (content, change) => {
		const scratch = doc.clone();
		try {
			scratch.replace({}, content);
			scratch.apply({}, change);
			return scratch.documentCard.body;
		} catch {
			return undefined;
		} finally {
			scratch.free();
		}
	};
	/** What a value part makes of what its field holds. */
	function valueOf(part: Part & { kind: 'value' }): { value: unknown; now: unknown } | undefined {
		if (!standing(part.card)) return undefined;
		const now = held.stored(addrOf(part.card, part.name));
		const merged =
			merge(now, part.from, part.to, edit) ?? (part.read && merge(now, part.from, part.read, edit));
		return merged && { ...merged, now };
	}
	/** Whether running `part` stands, and changes anything. */
	function stands(part: Part): boolean | undefined {
		switch (part.kind) {
			case 'text':
				return standing(part.card) ? part.change.steps.length > 0 : undefined;
			case 'value': {
				const to = valueOf(part);
				return to && !sameToReader(to.value, to.now);
			}
			case 'insert':
				return indexOf(part.card) < 0 || undefined;
			case 'remove':
				return (indexOf(part.card) >= 0 && sameCard(cardOf(part.card), part.held)) || undefined;
			case 'move': {
				const at = placeOf(part);
				return at === undefined ? undefined : at !== indexOf(part.card);
			}
			case 'retype':
				return (indexOf(part.card) >= 0 && cardOf(part.card).kind === part.from) || undefined;
			case 'label':
				return (indexOf(part.card) >= 0 && cardOf(part.card).label === part.from) || undefined;
		}
	}
	/** Where a card moved goes back to, `undefined` where another writer has moved it since. */
	function placeOf({ card, from, to }: Part & { kind: 'move' }): number | undefined {
		const order = held.order();
		if (!order.includes(card)) return undefined;
		const both = (list: readonly string[]) =>
			list.filter((key) => from.includes(key) && order.includes(key));
		const above = (list: readonly string[]) => both(list)[both(list).indexOf(card) - 1];
		if (above(from) !== above(order)) return undefined;
		return placeIn(
			to,
			card,
			order.filter((key) => key !== card)
		);
	}
	/** Run `part`, `below` the steps kept under it, and answer the part that runs it back.
	 *  `undefined` where it does not stand. */
	function runPart(part: Part, below: readonly Step[], taken: Draft): Part | undefined {
		if (stands(part) === undefined) return undefined;
		const { card } = part;
		switch (part.kind) {
			case 'text': {
				const { name } = part;
				const addr = addrOf(card, name);
				const was = held.stored(addr);
				if (!part.change.steps.length) return part;
				const { inverse, hash } = doc.apply(addr, part.change, {
					base: seen.get(keyOf(card, name))?.hash
				});
				const value = held.stored(addr) as Content;
				see(card, name, value, hash);
				taken.changed(card, name, was, value);
				return kept(card, name, inverse, value, was);
			}
			case 'value': {
				const { name } = part;
				const to = valueOf(part)!;
				const addr = addrOf(card, name);
				if (!valueEqual(to.value, to.now)) held.store(addr, to.value);
				const value = held.stored(addr);
				if (isContent(value)) see(card, name, value, doc.hash(addr));
				parted(below, card, name, part.to);
				taken.changed(card, name, to.now, value);
				return { kind: 'value', card, name, from: value, to: to.now, read: part.read };
			}
			case 'insert': {
				const at = placeIn(part.order, card, held.order());
				held.insert(card, part.held, at);
				taken.cards.push({ op: 'insert', key: card, at });
				return { kind: 'remove', card, held: cardOf(card) };
			}
			case 'remove': {
				const at = indexOf(card);
				const [was, order] = [cardOf(card), held.order().slice()];
				held.remove(card);
				taken.cards.push({ op: 'remove', key: card, at });
				return { kind: 'insert', card, held: was, order };
			}
			case 'move': {
				const [from, to] = [indexOf(card), placeOf(part)!];
				const order = held.order().slice();
				if (from === to) return { ...part, from: part.to, to: part.from };
				held.move(card, to);
				taken.cards.push({ op: 'move', key: card, from, to });
				return { kind: 'move', card, from: held.order().slice(), to: order };
			}
			case 'retype':
				held.retype(card, part.to);
				taken.cards.push({ op: 'retype', key: card, at: indexOf(card) });
				return { ...part, from: part.to, to: part.from };
			case 'label':
				held.label(card, part.to);
				return { ...part, from: part.to, to: part.from };
		}
	}
	/** Run the top step of `stack`, off it either way. Answers the parts that run it back, or
	 *  `undefined` with everything as it was. */
	function runStep(stack: Step[], step: Step, taken: Draft): Part[] | undefined {
		for (const part of step.parts) if ('name' in part) check(part.card, part.name);
		const { parts } = step;
		const back: Part[] = [];
		// Running a part can move what is kept under it, which goes back with the part.
		const were =
			parts.length > 1
				? stack.map((under) => ({ ...under, parts: under.parts.map((part) => ({ ...part })) }))
				: stack.slice();
		const rest: Step = { ...step, parts: parts.slice() };
		stack[stack.length - 1] = rest;
		for (;;) {
			const part = rest.parts.shift();
			if (!part) break;
			let made: Part | undefined;
			try {
				made = runPart(part, stack, taken);
			} catch (e) {
				refused(e);
			}
			if (made) back.unshift(made);
			// Each answer of a review step stands alone, and opens again whatever became of its value.
			else if (step.ties.length) leave(part, stack);
			else {
				for (const undo of back) runPart(undo, [], createDraft());
				stack.splice(0, Infinity, ...were);
				for (const left of stack.pop()!.parts) leave(left, stack);
				return undefined;
			}
		}
		stack.pop();
		return back;
	}
	/** Pass `part` over unmade: what `stack` keeps from before it reads past what it leaves. */
	function leave(part: Part, stack: readonly Step[]): void {
		if (part.kind === 'text')
			for (const o of reversed(part.change)) pass(stack, part.card, part.name, o);
		else if (part.kind === 'value' && standing(part.card))
			parted(stack, part.card, part.name, part.to);
	}

	return {
		wrote(card, name, { receipt, value, before }, how) {
			if (travelling || !receipt.inverse.steps.length) return;
			unreported(card, name, receipt, value);
			see(card, name, value, receipt.hash);
			// An anchor is a host's mark on the text and no edit of the writer's.
			if (receipt.applied.steps.every((step) => 'anchor' in step)) return;
			make(
				kept(card, name, receipt.inverse, value, before),
				how?.typing ? typedIn(receipt, before, value) : undefined,
				how
			);
		},
		set(card, name, was, how) {
			if (travelling) return;
			const addr = addrOf(card, name);
			const value = held.stored(addr);
			if (isContent(value)) see(card, name, value, doc.hash(addr));
			if (sameToReader(was, value)) return;
			make(
				{ kind: 'value', card, name, from: value, to: was, read: how?.read },
				how?.typing ? textEdit(was, value) : undefined,
				how
			);
		},
		inserted: (card, how) => make({ kind: 'remove', card, held: cardOf(card) }, undefined, how),
		removed: (card, was, order, how) =>
			make({ kind: 'insert', card, held: was, order }, undefined, how),
		moved: (card, to, how) =>
			make({ kind: 'move', card, from: held.order().slice(), to }, undefined, how),
		retyped: (card, was, how) =>
			make({ kind: 'retype', card, from: cardOf(card).kind, to: was }, undefined, how),
		labelled: (card, was, how) =>
			make({ kind: 'label', card, from: cardOf(card).label, to: was }, undefined, how),
		heard(card, name, delta) {
			if (!travelling) heard(card, name, delta);
		},
		group(inner) {
			if (!grouping++) grouped = undefined;
			try {
				return inner();
			} finally {
				if (!--grouping) grouped = run = undefined;
			}
		},
		tie(back, again) {
			if (travelling) return;
			const top = (grouping ? grouped : undefined) ?? answers;
			answers = undefined;
			const step = top ?? { parts: [], ties: [] };
			step.ties.unshift({ back, again });
			if (!top) push(step);
			run = undefined;
			changed();
		},
		rest(spot) {
			const top = done.at(-1);
			if (top && latest && (spot.landed || !top.here?.landed)) top.here = spot;
		},
		travel(redo, within) {
			if (travelling) return undefined;
			travelling = true;
			run = answers = undefined;
			latest = false;
			const [stack, other] = redo ? [undone, done] : [done, undone];
			/** What runs back the steps passed that nobody could see. */
			let unseen: Part[] = [];
			try {
				for (;;) {
					const step = stack.at(-1);
					if (!step || (within && !step.parts.every((part) => inField(part, within))))
						return undefined;
					const taken = createDraft();
					const back = runStep(stack, step, taken);
					if (!back) {
						// The steps after one that cannot be made again were made over it.
						if (redo) stack.length = 0;
						if (redo) return undefined;
						continue;
					}
					if (!taken.moved() && !step.ties.length) {
						unseen = [...back, ...unseen];
						continue;
					}
					const ties = step.ties.toReversed();
					other.push({ parts: [...back, ...unseen], here: step.there, there: step.here, ties });
					const made = { spot: step.there, changes: taken.changes(), cards: taken.cards };
					follow(made);
					for (const tie of step.ties) (redo ? tie.again : tie.back)();
					return made;
				}
			} finally {
				travelling = false;
				changed();
			}
		},
		can(redo) {
			const steps = redo ? undone : done;
			for (const step of steps.toReversed()) {
				if (step.ties.length) return true;
				// A part over what one before it changes stands as that one does.
				const each = step.parts.map((part, i) =>
					step.parts.slice(0, i).some((before) => touches(before, part)) ? false : stands(part)
				);
				if (each.every((s) => s !== undefined) && each.some(Boolean)) return true;
				if (redo && each.some((s) => s === undefined)) return false;
			}
			return false;
		}
	};

	/** The part that reverses a write to a text, or that puts `to` back whole where the reversal is
	 *  longer than the document takes. */
	function kept(card: string, name: string, change: Change, from: unknown, to: unknown): Part {
		return change.steps.length > MAX_STEPS
			? { kind: 'value', card, name, from, to }
			: { kind: 'text', card, name, change };
	}
	/** Find a write that nobody reported under the one `receipt` answers: the text it was made over
	 *  is not the last one seen. */
	function unreported(card: string, name: string, { inverse }: Receipt, value: Content): void {
		const was = seen.get(keyOf(card, name));
		if (!was) return;
		const grown = reversed(inverse)
			.flatMap(({ delta }) => delta.ops)
			.reduce(
				(n, op) => n + ('insert' in op ? op.insert.length : 'delete' in op ? -op.delete : 0),
				0
			);
		if (was.value.text.length + grown === value.text.length) return;
		const before = edit(value, inverse);
		const o = before && outsideOf(was.value, before);
		for (const stack of [done, undone]) pass(stack, card, name, o);
	}
}

interface Draft {
	readonly cards: Taken['cards'][number][];
	changed(card: string, name: string, was: unknown, now: unknown): void;
	changes(): Taken['changes'];
	/** Whether a reader could see it. */
	moved(): boolean;
}
function createDraft(): Draft {
	const cards: Draft['cards'] = [];
	const values = new Map<string, Taken['changes'][number]>();
	const changes = () => [...values.values()].filter(({ was, now }) => !sameToReader(was, now));
	return {
		cards,
		changed(card, name, was, now) {
			const key = keyOf(card, name);
			values.set(key, { card, name, was: values.has(key) ? values.get(key)!.was : was, now });
		},
		changes,
		moved: () => cards.length > 0 || changes().length > 0
	};
}

const keyOf = (card: string, name: string): string => `${card}\n${name}`;

/** Where the card `key` of `order` goes among `ids`: under the nearest card above it that stands
 *  there. */
function placeIn(order: readonly string[], key: string, ids: readonly string[]): number {
	for (let i = order.indexOf(key) - 1; i >= 0; i--) {
		const at = ids.indexOf(order[i]!);
		if (at >= 0) return at + 1;
	}
	return 0;
}

/** Whether two cards are one to who reads them. */
function sameCard(a: Card, b: Card): boolean {
	const [x, y] = [a, b].map((card): Record<string, unknown> => ({
		...fieldValues(card),
		[BODY]: card.body
	}));
	return (
		a.kind === b.kind &&
		a.label === b.label &&
		Object.keys({ ...x, ...y }).every((name) => sameToReader(x![name], y![name]))
	);
}

const inField = (part: Part, at: { card: string; name: string }): boolean =>
	'name' in part && part.card === at.card && part.name === at.name;

/** Whether running `a` moves what `b` reads. */
const touches = (a: Part, b: Part): boolean =>
	'name' in a && 'name' in b
		? a.card === b.card && a.name === b.name
		: a.card === b.card || (!('name' in a) && b.kind === 'move');

/** `a` then `b`, two reversals of typing side by side, as the one splice they make. */
function asOne(a: Change, b: Change): Change | undefined {
	const [x, y] = [a, b].map(plain);
	if (!x || !y) return undefined;
	const [gone, back] = [y.delete + x.delete, x.insert + y.insert];
	if (gone && back) return undefined;
	const joins = gone ? x.at === y.at + y.delete.length : y.at === x.at + x.insert.length;
	return joins
		? { steps: [{ splice: { at: gone ? y.at : x.at, delete: gone, insert: back } }] }
		: undefined;
}
/** The one splice of bare text `change` is, if it is one. */
function plain({ steps }: Change): { at: number; delete: string; insert: string } | undefined {
	const [step] = steps;
	if (steps.length !== 1 || !step || !('splice' in step)) return undefined;
	const { at, delete: gone = '', insert, marks, blocks, islands } = step.splice;
	return marks?.length || blocks?.length || islands?.length || (gone + insert).includes('\n')
		? undefined
		: { at, delete: gone, insert };
}

/** The one text a write typed in. */
function typedIn(
	receipt: Receipt | undefined,
	before: Content,
	value: Content
): TextEdit | undefined {
	const [step] = receipt?.applied.steps ?? [];
	if (receipt?.applied.steps.length === 1 && step) {
		if ('nested' in step) {
			const { island, slot, change } = step.nested;
			const inner = plain(change);
			return inner && spanOf(inner, `/${island}/${slot}`);
		}
		const splice = plain({ steps: [step] });
		if (splice && !splice.delete) return spanOf(splice, '');
	}
	return textEdit(before, value);
}
const spanOf = ({ at, insert }: { at: number; insert: string }, way: string): TextEdit => ({
	way,
	start: at,
	end: at + insert.length
});

interface Run {
	readonly card: string;
	readonly name: string;
	readonly at: number;
	readonly edit: TextEdit;
}
function continues(run: Run, part: Part, edit: TextEdit, at: number): boolean {
	return (
		'name' in part &&
		run.card === part.card &&
		run.name === part.name &&
		run.edit.way === edit.way &&
		at - run.at < PAUSE_MS &&
		edit.start <= run.edit.end + 1 &&
		edit.end >= run.edit.end - 1
	);
}
