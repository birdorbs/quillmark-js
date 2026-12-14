// Both doors out of the document end here (INVARIANTS §"The document has doors").

/** Hand `content` to the browser as a download named `name`. The anchor is in the
 *  document for the click, since some engines ignore a synthetic one that is not, and
 *  both it and its URL come down a task later, since the browser may not have read the
 *  blob by the time `click` returns. */
export function save(content: string | Uint8Array, name: string, type: string): void {
	// `BlobPart` takes an `ArrayBuffer`-backed view; wasm output is one.
	const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	a.style.display = 'none';
	document.body.appendChild(a);
	a.click();
	setTimeout(() => {
		a.remove();
		URL.revokeObjectURL(url);
	}, 0);
}

/** A document's name as a file's stem: the characters a file system refuses dropped, runs
 *  of space one, and trailing dots gone, since Windows strips them. Empty where nothing is
 *  left. */
export function stemOf(name: string): string {
	return name
		.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 120)
		.replace(/[. ]+$/, '');
}
