---
name: create-quill
description: Turn one to three example documents, and an optional style guide, into a Quillmark quill, a form that prints that document. Use when asked to build, generate or scaffold a quill, or to make an office document fillable.
---

# Create a quill

A quill is a document format: a schema of fields, and a Typst plate that prints them. Build one from the person's examples, then keep adjusting it with them.

If the person has the document's Typst source, use `wrap-typst-template`, which keeps that source. If the example is a fillable PDF form, say this skill does not build those, point the person to Quillmark's acroform backend, which fills an existing form's fields (<https://quillmark.dev/quills/acroform-backend/>), and stop.

## Steps

1. **Set up.** Work in the quiver, the directory holding `Quiver.yaml`. With none, run `npx quillkit@latest init <dir>`, then `npm install` inside it. Read `node_modules/quillkit/skill/README.md` and take every later command from it. If it is missing, upgrade quillkit.
2. **Take in the examples.** Get each as a PDF, measure it, and look at every page.
3. **Sort the content** into fixed text, fields, repeating parts and the body. What differs between two examples is a field.
4. **Ask once**, in one message, only what no example shows: which parts are optional, which values are the same for every document from this office, and how the writer enters what could be typed two ways.
5. **Write the schema** in a draft version, `quills/<name>/0.0.1/`, with the first example's content as each field's example. A field that example leaves blank gets none.
6. **Write the plate, then loop**: render the example document, compare it with the first example, fix. Stop inside 1 pt or after five rounds.
7. **Stress it.** Render the blank document, a minimal document, a maximal one that runs to a second page, and each further example, compared with its source. Look at every page.
8. **Gate, then open studio.** Remove the starter `letter` quill if `init` laid it and the person did not ask for it, name the quiver in `Quiver.yaml` what their office calls it, and open the quill in studio. Report what matches, what is substituted and what you guessed.

Then stay. For each change the person asks for: edit, render, and rerun the comparison and every stress document before calling it done. When the person signs off, promote the draft to `0.1.0`, and every fixture's `$quill:` ref with it; only then offer to set up a deploy. Once documents exist on a released quill, a schema change is a new version directory.

## Principles

1. A field is what differs between two documents. Fixed text is the plate's. A value fixed for one office is a field with a default.
2. The blank document is a page someone may print. Nothing prints that the writer did not type or a default did not supply, and a label prints only with content under it.
3. Declare only what the examples or the style guide show.
4. The main prose is the body, never a field.
5. Order and group fields by the writer's task. What everyone fills comes first.
6. Describe each field for the person, or model, filling it: what to type, one example, when to leave it blank.
7. Measure the source, then measure the render. Never judge spacing by eye.
