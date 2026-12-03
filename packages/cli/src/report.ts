/**
 * The one object every verb prints under `--json` (INVARIANTS §"Output and exit codes"), and
 * the exit codes beside it.
 */

import type { Diagnostic } from '@quillmark/wasm';

/** Done; the thing checked or rendered is wrong; the invocation is wrong. */
export const EXIT = { ok: 0, wrong: 1, usage: 2 } as const;

export interface ReportDiagnostic {
	severity: 'error' | 'warning';
	code?: string;
	message: string;
	file?: string;
	line?: number;
	col?: number;
	hint?: string;
}

export interface Report {
	ok: boolean;
	files: string[];
	diagnostics: ReportDiagnostic[];
	next?: string;
	[extra: string]: unknown;
}

export function toReport(d: Diagnostic): ReportDiagnostic {
	const out: ReportDiagnostic = { severity: d.severity, message: d.message };
	if (d.code !== undefined) out.code = d.code;
	if (d.location !== undefined) {
		out.file = d.location.file;
		out.line = d.location.line;
		out.col = d.location.column;
	}
	if (d.hint !== undefined) out.hint = d.hint;
	return out;
}

/** Each diagnostic once, by what it prints as, in first-seen order. */
export function unique(diagnostics: Diagnostic[]): Diagnostic[] {
	const seen = new Set<string>();
	return diagnostics.filter((d) => {
		const key = JSON.stringify([d.severity, d.code, d.message, d.location, d.path]);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** A diagnostic of quillmark's own, shaped as the engine's. */
export const said = (
	severity: 'error' | 'warning',
	code: string,
	message: string,
	hint?: string
): Diagnostic =>
	({ severity, code, message, ...(hint === undefined ? {} : { hint }) }) as Diagnostic;
