// A list's own undo (`ArrayField`). A change to the rows (an insert, a remove, a split, a
// join, a spill, a move) lives in no leaf's history, so the list keeps its steps itself. A
// step is taken back only while the rows stand as the step left them: an edit in a row since
// is the row's to undo first, and once its own undo brings the rows back, the step is next.
// Taking a step back can unmount the row whose undo led there and its redo with it, so what the
// rows held before that undo is kept as a step past the one taken back, which redo walks to.

/** Where the focus was in the list: the row holding it, and a prose row's caret. */
export interface ListFocus {
	id: string;
	caret?: number;
}

/** The rows at one end of a step: their ids, their values and the focus among them. */
export interface ListRows {
	ids: string[];
	values: unknown[];
	/** The list was not written: `values` is the default it drew, or nothing. */
	unset?: boolean;
	focus?: ListFocus;
}

/** One change to the rows, from `before` to `after`. */
export interface ListStep {
	before: ListRows;
	after: ListRows;
}

export interface ListHistory {
	/** Record a step, dropping every step undone before it. */
	record(step: ListStep): void;
	/** A chord the list leaves to a row, the rows standing as `rows`. The function returned
	 *  takes the values the row's own step left. */
	left(rows: ListRows): (values: unknown[]) => void;
	/** The latest step that can be undone. */
	latest(): ListStep | undefined;
	/** Take the latest step back (`redo` false) or forward again, where `values` still stand
	 *  where it would start from. The rows it leaves, or `undefined` where nothing moved. */
	take(redo: boolean, values: unknown[]): ListRows | undefined;
}

/** How many steps a list keeps each way. */
const DEPTH = 100;

/**
 * A list's history. `same` says whether two value lists are one: a record's blank cells read
 * as absent to it, since a cell typed in and undone back to empty commits its empty answer
 * where the step's row had no key.
 */
export function listHistory(same: (a: unknown[], b: unknown[]) => boolean): ListHistory {
	let done: ListStep[] = [];
	let undone: ListStep[] = [];
	/** The run of chords left to rows: the rows where it began, and the values it stands at. */
	let run: { from: ListRows; at: unknown[] } | undefined;
	return {
		record(step) {
			done = [...done.slice(1 - DEPTH), step];
			undone = [];
			run = undefined;
		},
		left(rows) {
			if (!run || !same(rows.values, run.at)) run = { from: rows, at: rows.values };
			const now = run;
			return (values) => {
				now.at = values;
			};
		},
		latest: () => done.at(-1),
		take(redo, values) {
			const step = (redo ? undone : done).at(-1);
			if (!step) return undefined;
			const [from, to] = redo ? [step.before, step.after] : [step.after, step.before];
			if (!same(values, from.values)) return undefined;
			if (redo) {
				undone = undone.slice(0, -1);
				done = [...done, step];
			} else {
				done = done.slice(0, -1);
				const typed = run && same(values, run.at) && !same(run.from.values, values);
				undone = [...undone, ...(typed ? [{ before: from, after: run!.from }] : []), step];
			}
			run = undefined;
			return to;
		}
	};
}

/** Whether two value lists are one, compared by JSON after `norm` reads each element. */
export function sameValues(
	a: unknown[],
	b: unknown[],
	norm: (value: unknown) => unknown = (value) => value
): boolean {
	return a === b || JSON.stringify(a.map(norm)) === JSON.stringify(b.map(norm));
}

/** The chord a keydown is, of the two a list answers: ⌘/Ctrl+Z, and ⌘/Ctrl+Shift+Z or
 *  Ctrl+Y. */
export function undoChord(e: KeyboardEvent): 'undo' | 'redo' | undefined {
	if (e.defaultPrevented || e.isComposing || e.altKey || !(e.metaKey || e.ctrlKey)) return;
	const key = e.key.toLowerCase();
	if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey && e.ctrlKey)) return 'redo';
	return key === 'z' && !e.shiftKey ? 'undo' : undefined;
}
