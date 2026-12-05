---
name: wrap-typst
description: Turn an existing Typst template or project into a Quillmark quill, so it renders to a Word file and people who do not write Typst fill it in as a form. The Typst is kept as its author wrote it. Use when given Typst source, a `.typ` project or a Typst Universe package to turn into a quill, a form or a Word file.
---

# Wrap a Typst template

A Typst template is already the layout. `quillmark adopt` lays it inside a quill as its author wrote it, and that quill already renders to a Word file. Wrapping then adds the two things a form needs: a schema of the template's parameters, and a plate that passes a document's fields to it. The page it prints does not change.

If the person has only PDFs or Word files, use `make-quill`.

## Steps

1. **Set up.** Run `npx quillmark@latest docs README` and `npx quillmark@latest docs from-typst`, and take every later command and mapping from the pages they print, running quillmark as `npx quillmark@latest` throughout; nothing needs laying or installing first. If `docs` is not a verb, or has no `from-typst` page, the quillmark that ran is older than this skill: name `@latest`.
2. **Decide: a form, or the Word file alone.** The quill gets no form where the person wants only the Word file, as for a paper or a thesis, or where the people writing the documents need Typst in the body: figures with references, citations, a bibliography, or the template's own functions used inline. A body built from repeated entries, each a call to one of the template's functions followed by prose, as a CV's jobs are, is a form: each such function is a card kind. Read the example file to tell; a Typst Universe template's is on disk once adopted.
3. **Adopt** with `adopt`, on the template's Typst Universe name or on the project's main file. A form goes into a draft version, `quills/<name>/0.0.1`, in the directory that holds the person's `quills/` or a new one. A project on disk that gets no form is adopted where it stands, so the person's Typst stays the one source. Never vendor a template, a package or a font by hand. Read the report: ask the person for the files of each font it says no file supplies, and tell them of any package it says names no licence.
4. **Render the reference**, before any field exists, and look at every page. That render is what the quill must print. Render it once more to a `.docx` and hand the person that Word file now, with the warnings it printed: it is the template in Word before any form exists. With no form, go to step 10.
5. **Sort the arguments.** Each argument the example file sets is a field. One it never sets keeps the template's default and stays out of the schema. The content after the call is the body, except Typst with no Markdown form: spacing such as `#v(1fr)`, or a signature and enclosure list set after the prose, stays in the plate, and the literals it carries are fields like any argument.
6. **Ask once**, in one message, only what the template cannot show: which values are the same for every document from this person, which parts are optional, and what the people filling it call each thing.
7. **Write the schema**, with the example file's values as each field's example and its body as Markdown.
8. **Write the plate**: the example file `adopt` kept, each literal replaced by a field. Render the template's example and compare it with the reference. They match exactly; a difference is a field wired wrong, never a tolerance to accept. The one exception is a straight quote the template prints from a string literal, which a field or the body sets as a curly one: report those lines.
9. **Stress it.** Render the blank document, a minimal document and a maximal one that runs to a second page. Look at every page. Render the maximal one to a `.docx` too, and read its warnings.
10. **Gate, then open studio** on the quill, and say what it shows: the page, redrawn as the files are saved, beside the form where there is one. Report each font substituted, every edit to the vendored copy, and what the Word file carries as a picture or leaves out; for a form, also what matches, which fields are not click-to-edit and what the blank page prints.

With no form, that is the whole job: the person keeps writing Typst, and renders again for a new Word file.

For a form, stay. For each change the person asks for: edit, render, and rerun the comparison and every stress document before calling it done. When the person signs off, promote the draft to `0.1.0`, and every fixture's `$quill:` ref with it; only then offer to set up a deploy. Once documents exist on a released quill, a schema change is a new version directory.

## Principles

1. The template is its author's work. Do not restyle, rename or rewrite it. An edit to the vendored copy is the last resort: the smallest that works, and reported.
2. Credit travels with the template. `adopt` writes its licence, its author and where it came from into the quill and keeps the licence file beside the source; for a project that came from disk, write them yourself.
3. A field is a literal the example file sets. Declare nothing else.
4. The main prose is the body, never a field. A kind has a body only where it declares `body:`, so declare it on `main` and on each card kind whose content after the call is prose, and on no other.
5. The person filling the form does not know Typst. Title and describe each field in their words: what to type, one example, when to leave it blank.
6. Order and group fields by the writer's task, not by the function's signature.
7. The reference decides. Compare the renders; never judge a match by eye.
