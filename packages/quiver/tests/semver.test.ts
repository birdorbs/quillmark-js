import { describe, it, expect } from 'vitest';
import {
	isCanonicalSemver,
	matchesSemverSelector,
	compareSemver,
	isDraft,
	MIN_PUBLISHED_VERSION
} from '../src/semver.js';

describe('semver', () => {
	it.each(['1.0', '1.0.0-beta', 'v1.0.0', '1.0.0.0', '', '01.0.0'])(
		'refuses %j as canonical',
		(v) => expect(isCanonicalSemver(v)).toBe(false)
	);

	it('matches a selector by whole segments', () => {
		expect(matchesSemverSelector('1.2.3', '1.2')).toBe(true);
		expect(matchesSemverSelector('1.20.3', '1.2')).toBe(false);
		expect(matchesSemverSelector('1.2.3', '1.2.4')).toBe(false);
	});

	it('orders versions numerically', () => {
		expect(['9.0.0', '10.0.0', '1.0.2', '1.1.0'].sort(compareSemver)).toEqual([
			'1.0.2',
			'1.1.0',
			'9.0.0',
			'10.0.0'
		]);
	});

	it('calls a version below the floor a draft', () => {
		expect(isDraft('0.0.10')).toBe(true);
		expect(isDraft(MIN_PUBLISHED_VERSION)).toBe(false);
	});
});
