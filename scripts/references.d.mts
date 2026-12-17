// Hand-written typings for `references.mjs`, which quillmark's suite imports from
// TypeScript. Signatures only: the prose is the script's, and a second copy of it here
// would drift against the one a reader of the implementation sees.

export const PAGES: string[];
export const OUT: string;
export function pinnedTag(): string;
export function stamp(tag: string, name: string): string;
export function transform(source: string, name: string, tag: string): string;
export function expected(options?: { tag?: string; from?: string }): Promise<Map<string, string>>;
