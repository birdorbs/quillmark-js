// The structural undo: the step back for a removal, offered on a toast.
//
// A leaf's text has its own history (`core/codec/field.ts`), so a keystroke is undone where
// it was typed. A removal has no leaf left to hold one: the card or the row it took is gone
// from the tree, and with it every history that could have restored it. So the surface keeps
// the step itself and offers it where the removal happened.
//
// An offer is the latest step's, and one deep: a second replaces the first, and the toast
// lapses on its own after a while, the while holding as long as the toast is under the
// pointer or the focus. A row's step goes with its offer, its list's own history being what
// holds it after: the restore reinserts at the index the removal left, so any other
// structural edit withdraws it.
//
// Two steps are held past their toast, each the last thing that happened to the document
// until the next edit lands, and ⌘Z is theirs until then.
//
// A card's step outlives its toast, because nothing else holds a card: its restore names the
// neighbours it left rather than an index, so another card operation does not unseat it. The
// key is the only way back past the toast, and only until the next edit, so it never brings
// back a card the user has since worked past.
//
// Where the pointer is a finger there may be no key, so a card's toast stands there until the
// next edit and lapses from then.
//
// A standing step rides the same toast and the same key: the review answers since the
// reader's last edit, which land outside every leaf's history. ⌘Z anywhere in the editor is
// its, a text leaf's own included. Its restore is good against the document it was offered
// over and no other, so the next edit drops it, toast and all. It is made by no edit, so it
// holds a card's step it was offered over: taking the answer back leaves the card's the last
// thing that happened again.
//
// Card steps are also kept in order, each with the document as it left it. Whenever the document
// stands so again, the text written since undone in its own leaf, the step is the last thing that
// happened and ⌘Z is its: a move, an add, a cut and a join come back one by one between the
// leaves' own steps. A document changed any other way never stands so, and the step waits. ⇧⌘Z makes the
// last one taken back again by the same measure.
//
// The key listens on the document, not on the surface: a removal by the pointer takes the
// pressed button with it and leaves the focus on the page's body, which no keydown on the
// surface hears. An answer is given from wherever the focus is, a host's panel beside the
// editor included, so the answers' step is the key's from anywhere on the page but a text
// control outside the editor, which keeps its own.
import { getContext, setContext } from 'svelte';
import { reviewKeysHeard, textBox } from './hears.js';

/** How long an offer stands, in ms. Long enough to read the toast and reach its button;
 *  short enough that the toast is gone before the user has moved on to something else. */
export const OFFER_MS = 6000;

export interface UndoOffer {
	/** What the toast says, already worded: `Item 2 removed`. */
	readonly notice: string;
	/** Put back what the removal took. Runs at most once. */
	readonly restore: () => void;
	/** Make a card's step again once it is taken back, on the document as taking it back left it. */
	readonly again?: () => void;
}

/** How a step is held past its toast. */
export interface Hold {
	/** A standing step: the key is its in a text control too, and the next edit drops it. */
	readonly standing?: boolean;
	/** A card's step: the key's past its toast until the next edit, and no other card
	 *  operation withdraws it. */
	readonly card?: boolean;
	readonly again?: () => void;
	/** Held for the key alone, with no toast: a standing step whose way back is the key. */
	readonly quiet?: boolean;
	/** A review answer's step, standing: an answer is no edit, so it holds the card's step it
	 *  was offered over, which is the key's again once the answer is taken back. */
	readonly answer?: boolean;
}

