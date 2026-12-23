/** The field that names each card on the page, by quill and kind: the host's to say
 *  (`VisualEditor`'s `titleFields`), the schema having no place for it. */
export const TITLE_FIELDS: Record<string, Readonly<Record<string, string>>> = {
	invoice: { main: 'number' },
	letter: { main: 'subject' },
	showcase: { main: 'title', section: 'heading' },
	usaf_memo: { main: 'subject' }
};
