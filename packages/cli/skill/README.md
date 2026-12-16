# Building a quill

Commands, the method, three reference pages and the PDF scripts, matched to the quillmark they ship in: `npx quillmark docs` lists the pages and `npx quillmark docs <page>` prints one, with nothing installed. Run everything from the working directory, the one holding `quills/`; a new one needs nothing laid first. A quill built from example documents follows [make-quill.md](make-quill.md) (`npx quillmark docs make-quill`) with this page's commands; one that wraps a Typst template follows [from-typst.md](from-typst.md) (`npx quillmark docs from-typst`), with this page's layout, gate and `serve --watch`.

## Layout

| Path                      | Holds                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `quills/<name>/0.0.1/`    | `Quill.yaml`, `plate.typ`, `assets/` (supplied art, and fonts under `assets/fonts/`) |
| `design/<name>/source/`   | the example documents                                                                |
| `design/<name>/fixtures/` | stress documents: minimal, maximal, each further example                             |
| `design/<name>/compare/`  | renders                                                                              |

A version below `0.1.0` is a draft: `serve --watch` and `check` include it, and `serve`, `build` and `pack` leave it out unless given `--drafts`, and refuse a folder of drafts alone. A new quill starts at `0.0.1` and is promoted to `0.1.0` when the person signs off, before any deploy: rename the directory, set `quill.version` to match, and change each fixture's `$quill: <name>@0.0.1` to `@0.1`.

## Commands

The scripts ship in this package's `skill/scripts/` and read and write PDFs with pdfjs-dist and pdf-lib, which quillmark does not carry, so they run from an install beside them. Install them once in the working directory; a later `npm install` there removes them, and the scripts' error says to run this again:

```sh
npm install --no-save quillmark pdfjs-dist@6 pdf-lib@1 @pdf-lib/fontkit@1 @fontsource/carlito@5

# a PDF form, fillable or XFA: an acroform quill that fills the form's own fields, at <name>@0.1.0
node node_modules/quillmark/skill/scripts/form-to-quill.mjs <form.pdf> quills/<name>

# lay a draft quill, <name>@0.0.1, to write the schema and plate into
npx quillmark init quills/<name>/0.0.1

# measure a source: fonts, margins, every line and image in points from the top-left
node node_modules/quillmark/skill/scripts/intake.mjs design/<name>/source/<file>.pdf

# render: the example (every field's example:), the blank form, or a document; -o's extension picks the format
npx quillmark render <name> -o design/<name>/compare/<name>-example.pdf
npx quillmark render <name> -o design/<name>/compare/<name>-example.png          # one PNG per page, -1, -2, ...
npx quillmark render <name> --blank -o design/<name>/compare/<name>-seed.png
npx quillmark render <name> design/<name>/fixtures/<doc>.md -o design/<name>/compare/<name>-<doc>.pdf

# compare lines and images: exits 0 inside the tolerance, 1 outside
node node_modules/quillmark/skill/scripts/compare.mjs <source.pdf> <render.pdf> --tolerance 1

npx quillmark check --strict             # the gate: every quill under quills/
npx quillmark serve --watch <name> --open  # the form beside the page it prints, redrawn on save
```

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

## Pages

Each prints with `npx quillmark docs <page>`.

- [make-quill.md](make-quill.md), `make-quill`: the steps from example documents to a quill.
- [quill-yaml.md](quill-yaml.md), `quill-yaml`: the schema.
- [plate-patterns.md](plate-patterns.md), `plate-patterns`: the plate.
- [from-typst.md](from-typst.md), `from-typst`: a quill that wraps a Typst template.
