/**
 * `check` and `render` over a `quills/` folder on disk, called in process: the gate's verdict and a
 * render's files, without spawning the bin.
 */

import { join } from 'node:path';
import { Engine } from '@quillmark/wasm';
import { loadSuite } from '@quillmark/fonts/node';
import { fromDir } from '@quillmark/quiver/node';
import { checkQuill, failed } from '../../src/check.js';
import { render } from '../../src/render.js';
import type { QuillAt } from '../../src/quill/target.js';

/** Every version of every quill in the `quills/` folder at `root`, checked alone. */
export async function gate(
	root: string,
	{ strict }: { strict: boolean }
): Promise<{ pass: number; fail: number; said: string[] }> {
	const { init } = await import('@quillmark/wasm');
	const { formatDiagnostic } = await init();
	const quiver = await fromDir(root);
	const engine = new Engine({ fonts: await loadSuite() });
	const verdict = { pass: 0, fail: 0, said: [] as string[] };
	for (const name of quiver.quillNames())
		for (const version of quiver.versionsOf(name)) {
			const ref = `${name}@${version}`;
			const checked = await checkQuill(engine, {
				label: ref,
				locate: () => join(root, 'quills', name, version),
				load: () => quiver.getQuill(ref)
			});
			verdict.said.push(...checked.diagnostics.map((d) => `${ref}: ${formatDiagnostic(d)}`));
			if (failed(checked, strict)) verdict.fail++;
			else verdict.pass++;
		}
	return verdict;
}

/** One quill of the `quills/` folder at `root` rendered to a PDF in `out`: its example, its blank form,
 *  or a document. */
export async function renderPdf(
	root: string,
	ref: string,
	source: 'example' | 'blank' | { path: string },
	out: string
): Promise<{ file: string; warnings: string[] }> {
	const { init } = await import('@quillmark/wasm');
	const { formatDiagnostic } = await init();
	const quiver = await fromDir(root);
	const quill: QuillAt = {
		label: ref,
		locate: () => join(root, 'quills', ...quiver.resolve(ref).split('@')),
		load: () => quiver.getQuill(ref)
	};
	const stem = typeof source === 'string' ? source : 'document';
	const { files, diagnostics } = await render({
		quill,
		document: typeof source === 'string' ? undefined : source.path,
		blank: source === 'blank',
		out: join(out, `${ref.split('@')[0]}-${stem}.pdf`),
		fonts: [],
		cwd: out
	});
	return { file: join(out, files[0]!), warnings: diagnostics.map((d) => formatDiagnostic(d)) };
}
