// What a removal says where the host draws no undo of its own: a toast naming what went, with
// the way back on it. The way back is the document's (`timeline.ts`), so the toast stands for
// the latest step alone and goes at the next one. Where the pointer is a finger there may be no
// key, so it stands there until then; elsewhere it lapses, the while holding as long as it is
// under the pointer or the focus.
import { getContext, setContext } from 'svelte';

/** How long a notice stands, in ms. */
export const NOTICE_MS = 6000;

export interface RemovalNotice {
	/** What the toast says, already worded: `Item 2 removed`. */
	readonly current: string | undefined;
	/** The removal just made, said once its edit has landed. */
	say(notice: string): void;
	clear(): void;
	pause(): void;
	resume(): void;
}

export function createRemovalNotice(wanted: () => boolean): RemovalNotice {
	let current = $state.raw<string | undefined>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const clear = (): void => {
		clearTimeout(timer);
		current = undefined;
	};
	const lapse = (): void => {
		clearTimeout(timer);
		if (!globalThis.matchMedia?.('(pointer: coarse)').matches) timer = setTimeout(clear, NOTICE_MS);
	};
	return {
		get current() {
			return current;
		},
		say(notice) {
			if (!wanted()) return;
			current = notice;
			lapse();
		},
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

/** How a control says what it removed: the editor's toast, or nothing off-tree. */
export function saysRemoved(): (notice: string) => void {
	const notice = getContext<RemovalNotice | undefined>(KEY);
	return (text) => notice?.say(text);
}

/** The chord a keydown is: ⌘/Ctrl+Z, and ⌘/Ctrl+Shift+Z or Ctrl+Y. */
export function undoChord(e: KeyboardEvent): 'undo' | 'redo' | undefined {
	if (e.defaultPrevented || e.isComposing || e.altKey || !(e.metaKey || e.ctrlKey)) return;
	const key = e.key.toLowerCase();
	if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey && e.ctrlKey)) return 'redo';
	return key === 'z' && !e.shiftKey ? 'undo' : undefined;
}
