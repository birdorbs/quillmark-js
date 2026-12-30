// A removal says where it put the focus, so that a redo of it ends there too. An event rather than
// a callback, since a list and a table's cells sit at any depth under the editor that keeps the
// history.

const LANDED = 'qmlanded';

/** Say that the edit just made put the focus on `el`. */
export function landed(el: Element | null | undefined): void {
	el?.dispatchEvent(new CustomEvent(LANDED, { bubbles: true }));
}

/** Hear each {@link landed} under `root`, by the element that took the focus. */
export function hearLanded(root: HTMLElement, heard: (el: Element) => void): () => void {
	const hear = (e: Event): void => {
		if (e.target instanceof Element) heard(e.target);
	};
	root.addEventListener(LANDED, hear);
	return () => root.removeEventListener(LANDED, hear);
}
