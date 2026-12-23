// Packs the harness's quiver into `static/quiver/`, where the app fetches it at runtime. A
// browser cannot read the source layout, so this deploy-time pack is the step every browser
// consumer of a quiver performs (svelte/INVARIANTS §"Every quill comes from a quiver").
//
// The quiver is the workspace's fixtures beside quillmark's starter letter, the quill
// `quillmark init` lays, the acroform quills in `showcase/`, and the playground's invoice, which the page opens on.
//
// `static/` is Kit's verbatim-copy tree, so one output serves both `vite dev` and the
// static build. Generated, and gitignored.
//
// `--drafts` lifts the quiver's floor, and only `predev` passes it: a dev server offers
// `usaf_memo@0.0.0` too, and the build leaves it out (fixtures/README.md).

import { fileURLToPath } from 'node:url';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '@quillmark/quiver/node';

const FIXTURES = fileURLToPath(new URL('../../../fixtures/quills', import.meta.url));
const STARTER = fileURLToPath(new URL('../../cli/starter', import.meta.url));
const SHOWCASE = fileURLToPath(new URL('../showcase', import.meta.url));
const INVOICE = fileURLToPath(new URL('../../../playground/quills/invoice', import.meta.url));
const OUT = fileURLToPath(new URL('../static/quiver', import.meta.url));

const drafts = process.argv.includes('--drafts');
const source = await mkdtemp(join(tmpdir(), 'harness-quiver-'));
try {
	await cp(FIXTURES, join(source, 'quills'), { recursive: true });
	await cp(STARTER, join(source, 'quills', 'letter', '0.1.0'), { recursive: true });
	await cp(SHOWCASE, join(source, 'quills'), { recursive: true });
	await cp(INVOICE, join(source, 'quills', 'invoice'), { recursive: true });
	await build(source, OUT, { drafts });
} finally {
	await rm(source, { recursive: true, force: true });
}
console.log(
	`quiver packed: fixtures/, the starter letter, showcase/ and the playground's invoice → static/quiver (drafts ${drafts ? 'included' : 'left out'})`
);
