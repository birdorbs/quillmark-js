# Making a quill from examples

For turning one to three example documents, and an optional style guide, into a quill. Commands are in the README page (`npx quillmark docs README`), the schema in [quill-yaml-reference](reference/quill-yaml-reference.md), the plate in [typst-backend](reference/typst-backend.md).

- **No example:** follow [design-quill](design-quill.md) (`npx quillmark docs design-quill`).
- **Typst source:** follow [wrapping-typst-templates](reference/wrapping-typst-templates.md).
- **A PDF form, fillable or XFA:** never redraw it. `quillmark adopt` makes an `acroform` quill that fills the form's own fields ([acroform-backend](reference/acroform-backend.md)). In `Quill.yaml` give each field a plain name, a description and an example, renaming its `schema_field` in `Form.yaml` to match. Compare the rendered example with the form, then go to step 7.

## Steps

1. **Take in the examples.** Get each as a PDF, measure it with `intake.mjs`, and look at every page.
2. **Sort the content** into fixed text, fields, repeating parts and the body. What differs between two examples is a field. A body is prose the writer composes; a certificate has none.
3. **Ask once**, only what no example shows: what is optional, what is the same for every document from this office, and how to enter what could be typed two ways.
4. **Write the schema**, with the first example's content as each field's example.
5. **Write the plate, then loop**: render the example, compare it with the source, fix. Stop inside 1 pt or after five rounds.
6. **Stress it.** Render the blank document, a minimal one, one that runs to a second page, and each further example. Look at every page.
7. **Gate it, then open it under `npx quillmark serve --watch <name> --open`.** Report what matches, what is substituted and what you guessed.

Then stay. After each change the person asks for, repeat the comparison and the stress documents. When they sign off, offer a deploy; from then on a schema change is a new version directory.

## Principles

1. Fixed text is the plate's. A value fixed for one office is a field with a default.
2. The blank document is a page someone may print: a label prints only with content under it.
3. Order and group fields by the writer's task. What everyone fills comes first.
4. Describe each field for the person, or model, filling it: what to type, and when to leave it blank.
