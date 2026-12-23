// What the flat page asks of the shipped editor beyond a stylesheet, done to its DOM. A host
// has no contract for any of it: each is a behaviour the editor itself would have to take.

const ONE_LINE =
	'.qm-prose:not(.qm-prose-block), .qm-prose-value, .qm-input, .qm-select-wrap, .qm-date-wrap, .qm-toggle-wrap, .qm-variant';
// What a value can come to is known from its control: these stay short whatever is entered.
const SHORT = '.qm-select-wrap, .qm-date-wrap, .qm-toggle-wrap, .qm-input';
const LONG = '.qm-variant, .qm-date-segment:nth-of-type(6)';
const TOP = '.qm-fields > .qm-field, .qm-object-flat > .qm-object-grid > .qm-object-prop';

function oneLine(el: Element): boolean {
	if (!el.querySelector(':scope > .qm-field-label-row')) return false;
	const host = el.querySelector(
		':scope > .qm-field-stack > .qm-field-control, :scope > .qm-prop-stack'
	);
	return !!host && [...host.children].some((child) => child.matches(ONE_LINE));
}

interface Shape {
	title?: string;
	values?: string[];
	[part: string]: unknown;
}

const words = (key: string) => {
	const said = key.replace(/_/g, ' ');
	return said[0]!.toUpperCase() + said.slice(1);
};

/** The longest choice each `enum` in a quill's schema offers, under the label its field wears. */
export function widestChoices(schema: unknown): Map<string, string> {
	const found = new Map<string, string>();
	const walk = (node: unknown, key: string) => {
		if (!node || typeof node !== 'object') return;
		const shape = node as Shape;
		if (Array.isArray(shape.values)) {
			const label = shape.title ?? words(key);
			for (const choice of shape.values.map(words))
				if (choice.length > (found.get(label)?.length ?? 0)) found.set(label, choice);
		}
		for (const [name, part] of Object.entries(node)) walk(part, name);
	};
	walk(schema, 'schema');
	return found;
}

interface Named extends Shape {
	type?: string;
	ui?: { group?: string };
	fields?: Record<string, Named>;
	properties?: Record<string, Named>;
	variants?: Record<string, Record<string, Named>>;
}

/** Every label a value can stand beside, with how far in it starts. A list or a table names
 *  itself over its value, so its label is no part of the column. */
export function columnLabels(schema: Record<string, Named>): [string, number][] {
	const found: [string, number][] = [];
	const walk = (fields: Record<string, Named> | undefined, inset: number) => {
		for (const [key, field] of Object.entries(fields ?? {})) {
			const nested = field.type?.startsWith('object');
			if (nested) walk(field.properties, field.ui?.group ? 12 : inset);
			else if (!field.type?.startsWith('array')) found.push([field.title ?? words(key), inset]);
			for (const part of Object.values(field.variants ?? {})) walk(part, 12);
		}
	};
	for (const kind of Object.values(schema)) walk(kind.fields, 0);
	return found;
}

const ink = document.createElement('canvas').getContext('2d')!;
function wide(el: Element, text: string): number {
	const { fontWeight, fontSize, fontFamily } = getComputedStyle(el);
	ink.font = `${fontWeight} ${fontSize} ${fontFamily}`;
	return ink.measureText(text).width;
}

/** What a chip cannot be narrower than: its label and the mark that explains it, and the value
 *  its control could come to. */
function need(el: HTMLElement, choices: Map<string, string>): { chip: number; value: number } {
	const label = el.querySelector('.qm-field-label')!;
	const name = label.textContent?.trim() ?? '';
	const select = el.querySelector('.qm-select');
	const value = select
		? wide(select, choices.get(name) ?? '') + 24
		: el.querySelector('.qm-date-wrap')
			? wide(el.querySelector('.qm-date-segment') ?? label, '00 / 00 / 0000') + 24
			: 0;
	return {
		chip: Math.ceil(Math.max(wide(label, name) + 22, value)) + 28,
		value: Math.ceil(value) + 24
	};
}

/** Sets the label column to the widest label it can hold on a line. It is read off the schema, so
 *  opening a section or adding a card never moves the edge the values stand on. */
export function fitLabels(pane: HTMLElement, labels: [string, number][]): void {
	const label = pane.querySelector('[data-row] .qm-field-label');
	if (!label) return;
	const most = 7.25 * parseFloat(getComputedStyle(document.documentElement).fontSize);
	const widths = labels.map(([name, inset]) => Math.ceil(wide(label, name)) + inset + 1);
	const fits = Math.max(0, ...widths.filter((width) => width <= most));
	pane.style.setProperty('--name', `${fits || most}px`);
}

/** Marks each field that fits a label-and-value row, and where it stands in its run, so a run
 *  of them draws as one raised panel. */
export function markRows(pane: HTMLElement, choices: Map<string, string>): void {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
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
		const least = need(el, choices);
		const short = el.querySelector('.qm-date-wrap, .qm-input, .qm-select');
		el.dataset.box = short && least.value <= 10 * rem ? 'short' : '';
		if (!el.matches(TOP)) {
			el.dataset.row = 'nested';
			continue;
		}
		el.dataset.span = el.querySelector(SHORT) && !el.querySelector(LONG) ? 'short' : 'long';
		el.style.setProperty('--need', `${least.chip}px`);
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
	const field = [...(body?.querySelectorAll<HTMLElement>('.qm-field, .qm-object-prop') ?? [])].find(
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
		if (target.closest('label') && chip.querySelector('.qm-select')) return chip;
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
		event.preventDefault();
		if (chip.contains(document.activeElement) && !chip.querySelector('.qm-select')) return;
		const select = chip.querySelector<HTMLElement>('.qm-select');
		if (date) date.focus();
		else if (select) {
			// The list opens on a pointer that lands on it, or on this key: a click does neither.
			select.focus();
			select.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
			);
		} else chip.querySelector<HTMLElement>('.qm-field-label')?.click();
		// Past the end of the text is its end, where a press on a line of text puts the caret.
		const text = document.activeElement;
		if (!text?.matches('.ProseMirror') || !chip.contains(text)) return;
		if (event.clientX < text.getBoundingClientRect().left) return;
		getSelection()?.selectAllChildren(text);
		getSelection()?.collapseToEnd();
	};
	pane.addEventListener('mousedown', down);
	pane.addEventListener('click', click);
	return () => {
		pane.removeEventListener('mousedown', down);
		pane.removeEventListener('click', click);
	};
}
