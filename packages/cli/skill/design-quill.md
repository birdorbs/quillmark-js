# Designing a quill from an idea

For a document with no example to match. To match a page that exists, follow [make-quill](make-quill.md). Commands are in the README page (`npx quillmark docs README`), the schema in [quill-yaml-reference](reference/quill-yaml-reference.md), the plate in [typst-backend](reference/typst-backend.md).

1. **Learn the document.** Ask once who fills it in, who reads it and what for, and any brand it carries. Then study real ones from people whose work depends on them.
2. **Check the gallery**, https://gallery.quillmark.dev/llms.txt. Start from a close quill with `npx quillmark init quills/<name> --from <gallery name>`, keep its license and what its `provenance.yaml` asks for, and skip to step 5.
3. **Write the schema, and an example worth reading**: one believable document, full enough to show every part. The design is judged on it.
4. **Try two or three directions** that differ in structure, not only in color, as rough plates in copies of the quill under `design/<name>/directions/`. Show the person one picture of them side by side, with your pick. Go on with it unless they choose another.
5. **Refine by looking.** Choose typefaces and carry them, since a quill with none prints in Roboto. Render, look, fix the weakest part, and keep a change only when the page is better for it.
6. **Finish as make-quill's steps 6 and 7 do**: stress it, gate it, open it and stay.

## Principles

make-quill's hold too.

1. Someone who handles this document daily would send it without a second thought. Start from the convention they recognize.
2. Store facts and compute the rest, above all what a reader would otherwise work out by hand.
3. One idea, few type sizes, at most one restrained color. Space groups what belongs together.
4. Nothing decorates. Tiny spaced capitals, oversized titles, pills and tinted boxes are habits, not decisions.
