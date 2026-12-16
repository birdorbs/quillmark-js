// The files a page written by `build --single-file` carries inside itself: the wasm, the fonts
// and the packed quills, which a page opened from disk cannot fetch beside it
// (INVARIANTS §"The single file carries its files"). Imported first, so the page's `fetch`
// answers the carried scheme before any module asks it.

/** The scheme the single build names each emitted file by (`vite.config.ts`). */
const SCHEME = 'quillmark-file:';

/** Where the carried quiver sits among the files, as it sits beside a built site. */
const QUIVER = 'quiver/';

/** The element holding the files: base64 of one gzip stream, every file end to end, with
 *  `data-index` naming each as `[path, length]` in order (`src/app/single.ts`). */
const carrier = document.getElementById('quillmark-files');

/** Whether this page carries its own files rather than reading them beside it. */
export const carried = carrier !== null;

let unpacking: Promise<Map<string, Uint8Array<ArrayBuffer>>> | undefined;

function unpack(): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
	unpacking ??= (async () => {
		const text = atob(carrier!.textContent!.trim());
		const packed = new Uint8Array(text.length);
		for (let i = 0; i < text.length; i++) packed[i] = text.charCodeAt(i);
		const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
		const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
		const index = JSON.parse(carrier!.dataset.index!) as [string, number][];
		const files = new Map<string, Uint8Array<ArrayBuffer>>();
		let at = 0;
		for (const [path, length] of index) {
			files.set(path, bytes.subarray(at, at + length));
			at += length;
		}
		return files;
	})();
	return unpacking;
}

const TYPES: Record<string, string> = {
	wasm: 'application/wasm',
	ttf: 'font/ttf',
	otf: 'font/otf',
	json: 'application/json'
};

if (carried) {
	const fetched = globalThis.fetch.bind(globalThis);
	globalThis.fetch = (input, init) => {
		const url = input instanceof Request ? input.url : String(input);
		if (!url.startsWith(SCHEME)) return fetched(input, init);
		const path = url.slice(SCHEME.length);
		return unpack().then((files) => {
			const bytes = files.get(path);
			if (bytes === undefined) return new Response(null, { status: 404 });
			const type = TYPES[path.slice(path.lastIndexOf('.') + 1)] ?? 'application/octet-stream';
			return new Response(bytes, { headers: { 'content-type': type } });
		});
	};
}

/** The packed quills the page carries, keyed as a built quiver's files are; none on a page
 *  that reads them beside it. */
export function carriedQuiver(): Promise<Map<string, Uint8Array<ArrayBuffer>>> | undefined {
	if (!carried) return undefined;
	return unpack().then(
		(files) =>
			new Map(
				[...files]
					.filter(([path]) => path.startsWith(QUIVER))
					.map(([path, bytes]) => [path.slice(QUIVER.length), bytes])
			)
	);
}
