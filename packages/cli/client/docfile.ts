// A document as a file: its stored JSON, the payload a link carries and the drawer keeps
// (INVARIANTS §"A file carries the document").
import { stemOf } from './save.js';

/** What Download editable copy appends to the document's name. */
export const EXTENSION = '.quillmark.json';

export const TYPE = 'application/json';

/** What Open file offers to pick: any JSON, since a renamed file is still the document. */
export const ACCEPT = `.json,${TYPE}`;

/** The file a document named `name` saves as, named by `fallback` where `name` leaves no
 *  stem. */
export function fileNameOf(name: string, fallback: string): string {
	return `${stemOf(name) || stemOf(fallback)}${EXTENSION}`;
}

/** The name a file gives the document it holds: its own less `.json`, and less `.quillmark`
 *  where a browser's ` (1)` for a second download of one name follows it. */
export function nameOfFile(file: string): string {
	return file
		.replace(/\.json$/i, '')
		.replace(/\.quillmark(?=(?: \(\d+\))?$)/i, '')
		.trim();
}
