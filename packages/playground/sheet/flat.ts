// What the flat page asks of the shipped editor beyond a stylesheet, done to its DOM. A host
// has no contract for any of it: each is a behaviour the editor itself would have to take.

const ONE_LINE =
	'.qm-prose:not(.qm-prose-block), .qm-prose-value, .qm-input, .qm-select-wrap, .qm-date-wrap, .qm-toggle-wrap, .qm-variant';
// What a value can come to is known from its control: these stay short whatever is entered.
const SHORT = '.qm-select-wrap, .qm-date-wrap, .qm-toggle-wrap, .qm-input';
const LONG = '.qm-variant > .qm-object, .qm-date-segment:nth-of-type(6)';
const TOP = '.qm-fields > .qm-field, .qm-object-flat > .qm-object-grid > .qm-object-prop';

function oneLine(el: Element): boolean {
	if (!el.querySelector(':scope > .qm-field-label-row')) return false;
	const host = el.querySelector(
		':scope > .qm-field-stack > .qm-field-control, :scope > .qm-prop-stack'
	);
	return !!host && [...host.children].some((child) => child.matches(ONE_LINE));
}

/** Marks each field that fits a label-and-value row, and where it stands in its run, so a run
 *  of them draws as one raised panel. */
export function markRows(pane: HTMLElement): void {
	const rows = new Set<Element>();
	const all = [
		...pane.querySelectorAll<HTMLElement>(
			'.qm-field, .qm-object-prop:not(.qm-array-table *, .qm-matrix *)'
		)
	];
	for (const el of all) if (!('title' in el.dataset) && oneLine(el)) rows.add(el);
	for (const el of all) {
		if (!rows.has(el)) {
			delete el.dataset.row;
			delete el.dataset.span;
			continue;
		}
		const input = el.querySelector<HTMLInputElement>('.qm-input');
		if (input && !input.placeholder) input.placeholder = 'Empty';
		if (!el.matches(TOP)) {
			el.dataset.row = 'nested';
			continue;
		}
		el.dataset.span = el.querySelector(SHORT) && !el.querySelector(LONG) ? 'short' : 'long';
		const before = rows.has(el.previousElementSibling!);
		const after = rows.has(el.nextElementSibling!);
		el.dataset.row = before ? (after ? 'mid' : 'last') : after ? 'first' : 'only';
	}
}

/** Stands the field labelled `name` at the head of the page, as its title. The field itself
 *  moves, so what is typed there is written as it is anywhere. */
export function raiseTitle(pane: HTMLElement, name: string): HTMLElement | undefined {
	const held = pane.querySelector<HTMLElement>('.qm-main [data-title]');
	if (held) return held;
	const body = pane.querySelector('.qm-main > .qm-card-body');
	const field = [...(body?.querySelectorAll<HTMLElement>('.qm-field') ?? [])].find(
		(el) => el.querySelector('.qm-field-label')?.textContent?.trim() === name
	);
	if (!body || !field) return;
	field.dataset.title = '';
	delete field.dataset.row;
	body.prepend(field);
	return field;
}

/** Numbers the cards that share a title nobody has typed over. */
export function numberCards(pane: HTMLElement): void {
	const titles = [...pane.querySelectorAll<HTMLInputElement>('.qm-card-title')];
	const count = new Map<string, number>();
	for (const input of titles) {
		input.dataset.kind ??= input.placeholder;
		count.set(input.dataset.kind, (count.get(input.dataset.kind) ?? 0) + 1);
	}
	const seen = new Map<string, number>();
	for (const input of titles) {
		const kind = input.dataset.kind!;
		const nth = (seen.get(kind) ?? 0) + 1;
		seen.set(kind, nth);
		input.placeholder = count.get(kind)! > 1 ? `${kind} ${nth}` : kind;
		if (!input.value) input.parentElement!.dataset.value = input.placeholder;
	}
}

/** Lets a section open without shutting another: every press is the editor's own Alt-press. */
export function keepOpen(pane: HTMLElement): () => void {
	const press = (event: MouseEvent) => {
		const head = (event.target as Element).closest('.qm-group-header');
		if (!head || event.altKey) return;
		event.stopPropagation();
		event.preventDefault();
		head.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }));
	};
	pane.addEventListener('click', press, true);
	return () => pane.removeEventListener('click', press, true);
}

/** The tip that offers the Alt-press has nothing left to offer. */
export function dropTips(pane: HTMLElement): void {
	for (const head of pane.querySelectorAll('.qm-group-header'))
		for (const name of ['data-qm-tip', 'data-qm-tip-keys', 'aria-keyshortcuts'])
			head.removeAttribute(name);
}

const ACTS =
	'button, input, a, label, [contenteditable="true"], [data-segment]:not([data-segment="literal"]), [data-row="nested"], .qm-object, .qm-diag-list';

/** Makes the whole raised shape the field's label: a press on its padding, or beside a short
 *  value, does what a press on its name does. A switch is left out, since a stray press there
 *  changes the document rather than opening it to be changed. */
export function pressAnywhere(pane: HTMLElement): () => void {
	let armed: HTMLElement | undefined;
	const chipAt = (event: MouseEvent) => {
		const target = event.target as Element;
		const chip = target.closest<HTMLElement>('[data-row]:not([data-row="nested"])');
		if (event.button || !chip || chip.querySelector('.qm-toggle')) return;
		const act = target.closest(ACTS);
		return act && chip.contains(act) ? undefined : chip;
	};
	// The press is held back from moving the focus, so a phone's keyboard stays up between two
	// fields, and a drag that began in the text and ended on the padding keeps its selection.
	const down = (event: MouseEvent) => {
		armed = chipAt(event);
		if (armed) event.preventDefault();
	};
	const click = (event: MouseEvent) => {
		const chip = armed;
		armed = undefined;
		if (!chip || chip !== chipAt(event)) return;
		const date = chip.querySelector<HTMLElement>('.qm-date [role="spinbutton"]');
		if (chip.contains(document.activeElement)) return;
		if (date) date.focus();
		else chip.querySelector<HTMLElement>('.qm-field-label')?.click();
	};
	pane.addEventListener('mousedown', down);
	pane.addEventListener('click', click);
	return () => {
		pane.removeEventListener('mousedown', down);
		pane.removeEventListener('click', click);
	};
}
