import type { Document, Quill } from '@quillmark/wasm';
import { core } from '../helpers/fixtures.js';

const bytes = (s: string): Uint8Array => new Uint8Array(new TextEncoder().encode(s));

/** A quill whose plate prints as many pages as its field says and refuses a count over `limit`,
 *  so a page count says which document a compile read. */
export function pagesQuill(limit: number): Quill {
	return core.Quill.fromTree(
		new Map([
			[
				'Quill.yaml',
				bytes(`quill:
  name: limited
  version: 1.0.0
  backend: typst
  description: A page count the plate refuses past its limit.
typst:
  plate_file: plate.typ
schema:
  document:
    fields:
      pages:
        type: integer
        default: 1
`)
			],
			[
				'plate.typ',
				bytes(`#import "@local/quillmark-helper:0.2.0" as qm
#set page(width: 200pt, height: 200pt)
#let n = qm.data.at("pages", default: 1)
#if n > ${limit} { panic("past the limit") }
#for i in range(n) {
  if i > 0 { pagebreak() }
  [#(i + 1)]
}
`)
			]
		])
	);
}

export const setPages = (quill: Quill, doc: Document, pages: number): void =>
	void quill.writer(doc).set('pages', pages);

/** The pages of a PDF, off its page tree. */
export const pagesOf = (pdf: Uint8Array): number =>
	Number(/\/Count (\d+)/.exec(new TextDecoder('latin1').decode(pdf))?.[1]);
