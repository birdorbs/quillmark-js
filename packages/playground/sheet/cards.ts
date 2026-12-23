/** Puts a card's printed `name` field where the card's own name stood, so the heading a reader
 *  edits is the one the page prints. */
export function headCards(pane: HTMLElement, name: string): void {
	for (const card of pane.querySelectorAll<HTMLElement>('.qm-card:not(.qm-main)')) {
		const rename = card.querySelector<HTMLElement>('.qm-card-rename');
		if (!rename || card.querySelector('[data-heads]')) continue;
		const field = [...card.querySelectorAll<HTMLElement>('.qm-fields > .qm-field')].find(
			(el) => el.querySelector('.qm-field-label')?.textContent?.trim() === name
		);
		if (!field) continue;
		field.dataset.heads = '';
		field.dataset.title = '';
		delete field.dataset.row;
		rename.before(field);
		rename.hidden = true;
	}
}