export interface StructuralUndo {
	/** The offer on show, if any. */
	readonly current: UndoOffer | undefined;
	/** Offer `restore` as the undo of the step just made, replacing any standing offer. With
	 *  a `hold`, the key stays the step's past its toast, until {@link settle}. Returns the
	 *  offer, for {@link holds}. */
	offer(notice: string, restore: () => void, hold?: Hold): UndoOffer;
	/** Keep `restore` as the undo of the card step just made, for the key alone, leaving any offer
	 *  as it is. It runs on the document as the step left it, so it may name places in it. */
	record(restore: () => void, again?: () => void): void;
	/** Run the latest card step where the document stands as that step left it and ⌘Z at `target`
	 *  has no fresher step or text control of its own to answer. False when it did not. */
	retrace(target: EventTarget | null, root: Element | undefined): boolean;
	/** Make the card step last taken back again, where the document stands as taking it back left
	 *  it. False when it did not. */
	redo(target: EventTarget | null, root: Element | undefined): boolean;
	/** An edit landed: a held step is no longer the last thing that happened. A standing one
	 *  goes, toast and all; a card's keeps its toast until it lapses, but not the key past it, and one waiting
	 *  for an edit starts to lapse. */
	settle(): void;
	/** Name the control the removal handed the focus to. ⌘Z there is the offer's until the
	 *  control takes an edit or the focus leaves it: the key that removed is the key that
	 *  asks for it back, and the control has nothing of its own to undo yet. */
	hand(el: Element | null): void;
	/** Whether ⌘Z pressed at `target` is this undo's: there is an offer, or a held step no
	 *  edit has landed since, and the target is the page's body, where a removal under the
	 *  pointer leaves the focus, when this editor offered last on the page; the handed
	 *  control; or a control under `root` that keeps no history of its own. A text control
	 *  that is not the handed one keeps its key from a removal and gives it to a standing step;
	 *  a card's removal it answers by {@link retrace}.
	 *  The answers' step is the key's too at any target outside `root` but a text control, when
	 *  this editor offered last. */
	accepts(target: EventTarget | null, root: Element | undefined): boolean;
	/** Hold the lapse while the toast is under the pointer or the focus, and let it run again. */
	pause(): void;
	resume(): void;
	/** Whether `offer` is the one the key would take, on its toast or held past it. */
	holds(offer: UndoOffer | undefined): boolean;
	/** Run the standing offer, or with none the held step, and clear it. False when there
	 *  was nothing to run. */
	take(): boolean;
	/** Drop the standing offer or the held step without running it, unless it is a card's. */
	withdraw(): void;
}

/** A step held past its toast, and an answer's, the card's step it was offered over. */
interface Held {
	readonly offer: UndoOffer;
	readonly standing: boolean;
	readonly answer?: boolean;
	readonly under?: Held;
}

/** The editor whose offer is the page's latest: the body belongs to no surface, so of two
 *  editors with an offer standing, the key at the body is the one that offered last's. */
let latest: object | undefined;

/** How many card steps are kept. */
const KEPT = 50;

