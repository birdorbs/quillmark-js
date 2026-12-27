# Designing a quill from an idea

The method for a document nobody has an example to match: decide what it holds, then how it looks, then refine both with the person. The commands are in the README page (`npx quillmark docs README`), the schema in [quill-yaml-reference](reference/quill-yaml-reference.md) and the plate in [typst-backend](reference/typst-backend.md). To match a page that exists, follow [make-quill](make-quill.md) instead.

## Steps

1. **Learn the document.** Ask once, in one message, what only the person knows: who fills it in, who receives it and what they do with it, and any brand it carries. Then look at real ones from people whose work depends on them, for what they always hold, where, and in what order.
2. **Look in the gallery**, https://gallery.quillmark.dev/llms.txt. When a quill there is close, `npx quillmark init quills/<name> --from <gallery name>` copies it: keep its license and what its `provenance.yaml` asks for, change its fields and plate, and go on from step 5.
3. **Write the schema, and an example worth reading**, in `quills/<name>/0.1.0/`. The example is one believable document, specific and full enough to show every part. Every later step is judged on it.
4. **Try directions.** Set the example two or three ways that differ in structure, not only in color, as rough plates in copies of the quill under `design/<name>/directions/`. Render them, look at them side by side, and show the person the picture with the one you would choose and why. Go on with that one unless they pick another.
5. **Refine by looking.** Give the page its typefaces, since a quill that carries none prints in Roboto. Then render, look at the whole page and up close, name its weakest part, fix that, and keep the change only if the page is better beside the last one. Stop when changes only make it different.
6. **Stress it**: the blank document, a minimal one, and a maximal one that runs to a second page. Look at every page. A fault here is often the schema's: a missing `max:`, a field that should be a list, two that should be one.
7. **Gate it, open it and stay**, as make-quill's step 8 and what follows it say. Report what you decided for them.

## Principles

make-quill's principles hold here too.

1. **Its own profession would use it.** Start from the convention a reader recognizes, and design within it. The test is whether someone who handles this document daily would send it without a second thought.
2. **Store facts, compute the rest.** Totals, due dates and weekdays are the plate's, and so is whatever a reader would otherwise work out by hand. Every field costs the writer attention, so each earns its place on the page.
3. **One idea, carried through.** Few type sizes, at most one restrained color, shared edges. Space groups what belongs together, and what is left over falls at the foot. Beauty in a plain document is proportion and type.
4. **Nothing decorates.** Tiny spaced capitals over everything, oversized titles, pills, tinted boxes and an accent on every heading are habits, not decisions. Remove before you add.
