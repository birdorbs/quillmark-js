/**
 * The ref a `?quill=` link or a document pins (`client/link.ts`), as the app lands it: the
 * version asked for where it is served, else the newest of its quill, else nothing.
 */

import { expect, it } from 'vitest';
import { resolveOrNewest } from '../client/link.js';

/** A quiver serving one exact version of `memo`, throwing on any other ref as `Quiver.resolve` does. */
function serving(version: string): (ref: string) => string {
	return (ref) => {
		const [name, selector] = ref.split('@');
		if (name !== 'memo' || (selector !== undefined && selector !== version))
			throw new Error(`No quill found for ref "${ref}".`);
		return `memo@${version}`;
	};
}

it('lands on the version asked for, else the newest of its quill, else nowhere', () => {
	const land = (ref: string) => resolveOrNewest(serving('1.0.0'), ref);
	expect(land('memo@1.0.0')).toEqual({ ref: 'memo@1.0.0', exact: true });
	expect(land('memo@0.0.1')).toEqual({ ref: 'memo@1.0.0', exact: false });
	expect(land('nope@9.9.9')).toBeUndefined();
});
