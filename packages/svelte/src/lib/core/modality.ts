// Which hand last moved the focus, written on a root as `data-qm-pointer` for controls.css to
// read: present from a press anywhere in the document until a Tab, or a key on a button. A text box matches
// `:focus-visible` however it was reached, so the attribute is the only way a stylesheet tells a
// click from a Tab. Typing leaves it as it is, since a key that edits moves no focus.
//
// On the document rather than the root, because the Tab that brings the focus in is pressed on
// whatever held it outside.

const POINTER = 'data-qm-pointer';
const MODIFIERS = ['Alt', 'Control', 'Meta', 'Shift'];

/** Whether a press, not a key, last moved the focus under `root`. */
export const byPointer = (root: HTMLElement | undefined): boolean => !!root?.hasAttribute(POINTER);

/** A key that works the button the focus is on, whose press is then the keyboard's. A switch or a
 *  picker is a box with a value, and keeps the mark a text box does. */
const worksButton = (e: KeyboardEvent): boolean =>
	!e.metaKey &&
	!e.ctrlKey &&
	!MODIFIERS.includes(e.key) &&
	e.target instanceof Element &&
	e.target.matches('button:not([role])');

/** Keep `root`'s `data-qm-pointer` on the input that last moved the focus. */
export function focusModality(root: HTMLElement): () => void {
	const doc = root.ownerDocument;
	const press = (): void => root.setAttribute(POINTER, '');
	const key = (e: KeyboardEvent): void => {
		if (e.key === 'Tab' || worksButton(e)) root.removeAttribute(POINTER);
	};
	doc.addEventListener('pointerdown', press, true);
	doc.addEventListener('keydown', key, true);
	return () => {
		doc.removeEventListener('pointerdown', press, true);
		doc.removeEventListener('keydown', key, true);
		root.removeAttribute(POINTER);
	};
}
