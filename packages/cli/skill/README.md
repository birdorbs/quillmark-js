# Building a quill

Commands, the method, quillmark.dev's pages on quills and the app, and the PDF scripts, matched to the quillmark they ship in: `npx quillmark docs` lists the pages and `npx quillmark docs <page>` prints one, with nothing installed. Run everything from the working directory, the one holding `quills/`; a new one needs nothing laid first. A quill built from example documents follows [make-quill.md](make-quill.md) (`npx quillmark docs make-quill`) with this page's commands; one designed from an idea follows [design-quill.md](design-quill.md) (`npx quillmark docs design-quill`); one that changes a finished quill follows §"Changing a finished quill"; one that wraps a Typst template follows [wrapping-typst-templates.md](reference/wrapping-typst-templates.md) (`npx quillmark docs wrapping-typst-templates`), with this page's layout, gate and `serve --watch`.

## Layout

| Path                        | Holds                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `quills/<name>/0.1.0/`      | `Quill.yaml`, `plate.typ`, `assets/` (supplied art, and fonts under `assets/fonts/`) |
| `design/<name>/source/`     | the example documents                                                                |
| `design/<name>/fixtures/`   | stress documents: minimal, maximal, each further example                             |
| `design/<name>/directions/` | rough designs to choose from                                                         |
| `design/<name>/compare/`    | renders                                                                              |

A new quill starts at `0.1.0`, as `init` and `adopt` write it, and every verb serves, builds and deploys it. Edit it in place until it is deployed; after that, a schema change is a new version directory.

## Commands

The scripts ship in this package's `skill/scripts/` and read and write PDFs with the pdf.js and pdf-lib quillmark carries, so they run from quillmark installed in the working directory. Install it once; a later `npm install` there removes it:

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

A copy from the gallery, or any quill that already renders, is edited where it stands.

1. Render the example as it is, to compare with: `npx quillmark render <quill> -o before.png`.
2. Find the part. A field is in `Quill.yaml` and is printed by `plate.typ`. A gallery quill's colors, type and layout are often in `packages/<kit>/lib.typ`, which `plate.typ` imports: edit the copy there.
3. Render the example, the blank form, and a document for each state the example does not show, such as an invoice marked paid. Look at every page: `check` passes a page whose parts overlap.
4. Run `npx quillmark check --strict`.

## Reading a comparison

Offsets are render minus source: `+x` is too far right, `+y` too low.

| Reported                                          | Fix                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| a shared offset                                   | the page margin, or where the first line starts                      |
| `dy` growing down the page                        | the leading or the paragraph spacing                                 |
| one line off and every later line off by the same | the space above that line                                            |
| `dx` on some lines                                | that block's indent, alignment or width                              |
| a line only in the source                         | the text width or the font wraps it elsewhere, or a field is missing |
| fonts that differ                                 | carry the font, or report the stand-in; its lines will not pass      |
| same start, different width                       | a typed run of spaces collapsed, or the tracking differs             |

A render warning that something `was ignored` means content was dropped from the page.
