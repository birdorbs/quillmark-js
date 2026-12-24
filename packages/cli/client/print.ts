// The document's PDF, on its way to paper (INVARIANTS §"Print prints the document's PDF").

/** Whether this browser prints a framed PDF: Chromium, the one that has `userAgentData`, with
 *  its PDF viewer on. A policy can turn the viewer off, and a framed PDF then downloads. */
function prints(): boolean {
	const { userAgentData } = navigator as { userAgentData?: { brands: { brand: string }[] } };
	return (
		navigator.pdfViewerEnabled &&
		(userAgentData?.brands.some(({ brand }) => brand === 'Chromium') ?? false)
	);
}

/** The viewer reads the PDF again when it prints, so its URL outlives the press. */
const HELD_MS = 10 * 60 * 1000;

let frame: HTMLIFrameElement | undefined;

/** The viewer fires no `afterprint` here, so a frame stands until the next print. */
async function printFramed(url: string): Promise<void> {
	frame?.remove();
	const at = document.createElement('iframe');
	frame = at;
	at.setAttribute('aria-hidden', 'true');
	at.tabIndex = -1;
	// Off screen rather than `display: none`, under which the viewer never loads.
	at.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0';
	const loaded = new Promise((resolve) => at.addEventListener('load', resolve, { once: true }));
	at.src = url;
	document.body.appendChild(at);
	await loaded;
	at.contentWindow!.focus();
	at.contentWindow!.print();
}

/**
 * Take `pdf` to the system's way of printing, and answer whether there was one. Called in the
 * task of the press, which a share sheet and a new tab both need.
 */
export async function print(pdf: Uint8Array, name: string): Promise<boolean> {
	const type = 'application/pdf';
	// `BlobPart` takes an `ArrayBuffer`-backed view; wasm output is one.
	const file = new File([pdf as BlobPart], name, { type });
	if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file] });
			return true;
		} catch (err) {
			// The reader closed the sheet.
			if (err instanceof DOMException && err.name === 'AbortError') return true;
		}
	}
	const url = URL.createObjectURL(file);
	setTimeout(() => URL.revokeObjectURL(url), HELD_MS);
	if (prints()) {
		try {
			await printFramed(url);
			return true;
		} catch {
			// A page on disk may not reach into the frame.
		}
	}
	return window.open(url, '_blank') !== null;
}

/** The sheets a printer holds unless told otherwise, short side first, in points. */
const USUAL = [
	[612, 792],
	[595.28, 841.89]
];

/** A page's size as a reader looks for it on a box of paper, or undefined for a sheet a
 *  printer already holds. */
export function paperOf(page: { widthPt: number; heightPt: number }): string | undefined {
	const [short, long] = [page.widthPt, page.heightPt].sort((a, b) => a - b);
	if (USUAL.some(([w, h]) => Math.abs(w! - short!) < 2 && Math.abs(h! - long!) < 2))
		return undefined;
	const inches = (pt: number): number => Number((pt / 72).toFixed(3));
	const mm = (pt: number): number => Math.round((pt / 72) * 25.4);
	return `${inches(short!)} × ${inches(long!)} in (${mm(short!)} × ${mm(long!)} mm)`;
}
