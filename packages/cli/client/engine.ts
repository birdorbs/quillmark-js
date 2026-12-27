// The engine the page renders through, built over `@quillmark/fonts`: the font library
// every Quillmark client hands its engine, so a family a document names sets here as it
// sets in any other client that loads the suite (fonts/INVARIANTS §"The promise").
import { loadSuite } from '@quillmark/fonts';
import { Engine, WorkerEngine } from '@quillmark/wasm';
import type { FontFace, Quill } from '@quillmark/wasm';
import { carried } from './files';

export { LABELS as fontLabels } from '@quillmark/fonts';

/**
 * An engine over the suite, started once the first form is in hand. The engine
 * reads its library when the render build first loads, so the suite is on the path to the
 * first page and never to the form. A suite that will not load rejects this, and with it
 * every preview, the form standing.
 *
 * It compiles in a Web Worker, so typing never waits on the page being laid out. The single
 * file compiles on the page: opened from disk, it has no script a Worker can load.
 */
export function engineOverSuite(): Promise<Engine | WorkerEngine> {
	return loadSuite().then((fonts) =>
		carried ? new Engine({ fonts }) : new WorkerEngine({ fonts })
	);
}

/**
 * The faces the editor's font picker offers for `quill`, or none where they cannot be read.
 * Asked once a session stands: listing them loads the render build, which the open has, and
 * a library the build refused already refused the open, whose failure says so.
 */
export function facesFor(
	engine: Promise<Engine | WorkerEngine>,
	quill: Quill
): Promise<FontFace[]> {
	return engine.then((built) => built.fontFaces(quill)).catch(() => []);
}
