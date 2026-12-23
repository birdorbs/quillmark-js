// What the flat page says to someone who has never seen it, read off the quill's own schema.
// A field with no default is one the document asks for; a blank default is one it can go
// without; any other default is already an answer.
import type { QuillFieldSchema, QuillSchema } from '@quillmark/wasm';

const FIELD = '.qm-field, .qm-object-flat > .qm-object-grid > .qm-object-prop';
const LEAF = '.ProseMirror, .qm-input';
type Kind = QuillSchema[string];

function kindOf(field: Element, schema: QuillSchema): Kind | undefined {
	const card = field.closest('.qm-card');
	if (!card || card.matches('.qm-main')) return schema.main;
	const title = card.querySelector<HTMLInputElement>('.qm-card-title');
	const shown = title?.dataset.kind ?? title?.placeholder;
	return Object.entries(schema).find(
		([name, kind]) => name !== 'main' && (kind.title ?? name) === shown
	)?.[1];
}

/** A field's schema, by the address its label's id spells: `main:from`, then `-p-` a member. */
function schemaOf(field: Element, kind: Kind): QuillFieldSchema | undefined {
	const label = field.querySelector('.qm-field-label');
	const id = label?.getAttribute('for') || label?.id;
	const path = id
		?.split('-3a-')[1]
		?.replace(/-label$/, '')
		.split('-p-');
	if (!path) return;
	const top = kind.fields[path[0]!];
	return path[1] ? top?.properties?.[path[1]] : top;
}

const said = (leaf: Element) =>
	leaf instanceof HTMLInputElement
		? leaf.value
		: leaf.querySelector('.qm-prose-placeholder')
			? ''
			: (leaf.textContent ?? '');

function blank(field: Element): boolean {
	const date = field.querySelector('.qm-date');
	if (date) return !!date.querySelector('[data-ghosted=hint]');
	if (field.querySelector('.qm-select, .qm-toggle')) return false;
	return ![...field.querySelectorAll(LEAF)].some((leaf) => said(leaf).trim());
}

const article = (noun: string) => (/^[aeiou]/i.test(noun) ? 'an' : 'a');

/** Says in each unanswered field whether the document needs it, and marks the text a new card
 *  arrives holding as a sample until it is typed over. */
export function invite(pane: HTMLElement, schema: QuillSchema): void {
	for (const field of pane.querySelectorAll<HTMLElement>(FIELD)) {
		const kind = kindOf(field, schema);
		const own = kind && schemaOf(field, kind);
		if (!kind || !own || own.type === 'object') continue;
		const none = own.default === undefined;
		const spare =
			own.default === '' ||
			(Array.isArray(own.default) && !own.default.length) ||
			own.type.endsWith('?');
		const ask = !blank(field) ? '' : spare ? 'spare' : none ? 'need' : '';
		if (field.dataset.ask !== ask) field.dataset.ask = ask;
		// A date and a list draw a hint of their own where the word would stand.
		field.toggleAttribute('data-ask-label', !!field.querySelector('.qm-date, .qm-array-foot'));
		const label = field.querySelector('.qm-field-label')?.textContent?.trim() ?? '';
		const words =
			'title' in field.dataset
				? `Add ${article(label)} ${label.toLowerCase()}`
				: spare
					? 'Optional'
					: 'Fill in';
		field.style.setProperty('--invite', JSON.stringify(words));
		const samples = new Set(Object.values(kind.seed ?? {}).flat());
		for (const leaf of field.querySelectorAll(LEAF))
			leaf.parentElement!.toggleAttribute('data-sample', samples.has(said(leaf)));
	}
}

/** Opens each section that holds a field the document asks for and does not have. */
export function openNeeded(pane: HTMLElement): void {
	const top = pane.scrollTop;
	for (const group of pane.querySelectorAll('.qm-group')) {
		const head = group.querySelector<HTMLElement>('.qm-group-header');
		if (head?.ariaExpanded === 'false' && group.querySelector('[data-ask=need]'))
			head.dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
	}
	const until = performance.now() + 450;
	const hold = (now: number) => {
		pane.scrollTop = top;
		if (now < until) requestAnimationFrame(hold);
	};
	requestAnimationFrame(hold);
}

/** Makes a whole chip one press: anywhere on it reaches the value, and a list of choices opens.
 *  A sample is selected as it is entered, so the first key replaces it. */
export function pressWhole(pane: HTMLElement): () => void {
	let wasOpen = false;
	const down = (event: Event) => {
		const field = (event.target as Element).closest('[data-row]');
		wasOpen = !!field?.querySelector('.qm-select[aria-expanded=true]');
	};
	const press = (event: MouseEvent) => {
		const at = event.target as Element;
		const field = at.closest<HTMLElement>('[data-row]');
		if (!field || at.closest('button, input, [contenteditable=true], [role=spinbutton]')) return;
		const select = field.querySelector<HTMLElement>('.qm-select');
		if (select && at.closest('.qm-object')) return;
		if (select) {
			event.preventDefault();
			select.focus();
			if (!wasOpen)
				select.dispatchEvent(
					new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
				);
		} else if (!field.contains(document.activeElement))
			field.querySelector<HTMLElement>(`${LEAF}, [role=spinbutton]`)?.focus();
	};
	let due = 0;
	const enter = (event: FocusEvent) => {
		const leaf = event.target as HTMLElement;
		if (!leaf.matches(LEAF) || !leaf.parentElement?.hasAttribute('data-sample')) return;
		const all = () => {
			if (document.activeElement !== leaf || !leaf.parentElement?.hasAttribute('data-sample'))
				return;
			if (leaf instanceof HTMLInputElement) leaf.select();
			else getSelection()?.selectAllChildren(leaf);
		};
		clearTimeout(due);
		due = window.setTimeout(all);
		leaf.addEventListener('pointerup', () => (due = window.setTimeout(all)), { once: true });
	};
	pane.addEventListener('pointerdown', down, true);
	pane.addEventListener('click', press);
	pane.addEventListener('focusin', enter);
	return () => {
		clearTimeout(due);
		pane.removeEventListener('pointerdown', down, true);
		pane.removeEventListener('click', press);
		pane.removeEventListener('focusin', enter);
	};
}
