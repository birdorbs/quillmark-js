// Hand-written typings for `browser.mjs`, which quillmark's suite imports from TypeScript.
// Signatures only: the prose is the script's, and a second copy of it here would drift
// against the one a reader of the implementation sees.

export interface Viewport {
	width: number;
	height: number;
}

export function load<T>(url: string, expression: string, viewport: Viewport): Promise<T>;

export interface Page {
	evaluate<T>(expression: string): Promise<T>;
	reload(): Promise<void>;
	type(text: string): Promise<void>;
}

export function visit<T>(
	url: string,
	viewport: Viewport,
	drive: (page: Page) => Promise<T>
): Promise<T>;
