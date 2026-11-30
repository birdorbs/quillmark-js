/** Hand `content` to the browser as a download named `name`, of media type `type`: an
 *  artifact's `bytes` and `mimeType`, or a document's markdown. */
export function saveFile(content: string | Uint8Array, name: string, type: string): void {
	// `BlobPart` takes an `ArrayBuffer`-backed view; wasm output is one.
	const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	a.click();
	URL.revokeObjectURL(url);
}
