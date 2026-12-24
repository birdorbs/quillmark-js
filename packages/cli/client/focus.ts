// Safari rings every focus a script gives after a press on a button, which takes none of its own
// there, so each says which hand moved it.

let keyed = false;
addEventListener('keydown', () => (keyed = true), true);
addEventListener('pointerdown', () => (keyed = false), true);

/** Focus `at`, ringed only where the keyboard was the last thing used. */
export function focusOn(at: HTMLElement | null | undefined, options?: FocusOptions): void {
	at?.focus({ ...options, focusVisible: keyed });
}
