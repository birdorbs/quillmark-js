import { expect } from 'vitest';
import type { QuiverError } from '../../src/errors.js';

/** A `QuiverError` with `code`, whose message holds or matches `said`. */
export const coded = (code: QuiverError['code'], said: string | RegExp = ''): unknown =>
	expect.objectContaining({
		code,
		message: typeof said === 'string' ? expect.stringContaining(said) : expect.stringMatching(said)
	});
