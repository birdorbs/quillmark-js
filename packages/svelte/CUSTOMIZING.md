# Customizing

What you can change about quillmark's editor and preview without forking either, and what is closed on purpose. The CSS detail is [THEMING.md](THEMING.md); this page says which depth a change belongs to and where each depth stops.

## The two depths

Start at the shallowest one that holds your change.

|                                 | You write                          | You can change                                                          |
| ------------------------------- | ---------------------------------- | ----------------------------------------------------------------------- |
| **Theme and word the surfaces** | props and CSS in your own page     | how `<VisualEditor>` and `<Preview>` look and what they say             |
| **Write your own shell**        | a Svelte file on `createWorkspace` | what the page does: its actions, its storage, where documents come from |

### Theme and word the surfaces

In a page of your own you mount `<VisualEditor>` and `<Preview>` yourself and reach everything below.

| Handle                                  | What it changes                                                                                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the ten `--qm-*` dials                  | colour, type, corner and spacing across both surfaces ([THEMING §"The dials"](THEMING.md#the-dials))                                                                        |
| `color-scheme`                          | light or dark, read off your page or set on one mount with `style` ([THEMING §"The surface follows your colour scheme"](THEMING.md#the-surface-follows-your-colour-scheme)) |
| `.qm-editor`, `.qm-preview`, `.qm-pane` | placing and sizing each surface from your own stylesheet; `class` and `style` props land on the same root                                                                   |
| `[data-qm-card="<kind>"]`               | the cards of one kind, `main` for the main card ([THEMING §"What a stylesheet may aim at"](THEMING.md#what-a-stylesheet-may-aim-at))                                        |
| `strings`, on each surface              | every word it says, keyed and partial, the value-inserting ones included ([README §Wording](README.md#wording))                                                             |
| `formatDiagnostic`                      | the text of a validation or edit diagnostic under its field                                                                                                                 |
| `enumOptionAllowed`, `enumDisallowed`   | which options of an enum a deployment offers, and whether a refused one is hidden or greyed                                                                                 |
| `fonts`, `fontLabels`                   | the font families the format popover offers, and the names it shows them by ([README §Fonts](README.md#fonts))                                                              |
| the quill's `ui` hints                  | layout from the schema: `ui.compact` to share a row, `ui.layout: table` for an array, `ui.blank_title` for an enum's blank                                                  |
| `review`                                | another writer's proposals, drawn where each sits and answered on the page ([README §Review](README.md#review))                                                             |

### Write your own shell

Any change of behaviour, rather than of look or wording, is a shell of your own: a submit button, saving to your server, sign-in, a document opened prefilled. `createWorkspace` is the glue between the two surfaces packaged, so the shell is a short file of your wiring that takes each npm release as it comes rather than a copy of ours that drifts ([README §"A shell on the workspace"](README.md#a-shell-on-the-workspace)).

The shell holds the `Document`, so where it comes from and where it goes is yours: parse it from markdown your server sends, seed it from the quill, write it back on every `onChange` or on a press. Storage, choosing the quill, switching documents, the review list and collaboration are the shell's.

## What is closed, and why

Closed means no prop or promised class reaches it. Each is closed for the reason beside it.

| Closed                                           | Why                                                                                                                                                                                                                   |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the DOM and classes inside a surface             | a class contract over the interior would freeze the DOM the surfaces are free to re-cut; the dials and the root classes already reach what a restyle wants                                                            |
| the control drawn for each field type            | per-control render slots are declined: they would hand reconciliation to your code                                                                                                                                    |
| what the slash menu and the format popover offer | the slash menu offers the constructs the caret can make, each asked whether it would fire there, and its pointer door is declined; the format popover's buttons are fixed and the fonts it offers are yours (`fonts`) |
| the icons                                        | a closed set drawn against one frame, so no glyph strokes differently from its neighbours; a glyph takes its control's colour, which the dials reach                                                                  |
| keyboard shortcuts                               | each binding and the shortcut list are read off one table, so a list and a key cannot drift; `editorShortcuts()` and `REVIEW_KEYS` read them, and nothing rebinds them                                                |
| the undo model                                   | undo is per prose field and per list, never one stack for the document, and a removed card has its own step back                                                                                                      |
| image authoring                                  | declined: there is no asset story                                                                                                                                                                                     |
| touch-first editing                              | declined: touch is not a target, and neither is an accessory bar                                                                                                                                                      |

The reasons are recorded with the designs they rejected in [this package's INVARIANTS](prose/INVARIANTS.md). Each package's exported names are held against a committed snapshot, `api.json`, which `check:api` compares on every build of this repository, so nothing becomes open or closed by an export appearing, vanishing or moving between entries without a reviewed diff.

## When something you need is missing

A dial appears when a real consumer needs one, and every dial is one more thing a reader has to hold. So before forking, [open an issue](https://github.com/birdorbs/quillmark-js/issues) describing what you are building and what stopped you: the need, not the patch.

Meanwhile the supported escape route is a custom shell on the published packages, not a fork: a shell takes each release as an npm update, where a fork takes one only by a merge.
