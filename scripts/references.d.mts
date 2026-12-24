// Typings for `references.mjs`, which the cli suite imports from TypeScript.

export const PAGES: Record<string, string>;
export const OUT: string;
export function stampedCommit(): string;
export function stamp(commit: string, name: string): string;
export function transform(source: string, name: string, commit: string): string;
export function expected(options: { commit: string; from?: string }): Promise<Map<string, string>>;
