// The blank run of a field's line belongs to its value: a press past the end of a short value
// puts the caret at its end, so a value drawn as narrow as its text is no narrower to hit.

export function pressLine(pane: HTMLElement): () => void {
	const press = (event: PointerEvent) => {
		const at = event.target as Element;
		if (event.button || !pane.matches('.column')) return;
		if (at.closest('button, input, label, .ProseMirror, .qm-control-box, .qm-toggle-wrap')) return;
		const value = at
			.closest('[data-row]')
			?.querySelector<HTMLElement>(
				'.ProseMirror, .qm-input, [data-segment]:not([data-segment=literal])'
			);
		if (!value) return;
		event.preventDefault();
		value.focus();
		if (value instanceof HTMLInputElement)
			value.setSelectionRange(value.value.length, value.value.length);
		else if (value.matches('.ProseMirror'))
			(getSelection()?.selectAllChildren(value), getSelection()?.collapseToEnd());
	};
	pane.addEventListener('pointerdown', press);
	return () => pane.removeEventListener('pointerdown', press);
}
