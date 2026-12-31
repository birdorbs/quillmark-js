// Which hand last moved the focus, written on a root as `data-qm-pointer` for controls.css to
// read: present from a press anywhere in the document until a Tab moves the focus, or a key on a
// button or on a row that holds the focus itself. A text box matches `:focus-visible` however it was reached, so the attribute is the only
// way a stylesheet tells a click from a Tab. Typing leaves it as it is, and so does a Tab that
// indents a list item or goes to the next cell of a text's table: neither leaves the text.
//
// On the document rather than the root, because the Tab that brings the focus in is pressed on
// whatever held it outside.

const POINTER = 'data-qm-pointer';
const MODIFIERS = ['Alt', 'Control', 'Meta', 'Shift'];

/** Whether a press, not a key, last moved the focus under `root`. */
export const byPointer = (root: HTMLElement | undefined): boolean => !!root?.hasAttribute(POINTER);

/** A key that works the button the focus is on, or the table's row it was left on, whose press is
 *  then the keyboard's. A switch or a
 *  picker is a box with a value, and keeps the mark a text box does. */
const worksButton = (e: KeyboardEvent): boolean =>
	!e.metaKey &&
	!e.ctrlKey &&
	!MODIFIERS.includes(e.key) &&
	e.target instanceof Element &&
	e.target.matches('button:not([role]), .qm-array-table-row');

/** Whether the focus went from one place in a text to another, as between a table's cells. */
const withinText = ({ target, relatedTarget }: FocusEvent): boolean =>
	target instanceof Element &&
	relatedTarget instanceof Element &&
	!!target.closest('.qm-prose')?.contains(relatedTarget);

/** Keep `root`'s `data-qm-pointer` on the input that last moved the focus. */
export function focusModality(root: HTMLElement): () => void {
	const doc = root.ownerDocument;
	let tabbed = false;
	const press = (): void => {
		tabbed = false;
		root.setAttribute(POINTER, '');
	};
	const key = (e: KeyboardEvent): void => {
		tabbed = e.key === 'Tab';
		if (worksButton(e)) root.removeAttribute(POINTER);
	};
	const arrive = (e: FocusEvent): void => {
		if (tabbed && !withinText(e)) root.removeAttribute(POINTER);
	};
	doc.addEventListener('pointerdown', press, true);
	doc.addEventListener('keydown', key, true);
	doc.addEventListener('focusin', arrive, true);
	return () => {
		doc.removeEventListener('pointerdown', press, true);
		doc.removeEventListener('keydown', key, true);
		doc.removeEventListener('focusin', arrive, true);
		root.removeAttribute(POINTER);
	};
}
