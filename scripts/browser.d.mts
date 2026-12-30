// Typings for `browser.mjs`, which the cli suite imports from TypeScript.

export interface Viewport {
	width: number;
	height: number;
	/** A touch screen, where the page is otherwise under a mouse. */
	touch?: boolean;
}

export function load<T>(url: string, expression: string, viewport: Viewport): Promise<T>;

export interface Page {
	evaluate<T>(expression: string): Promise<T>;
	reload(): Promise<void>;
	type(text: string): Promise<void>;
	click(at: { x: number; y: number }, hold?: number): Promise<void>;
}

export function visit<T>(
	url: string,
	viewport: Viewport,
	drive: (page: Page) => Promise<T>
): Promise<T>;
