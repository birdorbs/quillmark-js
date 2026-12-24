# Making a quill from examples

The method for turning one to three example documents, and an optional style guide, into a quill, then adjusting it with the person. The commands are in the README page (`npx quillmark docs README`), the schema in [quill-yaml-reference](reference/quill-yaml-reference.md) and the plate in [typst-backend](reference/typst-backend.md).

If the person has the document's Typst source, follow [wrapping-typst-templates](reference/wrapping-typst-templates.md) instead. A PDF form, fillable or XFA, is never redrawn in Typst: its quill is an `acroform` quill, which fills that form's own fields ([acroform-backend](reference/acroform-backend.md), `npx quillmark docs acroform-backend`). Run `quillmark adopt` on it, from the README page's commands; in `Quill.yaml` give each field a plain name, a description and an example, renaming its `schema_field` in `Form.yaml` to match; render the example and compare it with the form using `compare.mjs`, looking at every page; then gate the quill and open it under `serve --watch`, as step 8 says. If the person has no example, or a finished quill is close to what they describe, start from the gallery: https://gallery.quillmark.dev/llms.txt lists its quills. `npx quillmark init quills/<name> --from <gallery name>` copies one under the person's name. Ask once what should differ, change the fields and the plate, and go on from step 7. Keep its licence and what its `provenance.yaml` asks for. The steps below are for a quill drawn in Typst.

## Steps

1. **Set up.** Work in the directory holding the person's `quills/`, or a new one. Read the README page, and take every command from it.
2. **Take in the examples.** Get each as a PDF, measure it, and look at every page.
3. **Sort the content** into fixed text, fields, repeating parts and the body. What differs between two examples is a field. A body is prose the writer composes; a certificate has none. A part that holds a fixed number of characters or rows is a field with `max:`.
4. **Ask once**, in one message, only what no example shows: which parts are optional, which values are the same for every document from this office, and how the writer enters what could be typed two ways.
5. **Write the schema** in `quills/<name>/0.1.0/`, with the first example's content as each field's example.
6. **Write the plate, then loop**: render the example document, compare it with the first example, fix. Stop inside 1 pt or after five rounds.
7. **Stress it.** Render the blank document, a minimal one, a maximal one that runs to a second page, and each further example, compared with its source. Look at every page.
8. **Gate, then open it under `npx quillmark serve --watch <name> --open`**, and say what it shows: the editor beside the page it prints, redrawn as they type. Report what matches, what is substituted and what you guessed.

Then stay. For each change the person asks for: edit, render, and rerun the comparison and the stress documents. When they sign off, offer a deploy. Once it is deployed, a schema change is a new version directory.

## Principles

1. Fixed text is the plate's. A value fixed for one office is a field with a default.
2. The blank document is a page someone may print. Nothing prints that the writer did not type or a default did not supply, and a label prints only with content under it.
3. Order and group fields by the writer's task. What everyone fills comes first.
4. Describe each field for the person, or model, filling it: what to type, one example, when to leave it blank.
