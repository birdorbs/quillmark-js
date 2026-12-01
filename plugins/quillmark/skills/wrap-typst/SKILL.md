---
name: wrap-typst
description: Wrap an existing Typst template as a Quillmark quill, so people who do not write Typst fill it in as a form and download a PDF or a Word file they can keep editing. The template is kept as its author wrote it. Use when given Typst source, a `.typ` project or a Typst Universe package to turn into a quill, a form or a Word file.
---

# Wrap a Typst template

A Typst template is already the layout. Wrapping keeps it as its author wrote it, vendored inside the quill, and adds the two things it lacks: a schema of its parameters, and a plate that passes a document's fields to it. The page it prints does not change, and the same render writes a Word file.

If the person has only PDFs or Word files, use `make-quill`. If the people writing the documents need Typst in the body, such as figures with references, citations, a bibliography or the template's own functions used inline, say that writing Typst directly serves them better than a quill, and stop. A body built from repeated entries, each a call to one of the template's functions followed by prose, as a CV's jobs are, wraps: each such function is a card kind.

## Steps

1. **Set up.** Work in the quiver, the directory holding `Quiver.yaml`. With none, run `npx quillkit@latest init <dir>`, then `npm install` inside it. Read `node_modules/quillkit/skill/README.md` and `from-typst.md` beside it, and take every later command and mapping from them. If `from-typst.md` is missing, upgrade quillkit.
2. **Take in the template.** Get its sources as files. Find the template function, the example file that calls it, every package it imports, every font and asset it names, and its licence. With no licence, or one that does not allow redistribution, ask before copying anything.
3. **Render the reference.** Vendor the template and its packages unchanged into a draft quill, and render the template's own example file as the plate, before any field exists. Fix only the vendoring until it renders, then look at every page. That render is what the quill must print. Render it once more with `--docx` and hand the person that Word file now, with the warnings it printed: it is the template in Word before any form exists.
4. **Sort the arguments.** Each argument the example file sets is a field. One it never sets keeps the template's default and stays out of the schema. The content after the call is the body, except Typst with no Markdown form: spacing such as `#v(1fr)`, or a signature and enclosure list set after the prose, stays in the plate, and the literals it carries are fields like any argument.
5. **Ask once**, in one message, only what the template cannot show: which values are the same for every document from this person, which parts are optional, and what the people filling it call each thing.
6. **Write the schema**, with the example file's values as each field's example and its body as Markdown.
7. **Write the plate**: the example file, each literal replaced by a field. Render the template's example and compare it with the reference. They match exactly; a difference is a field wired wrong, never a tolerance to accept. The one exception is a straight quote the template prints from a string literal, which a field or the body sets as a curly one: report those lines.
8. **Stress it.** Render the blank document, a minimal document and a maximal one that runs to a second page. Look at every page. Render the maximal one with `--docx` too, and read its warnings.
9. **Gate, then open studio.** Remove the starter `letter` quill if `init` laid it and the person did not ask for it, name the quiver in `Quiver.yaml`, and open the quill in studio. Report what matches, which fields are not click-to-edit, what the blank page prints, each font substituted, every edit to the vendored copy, and what the Word file carries as a picture or leaves out.

Then stay. For each change the person asks for: edit, render, and rerun the comparison and every stress document before calling it done. When the person signs off, promote the draft to `0.1.0`, and every fixture's `$quill:` ref with it; only then offer to set up a deploy. Once documents exist on a released quill, a schema change is a new version directory.

## Principles

1. The template is its author's work. Do not restyle, rename or rewrite it. An edit to the vendored copy is the last resort: the smallest that works, and reported.
2. Credit travels with the template. The quill carries its licence, its author and where it came from, and the licence file stays beside the source.
3. A field is a literal the example file sets. Declare nothing else.
4. The main prose is the body, never a field.
5. The person filling the form does not know Typst. Title and describe each field in their words: what to type, one example, when to leave it blank.
6. Order and group fields by the writer's task, not by the function's signature.
7. The reference decides. Compare the renders; never judge a match by eye.
