# Building a quill

Run everything from the directory holding `quills/`; a new one needs nothing laid first. `npx quillmark docs` lists the pages and `npx quillmark docs <page>` prints one.

- From example documents: [make-quill](make-quill.md)
- From an idea: [design-quill](design-quill.md)
- From a Typst template: [wrapping-typst-templates](reference/wrapping-typst-templates.md)
- A change to a finished quill: §"Changing a finished quill"

## Layout

| Path                        | Holds                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `quills/<name>/0.1.0/`      | `Quill.yaml`, `plate.typ`, `assets/` (supplied art, and fonts under `assets/fonts/`) |
| `design/<name>/source/`     | the example documents                                                                |
| `design/<name>/fixtures/`   | stress documents: minimal, maximal, each further example                             |
| `design/<name>/directions/` | rough designs to choose from                                                         |
| `design/<name>/compare/`    | renders                                                                              |

Edit `0.1.0` in place until it is deployed; after that, a schema change is a new version directory.

## Commands

The scripts run from quillmark installed in the working directory. A later `npm install` there removes it.

```sh
npm install --no-save quillmark

# a PDF form, fillable or XFA: an acroform quill that fills the form's own fields, at <name>@0.1.0
npx quillmark adopt <form.pdf> -o quills/<name>/0.1.0 --name <name>

# lay a quill, <name>@0.1.0, to write the schema and plate into
npx quillmark init quills/<name>/0.1.0

# or start from a finished quill in the gallery, https://gallery.quillmark.dev/llms.txt
npx quillmark init quills/<name> --from <gallery name>

# measure a source: fonts, margins, every line and image in points from the top-left
node node_modules/quillmark/skill/scripts/intake.mjs design/<name>/source/<file>.pdf

# render: the example (every field's example:), the blank form, or a document; -o's extension picks the format
npx quillmark render <name> -o design/<name>/compare/<name>-example.pdf
npx quillmark render <name> -o design/<name>/compare/<name>-example.png          # one PNG per page, -1, -2, ...
npx quillmark render <name> --blank -o design/<name>/compare/<name>-seed.png  # the blank form
npx quillmark render <name> design/<name>/fixtures/<doc>.md -o design/<name>/compare/<name>-<doc>.pdf

# compare lines and images: exits 0 inside the tolerance, 1 outside
node node_modules/quillmark/skill/scripts/compare.mjs <source.pdf> <render.pdf> --tolerance 1

npx quillmark check --strict             # the gate: every quill under quills/
npx quillmark serve --watch <name> --open  # the editor beside the page it prints, redrawn on save
```

## Changing a finished quill

1. Render the example first, to compare with.
2. A field is in `Quill.yaml` and is printed by `plate.typ`. A gallery quill's colors, type and layout are often in `packages/<kit>/lib.typ`: edit the copy there.
3. Render the example, the blank form, and each state the example does not show, such as an invoice marked paid. Look at every page: `check` passes a page whose parts overlap.
4. Run `npx quillmark check --strict`.

## Reading a comparison

A shared offset is the margin, `dy` that grows down the page is the leading, and one step that later lines keep is the space above it. A line only in the source wraps elsewhere or is a missing field. Fonts that differ never pass: carry the font, or report the stand-in. A line that starts right but differs in width has a collapsed run of spaces or other tracking.

A render warning that something `was ignored` means content was dropped from the page.
