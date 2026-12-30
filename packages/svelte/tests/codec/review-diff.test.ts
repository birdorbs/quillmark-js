// The word diff a proposal draws: every hunk list takes its first line to its second, a changed
// word differs whole, and neighbouring changes read as one phrase.
import { describe, it, expect } from 'vitest';
import { wordDiff, type DiffHunk } from '$lib/core/codec/review-diff.js';
import { HARD_BREAK } from '$lib/core/codec/islands.js';

/** `before` with `hunks` applied. */
function patched(before: string, hunks: DiffHunk[]): string {
	let out = '';
	let at = 0;
	for (const hunk of hunks) {
		out += before.slice(at, hunk.at) + hunk.insert;
		at = hunk.end;
	}
	return out + before.slice(at);
}

const PAIRS: [string, string][] = [
	['The quick brown fox jumps over the lazy dog.', 'The quick red fox leaps over the lazy dog.'],
	['', 'A line where there was none.'],
	['A line that goes entirely.', ''],
	['naïve café — déjà vu', 'naive cafe — deja vu'],
	[`first line${HARD_BREAK}second line`, `first line${HARD_BREAK}another line`],
	['same  spacing   kept', 'same spacing kept'],
	['It’s the member’s duty', "It's the members' duty"]
];

describe('wordDiff', () => {
	it.each(PAIRS)('takes %j to %j', (before, after) => {
		expect(patched(before, wordDiff(before, after))).toBe(after);
	});

	it('differs whole where two lines share too few words to be an edit of one another', () => {
		const before = 'Request approval of the plan';
		const after = 'Bananas are an excellent source of potassium today';
		expect(wordDiff(before, after)).toEqual([{ at: 0, end: before.length, insert: after }]);
	});
});
