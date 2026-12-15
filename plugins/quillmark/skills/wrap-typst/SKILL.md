---
name: wrap-typst
description: Turn an existing Typst template or project into a Quillmark quill, so it renders to a Word file and people who do not write Typst fill it in as a form. The Typst is kept as its author wrote it. Use when given Typst source, a `.typ` project or a Typst Universe package to turn into a quill, a form or a Word file.
---

# Wrap a Typst template

A Typst template is already the layout. `quillmark adopt` lays it in a quill as its author wrote it, and that quill already renders to a Word file. Wrapping adds a schema of the template's parameters and a plate that passes a document's fields to it; the page does not change.

If the person has only PDFs or Word files, use `make-quill`. Wrap as much as the template allows; where a form does not fit, the adopted quill and its Word file stand on their own.

## Steps

1. **Set up.** Work in the directory holding the person's `quills/`, or a new one. Run `npx quillmark@latest docs README` and `npx quillmark@latest docs from-typst`, and take every command and mapping from those pages, always as `npx quillmark@latest`.
2. **Adopt** the template's Typst Universe name, or the project's main file, into a draft version, `quills/<name>/0.0.1`. Never vendor a template, package or font by hand. From the report, ask the person for each font no file supplies, and tell them of any package naming no licence.
3. **Render the reference** before any field exists, and look at every page: it is what the quill must print. Render it to a `.docx` too, and hand the person that Word file now, with its warnings.
4. **Sort the arguments.** Each argument the example file sets is a field; one it never sets keeps the template's default and stays out of the schema. The content after the call is the body, as Markdown. Layout, such as `#v(1fr)` or a signature block after the prose, stays in the plate, its literals fields like any argument. Content Markdown has no form for is left out and reported.
5. **Ask once**, in one message, only what the template cannot show: which values are the same for every document from this person, which parts are optional, and what the people filling it call each thing.
6. **Write the schema**, with the example file's values as each field's example.
7. **Write the plate**: the example file `adopt` kept, each literal replaced by a field. Render the template's example and compare it with the reference. They match exactly: a difference is a field wired wrong, never a tolerance. Two exceptions, both reported: a straight quote from a string literal, which a field sets curly, and content left out of the body.
8. **Stress it.** Render the blank document, a minimal one and a maximal one that runs to a second page, and look at every page. Render the maximal one to a `.docx` too, and read its warnings.
9. **Gate, then open it under `npx quillmark serve --watch --open`**, and say what it shows: the form beside the page it prints, redrawn as they type. Report what matches, which fields are not click-to-edit, what the blank page prints, each font substituted, each edit to the vendored copy, what the body left out, and what the Word file carries as a picture or drops.

Then stay. For each change the person asks for: edit, render, and rerun the comparison and the stress documents. When they sign off, promote the draft to `0.1.0`, and only then offer a deploy. On a released quill, a schema change is a new version directory.

## Principles

1. The template is its author's work: do not restyle, rename or rewrite it. An edit to the vendored copy is the last resort, the smallest that works, and reported.
2. Credit travels with the template. `adopt` writes its licence, author and source into the quill; for a project from disk, write them yourself.
3. The person filling the form does not know Typst. Title and describe each field in their words: what to type, one example, when to leave it blank.
4. Order and group fields by the writer's task, not by the function's signature.
