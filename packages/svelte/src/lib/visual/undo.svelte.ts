// What a removal says: a toast naming what went, with the way back on it. A card says it in every
// host, since an undo button the host draws cannot say what went, and a row only where the host
// draws none. The way back is the document's (`history.ts`), so the toast stands for the latest
// step alone and goes at the next one. Where the pointer is a finger and the host draws no undo
// there may be no other way back, so it stands there until then; elsewhere it lapses, the while
// holding as long as it is under the pointer or the focus.
import { getContext, setContext } from 'svelte';

/** How long a notice stands, in ms. */
export const NOTICE_MS = 6000;

/** What the toast says, already worded: `Item 2 removed`. */
export interface Removal {
	readonly text: string;
}
export interface RemovalNotice {
	readonly current: Removal | undefined;
	/** The removal just made, said once its edit has landed. `card`: it was a card. */
	say(text: string, card?: boolean): Removal | undefined;
	/** Take the removal back. */
	undo(): void;
	clear(): void;
	pause(): void;
	resume(): void;
}

export function createRemovalNotice(hostDraws: () => boolean, undo: () => void): RemovalNotice {
	let current = $state.raw<Removal | undefined>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const clear = (): void => {
		clearTimeout(timer);
		current = undefined;
	};
	const lapse = (): void => {
		clearTimeout(timer);
		if (hostDraws() || !globalThis.matchMedia?.('(pointer: coarse)').matches)
			timer = setTimeout(clear, NOTICE_MS);
	};
	return {
		get current() {
			return current;
		},
		say(text, card = false) {
			if (!card && hostDraws()) return undefined;
			current = { text };
			lapse();
			return current;
		},
		undo,
		clear,
		pause: () => clearTimeout(timer),
		resume() {
			if (current !== undefined) lapse();
		}
	};
}

const KEY = Symbol('qm.removal');

export function setRemovalNotice(notice: RemovalNotice): void {
	setContext(KEY, notice);
}

/** The editor's removal notice, `undefined` off-tree. */
export const removalNotice = (): RemovalNotice | undefined => getContext(KEY);
/** How a control says what it removed. */
export function saysRemoved(): (text: string) => void {
	const notice = removalNotice();
	return (text) => void notice?.say(text);
}

/** The chord a keydown is: ⌘/Ctrl+Z, and ⌘/Ctrl+Shift+Z or Ctrl+Y. */
export function undoChord(e: KeyboardEvent): 'undo' | 'redo' | undefined {
	if (e.defaultPrevented || e.isComposing || e.altKey || !(e.metaKey || e.ctrlKey)) return;
	const key = e.key.toLowerCase();
	if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey && e.ctrlKey)) return 'redo';
	return key === 'z' && !e.shiftKey ? 'undo' : undefined;
}

let travelling = false;
/** Run `run` as the document's history putting a value back, for the controls that draw it. */
export function restoring<T>(run: () => T): T {
	travelling = true;
	try {
		return run();
	} finally {
		travelling = false;
	}
}
/** Whether the value landing now is one the history put back, and no edit's. */
export const isRestoring = (): boolean => travelling;

const DRAFT = 'qmdraft';
/** Whether the control at `el` holds an entry not yet written, taken back with `drop`. */
export function askDraft(el: Element | null | undefined, drop: boolean): boolean {
	const detail = { drop, held: false };
	el?.dispatchEvent(new CustomEvent(DRAFT, { bubbles: true, detail }));
	return detail.held;
}
/** Answer {@link askDraft} for the control at `el`, `drop` taking its entry back. */
export function answerDraft(el: HTMLElement, held: () => boolean, drop: () => void): () => void {
	const answer = (e: Event): void => {
		const { detail } = e as CustomEvent<{ drop: boolean; held: boolean }>;
		detail.held = held();
		if (detail.held && detail.drop) drop();
	};
	el.addEventListener(DRAFT, answer);
	return () => el.removeEventListener(DRAFT, answer);
}
