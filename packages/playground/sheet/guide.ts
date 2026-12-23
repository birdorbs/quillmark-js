// What the flat page says to someone who has never seen it, read off the quill's own schema.
// A field with no default is one the document asks for; a blank default is one it can go
// without; any other default is already an answer.
import type { QuillFieldSchema, QuillSchema } from '@quillmark/wasm';

const FIELD = '[data-title], .qm-field, .qm-object-flat > .qm-object-grid > .qm-object-prop';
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

/** The schema of the field drawn at `field`. */
export function schemaAt(field: Element, schema: QuillSchema): QuillFieldSchema | undefined {
	const kind = kindOf(field, schema);
	return kind && schemaOf(field, kind);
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
	const select = field.querySelector('.qm-select');
	if (select) return select.matches('[data-ghosted]:not([data-ghosted=default])');
	if (field.querySelector('.qm-toggle')) return false;
	return ![...field.querySelectorAll(LEAF)].some((leaf) => said(leaf).trim());
}

/** Every text in a card's seed, however deep its fields nest. */
const texts = (seed: unknown): string[] =>
	typeof seed === 'string'
		? [seed]
		: seed && typeof seed === 'object'
			? Object.values(seed).flatMap(texts)
			: [];
const bare = (text: string) => text.replace(/\s+/g, '');
const article = (noun: string) => (/^[aeiou]/i.test(noun) ? 'an' : 'a');

/** How wide a name is on one line, wrapped or not. */
function inked(name: Element): number {
	const range = document.createRange();
	range.selectNodeContents(name);
	return [...range.getClientRects()].reduce((sum, line) => sum + line.width, 0);
}

/** Says in each unanswered field whether the document needs it, and marks the text a new card
 *  arrives holding as a sample until it is typed over. */
export function invite(pane: HTMLElement, schema: QuillSchema): void {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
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
		// With no room for the word after a long label, it stands where the value will: a label that
		// lost a line at the first keystroke would move the fields below.
		const name = field.querySelector('.qm-field-label > span');
		const room = field.querySelector('.qm-field-label-row')?.clientWidth;
		if (name && room)
			field.toggleAttribute(
				'data-tight',
				'half' in field.dataset && inked(name) + 4.1 * rem > room
			);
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
		const samples = new Set(texts(kind.seed).map(bare));
		for (const leaf of field.querySelectorAll(LEAF))
			leaf.parentElement!.toggleAttribute('data-sample', samples.has(bare(said(leaf))));
	}
}

/** Opens, in each card, the first section that holds a field the document asks for and does not
 *  have. */
export function openNeeded(pane: HTMLElement): void {
	const top = pane.scrollTop;
	for (const stack of pane.querySelectorAll('.qm-groups')) {
		const head = stack
			.querySelector('.qm-group:has([data-ask=need])')
			?.querySelector<HTMLElement>('.qm-group-header');
		if (head?.ariaExpanded === 'false') head.click();
	}
	const until = performance.now() + 450;
	const hold = (now: number) => {
		pane.scrollTop = top;
		if (now < until) requestAnimationFrame(hold);
	};
	requestAnimationFrame(hold);
}

/** Selects a sample as it is entered, so the first key replaces it. */
export function pickSamples(pane: HTMLElement): () => void {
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
	pane.addEventListener('focusin', enter);
	return () => {
		clearTimeout(due);
		pane.removeEventListener('focusin', enter);
	};
}
