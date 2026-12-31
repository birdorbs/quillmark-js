// Whether a pointer is down, for what would move the page under it. A press takes the focus as it
// goes down and clicks as it comes up, so a layout change made between the two moves the target
// away and the click goes nowhere.
//
// On touch the browser sends the mouse's own pair after the pointer's, and it is the mouse's that
// moves the focus, so either starts a press.

const DOWN = ['pointerdown', 'mousedown'];
const UP = ['pointerup', 'pointercancel', 'mouseup'];

let down = false;
const waiting = new Set<() => void>();

const press = (): void => void (down = true);
function lift(): void {
	down = false;
	// The click is dispatched in the task that lifted the pointer.
	setTimeout(() => {
		if (down) return;
		for (const run of [...waiting]) run();
		waiting.clear();
	});
}

/** Follow presses in `doc` until the returned function is called. */
export function watchPresses(doc: Document): () => void {
	for (const type of DOWN) doc.addEventListener(type, press, true);
	for (const type of UP) doc.addEventListener(type, lift, true);
	return () => {
		for (const type of DOWN) doc.removeEventListener(type, press, true);
		for (const type of UP) doc.removeEventListener(type, lift, true);
		lift();
	};
}

/** Run `run` once the press in progress has clicked, and return what calls it off; `undefined`
 *  where none is in progress. */
export function afterPress(run: () => void): (() => void) | undefined {
	if (!down) return undefined;
	waiting.add(run);
	return () => waiting.delete(run);
}
