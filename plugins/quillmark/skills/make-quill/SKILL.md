---
name: make-quill
description: Turn one to three example documents, and an optional style guide, into a Quillmark quill, a form that prints that document. Use when asked to build, generate or scaffold a quill, or to make an office document fillable.
---

# Make a quill

A quill is a document format: a schema of fields, and a Typst plate that prints them. Build one from the person's examples, then keep adjusting it with them.

If the person has the document's Typst source, use `wrap-typst`. If the example is a fillable PDF form, point them to Quillmark's acroform backend (<https://quillmark.dev/quills/acroform-backend/>), which fills an existing form's fields, and stop.

## Steps

1. **Set up.** Work in the directory holding the person's `quills/`, or a new one. Run `npx quillmark@latest docs README`, and take every command from that page, always as `npx quillmark@latest`.
2. **Take in the examples.** Get each as a PDF, measure it, and look at every page.
3. **Sort the content** into fixed text, fields, repeating parts and the body. What differs between two examples is a field. A body is prose the writer composes; a certificate or a form has none.
4. **Ask once**, in one message, only what no example shows: which parts are optional, which values are the same for every document from this office, and how the writer enters what could be typed two ways.
5. **Write the schema** in a draft version, `quills/<name>/0.0.1/`, with the first example's content as each field's example.
6. **Write the plate, then loop**: render the example document, compare it with the first example, fix. Stop inside 1 pt or after five rounds.
7. **Stress it.** Render the blank document, a minimal one, a maximal one that runs to a second page, and each further example, compared with its source. Look at every page.
8. **Gate, then open it under `npx quillmark serve --watch --open`**, and say what it shows: the form beside the page it prints, redrawn as they type. Report what matches, what is substituted and what you guessed.

Then stay. For each change the person asks for: edit, render, and rerun the comparison and the stress documents. When they sign off, promote the draft to `0.1.0`, and only then offer a deploy. On a released quill, a schema change is a new version directory.

## Principles

1. Fixed text is the plate's. A value fixed for one office is a field with a default.
2. The blank document is a page someone may print. Nothing prints that the writer did not type or a default did not supply, and a label prints only with content under it.
3. Order and group fields by the writer's task. What everyone fills comes first.
4. Describe each field for the person, or model, filling it: what to type, one example, when to leave it blank.
