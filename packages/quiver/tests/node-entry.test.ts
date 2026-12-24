/**
 * The filesystem factories are free functions in `@quillmark/quiver/node`: importing it leaves the
 * main entry's `Quiver` as it was, whatever order the two are imported in.
 */

import { it, expect } from 'vitest';
import { Quiver as MainQuiver } from '../src/index.js';
import { fromDir } from '../src/node.js';
import { SAMPLE_FIXTURE } from './helpers/fixtures.js';

it("installs no statics on the main entry's class, and returns it", async () => {
	for (const verb of ['fromDir', 'fromBuiltDir', 'build'])
		expect(MainQuiver).not.toHaveProperty(verb);
	expect(await fromDir(SAMPLE_FIXTURE)).toBeInstanceOf(MainQuiver);
});

it('refuses file:// by the name of a disk factory that exists', async () => {
	const refused = MainQuiver.fromBuiltUrl('file:///tmp/quiver/');
	await expect(refused).rejects.toThrow(/\bfromBuiltDir\b/);
	await expect(refused).rejects.toThrow('@quillmark/quiver/node');
	await expect(refused).rejects.not.toThrow(/Quiver\.fromBuiltDir/);
});
