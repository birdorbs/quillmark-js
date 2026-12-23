// What the panel of a reference to one work holds in place of its markdown (`inline-atoms.ts`): the
// page, and whether the sentence names its authors. They spell the reference as the engine does and
// hand it to the panel's own commit, which has the engine read it back.
import { islandSource, type RefProps } from './islands.js';
import type { AtomStrings } from './inline-atoms.js';
import { oneLine } from './storable.js';

export class RefControls {
	readonly dom = document.createElement('span');
	readonly #detail = document.createElement('input');
	readonly #prose = document.createElement('input');
	readonly #proseName = document.createElement('span');
	#props: RefProps | undefined;

	/** `commit` is run as a control settles. */
	constructor(commit: () => void) {
		this.dom.className = 'qm-ref-controls';
		this.#detail.className = 'qm-input qm-focus-ring';
		this.#prose.type = 'checkbox';
		this.#prose.className = 'qm-ref-check qm-focus-ring';
		this.#detail.addEventListener('change', commit);
		this.#prose.addEventListener('change', () => {
			commit();
			// A press on its name, and in Safari one on the box, leaves the focus on the text.
			this.#prose.focus();
		});
		const prose = document.createElement('label');
		prose.append(this.#prose, this.#proseName);
		this.dom.append(this.#detail, prose);
	}

	/** Stand on `props`, a reference to one work, or on none, hidden. What is being typed stays. */
	sync(props: RefProps | undefined, strings: AtomStrings): void {
		this.dom.hidden = !props;
		this.#props = props;
		this.#detail.placeholder = strings.referenceDetail;
		this.#detail.setAttribute('aria-label', strings.referenceDetail);
		this.#proseName.textContent = strings.referenceInSentence;
		const typing = this.dom.ownerDocument.activeElement === this.#detail;
		const typed = this.#detail.value;
		this.restore();
		if (typing) this.#detail.value = typed;
	}

	/** The controls back to what the reference holds. */
	restore(): void {
		if (!this.#props) return;
		this.#detail.value = this.#props.items[0]!.suffix ?? '';
		this.#prose.checked = this.#props.form === 'prose';
	}

	/** The reference the controls spell. */
	source(): string {
		const suffix = oneLine(this.#detail.value);
		const props: RefProps = {
			items: [{ key: this.#props!.items[0]!.key, ...(suffix && { suffix }) }],
			...(this.#prose.checked && { form: 'prose' as const })
		};
		return islandSource({ type: 'ref', props })!;
	}
}
