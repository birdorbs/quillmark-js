# Building a quill from examples

Commands, two reference pages and two PDF-measuring scripts, matched to the quillkit they ship in. Run everything from the quiver's root.

## Layout

| Path                      | Holds                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `quills/<name>/0.1.0/`    | `Quill.yaml`, `plate.typ`, `assets/` (supplied art, and fonts under `assets/fonts/`) |
| `design/<name>/source/`   | the example documents                                                                |
| `design/<name>/fixtures/` | stress documents: minimal, maximal, each further example                             |
| `design/<name>/compare/`  | renders                                                                              |

## Commands

```sh
npm install --no-save pdfjs-dist   # once; the scripts need it

# measure a source: fonts, margins, every line and image in points from the top-left
node node_modules/quillkit/skill/scripts/intake.mjs design/<name>/source/<file>.pdf

# render: the example (every field's example:), the blank seed, or a document
npx quillkit render <name> -o design/<name>/compare                 # <name>-example.pdf
npx quillkit render <name> --png -o design/<name>/compare           # PNGs to look at
npx quillkit render <name> --seed --png -o design/<name>/compare
npx quillkit render <name> design/<name>/fixtures/<doc>.md -o design/<name>/compare   # <name>-<doc>.pdf

# compare lines and images: exits 0 inside the tolerance, 1 outside
node node_modules/quillkit/skill/scripts/compare.mjs <source.pdf> <render.pdf> --tolerance 1

npx quillkit check --strict     # the gate
npx quillkit serve app --open   # the form its writers fill in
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

- [quill-yaml.md](quill-yaml.md): the schema.
- [plate-patterns.md](plate-patterns.md): the plate.
