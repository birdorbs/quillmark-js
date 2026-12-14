// Which hand last moved the focus, written on a root as `data-qm-pointer` for controls.css to
// read: present from a press anywhere in the document until a Tab. A text box matches
// `:focus-visible` however it was reached, so the attribute is the only way a stylesheet tells a
// click from a Tab. Typing leaves it as it is, since a key that edits moves no focus.
//
// On the document rather than the root, because the Tab that brings the focus in is pressed on
// whatever held it outside.

const POINTER = 'data-qm-pointer';

/** Keep `root`'s `data-qm-pointer` on the input that last moved the focus. */
export function focusModality(root: HTMLElement): () => void {
	const doc = root.ownerDocument;
	const press = (): void => root.setAttribute(POINTER, '');
	const key = (e: KeyboardEvent): void => {
		if (e.key === 'Tab') root.removeAttribute(POINTER);
	};
	doc.addEventListener('pointerdown', press, true);
	doc.addEventListener('keydown', key, true);
	return () => {
		doc.removeEventListener('pointerdown', press, true);
		doc.removeEventListener('keydown', key, true);
		root.removeAttribute(POINTER);
	};
}
