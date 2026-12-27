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
	/** The field, card or body at fault, as the engine's `Diagnostic.path` spells it. */
	path?: string;
	file?: string;
	line?: number;
	column?: number;
	hint?: string;
	/** The facts the message interpolates, as `Diagnostic.args`. */
	args?: Diagnostic['args'];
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
	if (d.path !== undefined) out.path = d.path;
	if (d.location !== undefined) {
		out.file = d.location.file;
		out.line = d.location.line;
		out.column = d.location.column;
	}
	if (d.hint !== undefined) out.hint = d.hint;
	if (d.args !== undefined && Object.keys(d.args).length > 0) out.args = d.args;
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

/** The diagnostics as a person reads them: warnings sharing a code and message as the first of
 *  them, with the places they name and how many there were, so one cause repeated across a
 *  document is one entry. Errors stay one each. `--json` reports every diagnostic. */
export function collapsed(
	diagnostics: Diagnostic[]
): { diagnostic: Diagnostic; paths: string[]; count: number }[] {
	const out: { diagnostic: Diagnostic; paths: string[]; count: number }[] = [];
	const at = new Map<string, number>();
	for (const d of diagnostics) {
		const key = d.severity === 'warning' ? JSON.stringify([d.code, d.message]) : undefined;
		const seen = key === undefined ? undefined : at.get(key);
		if (seen !== undefined) {
			const { paths } = out[seen]!;
			out[seen]!.count++;
			if (d.path !== undefined && !paths.includes(d.path)) paths.push(d.path);
		} else {
			if (key !== undefined) at.set(key, out.length);
			out.push({ diagnostic: d, paths: d.path === undefined ? [] : [d.path], count: 1 });
		}
	}
	return out;
}

/** A diagnostic of quillmark's own, shaped as the engine's. */
export const said = (
	severity: 'error' | 'warning',
	code: string,
	message: string,
	hint?: string
): Diagnostic =>
	({ severity, code, message, ...(hint === undefined ? {} : { hint }) }) as Diagnostic;

/** The engine's printer of a diagnostic, its severity spelled as the CLI's own lines spell it. A
 *  parser's message may open with the severity itself. */
export async function formatter(): Promise<(d: Diagnostic) => string> {
	const { init } = await import('@quillmark/wasm');
	const { formatDiagnostic } = await init();
	return (d) =>
		formatDiagnostic(d).replace(/^\[(ERROR|WARN)\] (?:error: )?/, (_, tag) =>
			tag === 'ERROR' ? 'error: ' : 'warning: '
		);
}
