---
name: wrap-typst
description: Turn an existing Typst template or project into a Quillmark quill, so it renders to a Word file and people who do not write Typst fill it in as a form. The Typst is kept as its author wrote it. Use when given Typst source, a `.typ` project or a Typst Universe package to turn into a quill, a form or a Word file.
---

# Wrap a Typst template

A Typst template is already the layout. Wrapping keeps it as its author wrote it and adds a schema of its arguments and a plate that passes a document's fields to it.

If the person has only PDFs or Word files, use `make-quill`.

Run `npx quillmark@latest docs wrapping-typst-templates` and follow its steps, with the layout and commands of `npx quillmark@latest docs README`, every command run as `npx quillmark@latest`. Around those steps, work as `npx quillmark@latest docs make-quill` does: ask once, stress the quill, gate it and open it under `serve --watch`, then stay, and keep its principles. Hand the person the reference Word file as soon as it renders. The template is its author's work: do not restyle, rename or rewrite it, and report each edit to the adopted copy, which fields are not click-to-edit, what the body left out and what the Word file carries as a picture or drops.