/** `stands` reads the document whole, for telling whether it is as a step left it. */
export function createStructuralUndo(
	stands: () => string = () => ''
): StructuralUndo & { dispose(): void } {
	let current = $state.raw<UndoOffer | undefined>();
	/** The held step no edit has landed since: the key's, on its toast or past it. */
	let last: Held | undefined;
	let handed: Element | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let paused = false;
	/** The toast waits for the next edit before it starts to lapse. */
	let waits = false;
	const stop = (): void => {
		if (timer !== undefined) clearTimeout(timer);
		timer = undefined;
	};
	const lower = (): void => {
		stop();
		paused = false;
		waits = false;
		handed = undefined;
		current = undefined;
	};
	const lapse = (): void => {
		if (waits) return;
		timer = setTimeout(lower, OFFER_MS);
	};
	const clear = (): void => {
		lower();
		last = undefined;
	};
	/** The step the key would take. */
	const live = (): UndoOffer | undefined => current ?? last?.offer;
	/** Whether `offer` is a card's step the key still holds. */
	const cards = new WeakSet<UndoOffer>();
	let steps: { offer: UndoOffer; left: string }[] = [];
	const keep = (offer: UndoOffer): void => {
		steps = [...steps.slice(1 - KEPT), { offer, left: stands() }];
		undone = [];
	};
	/** The card steps taken back, each with the document as that left it. */
	let undone: { offer: UndoOffer; left: string }[] = [];
	const takeBack = (offer: UndoOffer): void => {
		offer.restore();
		if (offer.again) undone = [...undone, { offer, left: stands() }];
	};
	const hears = (target: EventTarget | null, root: Element | undefined): target is Element =>
		target instanceof Element &&
		!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
		(target === document.body ? latest === self : !!root?.contains(target));
	const self: StructuralUndo & { dispose(): void } = {
		get current() {
			return current;
		},
		offer(
			notice,
			restore,
			{ standing = false, card = false, quiet = false, answer = false, again } = {}
		) {
			const under = answer ? (last?.standing ? last.under : last) : undefined;
			clear();
			const offer = { notice, restore, again };
			if (card) cards.add(offer);
			if (card || (standing && !answer)) keep(offer);
			if (standing || card) last = { offer, standing, answer, under };
			latest = self;
			if (quiet) return offer;
			current = offer;
			waits = card && !!globalThis.matchMedia?.('(pointer: coarse)').matches;
			lapse();
			return offer;
		},
		record(restore, again) {
			latest = self;
			keep({ notice: '', restore, again });
		},
		retrace(target, root) {
			const step = steps.at(-1);
			if (!step || last?.answer || !hears(target, root) || stands() !== step.left) return false;
			if (live() === step.offer) return self.take();
			steps.pop();
			takeBack(step.offer);
			return true;
		},
		redo(target, root) {
			const step = undone.at(-1);
			if (!step || !hears(target, root) || stands() !== step.left) return false;
			const rest = undone.slice(0, -1);
			step.offer.again!();
			undone = rest;
			return true;
		},
		settle() {
			if (last?.standing) clear();
			else last = undefined;
			if (!waits) return;
			waits = false;
			if (!paused) lapse();
		},
		hand(el) {
			if (!current || !el) return;
			handed = el;
			const release = (): void => {
				if (handed === el) handed = undefined;
				el.removeEventListener('input', release);
				el.removeEventListener('focusout', release);
			};
			el.addEventListener('input', release);
			el.addEventListener('focusout', release);
		},
		accepts(target, root) {
			if (!live() || !(target instanceof Element)) return false;
			if (target === document.body) return latest === self;
			if (target === handed) return true;
			if (root?.contains(target)) return !!last?.standing || !textBox(target);
			return (
				!!last?.answer &&
				last.offer === live() &&
				latest === self &&
				reviewKeysHeard(target, root, 'undo')
			);
		},
		pause() {
			if (!current || paused) return;
			paused = true;
			stop();
		},
		resume() {
			if (!current || !paused) return;
			paused = false;
			lapse();
		},
		holds: (offer) => !!offer && live() === offer,
		take() {
			const offer = live();
			if (!offer) return false;
			const under = last?.standing && last.offer === offer ? last.under : undefined;
			clear();
			last = under;
			steps = steps.filter((s) => s.offer !== offer);
			takeBack(offer);
			return true;
		},
		withdraw() {
			const offer = live();
			if (!offer || !cards.has(offer)) clear();
		},
		dispose() {
			clear();
		}
	};
	return self;
}

const KEY = Symbol('qm.undo');

export function setStructuralUndo(undo: StructuralUndo): void {
	setContext(KEY, undo);
}

/** What a component rendered outside the editor gets: no offer, so it removes as it always did. */
const NO_UNDO: StructuralUndo = {
	current: undefined,
	offer: (notice, restore) => ({ notice, restore }),
	record() {},
	retrace: () => false,
	redo: () => false,
	settle() {},
	hand() {},
	accepts: () => false,
	pause() {},
	resume() {},
	holds: () => false,
	take: () => false,
	withdraw() {}
};

/** The editor's undo, or {@link NO_UNDO} off-tree. */
export function structuralUndo(): StructuralUndo {
	return getContext<StructuralUndo>(KEY) ?? NO_UNDO;
}
