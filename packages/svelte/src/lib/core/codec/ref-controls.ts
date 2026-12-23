// What the panel of a reference to one thing holds in place of its markdown (`inline-atoms.ts`): for
// a work, the page and whether the sentence names its authors, and for something in the document,
// whether its number stands alone. They spell the reference as the engine does and hand it to the
// panel's own commit, which has the engine read it back.
import { islandSource, type RefProps } from './islands.js';
import type { AtomStrings } from './inline-atoms.js';
import type { RefDrawing } from './refs.js';
import { oneLine } from './storable.js';

/** What the controls stand at. */
interface Choice {
	detail: string;
	/** The authors in the sentence, or the number alone. */
	checked: boolean;
}

/** Where the controls stand on a reference, `undefined` where they would lose some of it. */
function choiceOf({ items, form }: RefProps, names: RefDrawing['names']): Choice | undefined {
	const [{ prefix, suffix = '' }] = items as [RefProps['items'][number]];
	const other = names === 'work' ? form === 'bare' : form === 'prose' || suffix !== '';
	if (!names || prefix || other) return undefined;
	return { detail: suffix, checked: form !== undefined };
}

export class RefControls {
	readonly dom = document.createElement('span');
	readonly #detail = document.createElement('input');
	readonly #detailName = document.createElement('span');
	readonly #check = document.createElement('input');
	readonly #checkName = document.createElement('span');
	#props: RefProps | undefined;
	#names: RefDrawing['names'];

	/** `commit` is run as a control settles. */
	constructor(commit: () => void) {
		this.dom.className = 'qm-ref-controls';
		this.#detail.className = 'qm-input qm-focus-ring';
		this.#check.type = 'checkbox';
		this.#check.className = 'qm-ref-check qm-focus-ring';
		this.#detail.addEventListener('change', commit);
		this.#check.addEventListener('change', () => {
			commit();
			// A press on its name, and in Safari one on the box, leaves the focus on the text.
			this.#check.focus();
		});
		const detail = document.createElement('label');
		detail.append(this.#detailName, this.#detail);
		const check = document.createElement('label');
		check.append(this.#check, this.#checkName);
		this.dom.append(detail, check);
	}

	/** Stand on a reference whose one key names `names`; hidden, and false, where the controls would
	 *  lose some of it. What is being typed stays. */
	sync(props: RefProps, names: RefDrawing['names'], strings: AtomStrings): boolean {
		const choice = choiceOf(props, names);
		this.dom.hidden = !choice;
		this.#props = props;
		this.#names = names;
		if (!choice) return false;
		this.#detail.placeholder = strings.referenceDetailExample;
		this.#detailName.textContent = strings.referenceDetail;
		this.#detail.parentElement!.hidden = names !== 'work';
		this.#checkName.textContent =
			names === 'work' ? strings.referenceInSentence : strings.referenceNumberOnly;
		this.#check.checked = choice.checked;
		if (this.dom.ownerDocument.activeElement !== this.#detail) this.#detail.value = choice.detail;
		return true;
	}

	/** The controls back to what the reference holds. */
	restore(): void {
		const choice = this.#props && choiceOf(this.#props, this.#names);
		if (!choice) return;
		this.#detail.value = choice.detail;
		this.#check.checked = choice.checked;
	}

	/** The reference the controls spell. */
	source(): string {
		const suffix = oneLine(this.#detail.value);
		const form = this.#names === 'work' ? 'prose' : 'bare';
		const props: RefProps = {
			items: [{ key: this.#props!.items[0]!.key, ...(suffix && { suffix }) }],
			...(this.#check.checked && { form })
		};
		return islandSource({ type: 'ref', props })!;
	}
}
