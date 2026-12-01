# A quill from a Typst template

The template stays as its author wrote it. It is vendored into the quill as a package, and `plate.typ` is the template's own example file with each literal swapped for a field. The full reference for packages is <https://quillmark.dev/quills/typst-backend/>.

## Layout

| Path                                       | Holds                                                            |
| ------------------------------------------ | ---------------------------------------------------------------- |
| `quills/<name>/0.0.1/packages/<template>/` | the template: its manifest, sources, assets and licence file     |
| `quills/<name>/0.0.1/packages/<dep>/`      | each package the template imports, and each of theirs            |
| `quills/<name>/0.0.1/assets/`              | an image the example file names, at the path it names            |
| `quills/<name>/0.0.1/assets/fonts/`        | the fonts the template names, where the person may redistribute  |
| `design/<name>/source/`                    | the reference render, and any PDF the person compiled with Typst |
| `design/<name>/fixtures/`                  | the template's example as a document, then the stress documents  |

A quill's name is `snake_case`, and so is its directory: the package `letter-pro` wraps as `letter_pro`.

A package is a directory with a `typst.toml`; the directory's name plays no part. A manifest with no `namespace` loads as `@local/…`, so add `namespace = "preview"` to the template's manifest and to each dependency's, and every `#import "@preview/…"` resolves as written. No package downloads at render: an import of one not vendored fails with `typst::file_not_found` at the line that imports it, so a dependency's own imports surface one render at a time.

## Commands

```sh
# the reference: the template's example file as plate.typ, under a Quill.yaml whose schema declares no field
npx quillkit render <name> --seed -o design/<name>/source           # <name>-seed.pdf
npx quillkit render <name> --seed --png -o design/<name>/source
npx quillkit render <name> --seed --docx -o design/<name>/source    # <name>-seed.docx: the template in Word

# after the fields are in: the template's example must land on the reference
npx quillkit render <name> design/<name>/fixtures/template-example.md -o design/<name>/compare
node node_modules/quillkit/skill/scripts/compare.mjs design/<name>/source/<name>-seed.pdf design/<name>/compare/<name>-template-example.pdf --tolerance 0
```

`template-example.md` is the example file as a document: its values, its body as Markdown, and one card for each entry it calls. Where the quill has no card kinds, the example document `npx quillkit render <name>` writes is the same page, from each field's `example:`.

The reference renders the template unchanged, so a failure there is vendoring: a package, a font, an asset path or the Typst version. Plates compile against the Typst that `sys.version` names, and a template whose manifest asks for a later `compiler` does not wrap on this quillkit.

Both renders come from the same engine, so the comparison passes at 0 pt or a field is wired wrong. Only a straight quote differs: a template's string literal prints it as typed, and a field or the body sets it curly, so the comparison lists those lines as reworded. A PDF the person compiled with their own Typst also differs by the fonts their machine supplied.

## The template

```toml
[package]
name = "plain-notice"
version = "0.1.0"
entrypoint = "lib.typ"
namespace = "preview"
authors = ["Ada Lovelace"]
license = "MIT"
```

```typst
#let notice(title: "", date: datetime.today(), recipients: (), urgent: false, footer: none, body) = {
  set document(title: title)
  set page(paper: "a5", margin: 2cm)
  if urgent { text(fill: red, weight: "bold")[URGENT] }
  if title.len() > 0 { heading(title) }
  date.display("[day] [month repr:long] [year]")
  if recipients.len() > 0 [ \ To: #recipients.join(", ")]
  parbreak()
  body
  if footer != none { v(1fr); line(length: 100%); footer }
}
```

## The quill

```yaml
quill:
  name: notice
  version: 0.0.1
  backend: typst
  description: A one-page notice
  author: Ada Lovelace # the template's author
  license: MIT # the template's licence
  homepage: https://example.com/plain-notice

schema:
  main:
    description: Write the notice as plain paragraphs.
    body:
      example: |
        The office is closed on **Friday**.
    fields:
      title:
        type: text
        example: Office closure
        description: The heading of the notice.
      date:
        type: date
        default: today
        example: 2026-03-02
        description: Leave as today to date the notice when it prints.
      recipients:
        type: array
        items: { type: text }
        example: [All staff, Reception]
        description: Who the notice is for. Leave empty for none.
      urgent:
        type: boolean
        description: Prints URGENT above the heading.
      footer:
        type: richtext
        example: Questions to the *front desk*.
        description: A line at the foot of the page. Leave blank for none.
```

```typst
#import "@local/quillmark-helper:0.2.0" as qm
#import "@preview/plain-notice:0.1.0": notice

#show: notice.with(
  // The template computes with the title, so it takes a str.
  title: qm.str(qm.data.title),
  date: qm.data.date,
  recipients: qm.data.recipients,
  urgent: qm.data.urgent,
  // The template tests for `none`, and a blank richtext is "".
  footer: if qm.data.footer != "" { qm.ink(qm.data, "footer") },
)

// A blank body printed as "" sets an empty line.
#let body = qm.data.at("$body", default: "")
#if body != "" { body }
```

## From a parameter to a field

| In the template                                 | In `Quill.yaml`                                             | Passed as                                     |
| ----------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------- |
| a `str` the template only prints                | `text`                                                      | `qm.ink(dict, key)`                           |
| a `str` it measures, splits, compares or stores | `text`                                                      | `qm.str(value)`                               |
| a `str` taking one of a few values              | `enum` + `values:`, `default:` the template's               | the value                                     |
| content, `[..]`                                 | `richtext`; `shape: lines` or `blocks` where it runs longer | `qm.ink(dict, key)`                           |
| a `datetime`                                    | `date`; `default: today` for `datetime.today()`             | the value                                     |
| an `int`, a `float`, a `bool`                   | `integer`, `number`, `boolean`                              | the value                                     |
| an array of strings or content                  | `array` of `text`                                           | the value, `.map(qm.str)` where computed      |
| an array of dictionaries                        | `array` of `object`                                         | the value                                     |
| a dictionary                                    | `object`, a group in the form                               | a dictionary built key by key                 |
| `none` for "leave this out"                     | the type the example gives it                               | `if value != <blank> { .. }`, which is `none` |
| the trailing `body`                             | the Markdown body, never a field                            | `body`, printed only where it is not `""`     |
| an image, a colour, a length, a function        | no field: it stays a literal in the plate                   | the literal; an image without `alt:` gets one |

A parameter's default becomes the field's `default:` only where a blank would break or misprint the template; otherwise the plate leaves the parameter out when the field is blank and the template's own default applies. A parameter the example file never sets stays out of the schema.

## Entries

A body made of repeated calls to the template's own functions, each followed by bullets or prose, as a CV's `#work(..)` and `#edu(..)` are, maps to card kinds: one kind per function, its arguments the card's fields, the prose after the call the card's body. A heading between entries is a `section` kind with a `title` field. The plate walks the cards in order:

```typst
#for card in qm.data.at("$cards", default: ()) {
  let kind = card.at("$kind", default: none)
  if kind == "section" {
    heading(level: 2, qm.ink(card, "title"))
  } else if kind == "work" {
    work(title: qm.ink(card, "title"), company: qm.ink(card, "company"))
  }
  let body = card.at("$body", default: "")
  if body != "" { body }
}
```

The example document holds one card of each kind, so it is not the template's example: the comparison renders `template-example.md`, and the example document only shows each kind once.

## In Word

`--docx` writes the same compile as a Word file, so the paragraphs, headings, lists, tables, footnotes and links the template prints arrive as Word's own and stay editable. What Word has no counterpart for is never dropped in silence: the render prints a `docx::` warning naming it, such as an equation carried as a picture, a placed element pinned to the page, or a font named but not embedded. Report each one in the person's words. None is the plate's to fix, and none is a reason to edit the vendored template.

## Rules that bite

- A field name is `snake_case`. `tax-rate` in the template is `tax_rate` in the schema, and the plate maps one to the other.
- A `text` or `richtext` value is content. A template that calls `str(..)`, `.len()`, `.split()` or `.replace()` on a parameter, joins it to a string to build a link, or hands it to `set document(author: ..)`, fails on content: pass `qm.str(value)`, blank or not, since `set document` takes no `none` either. That text prints without a click target, so report the field.
- A template that only tests a parameter against `""` and prints it otherwise takes `if value != "" { qm.ink(..) } else { "" }`: content is never `""`, so a blank passed as content prints whatever the test guards.
- A value the template only prints keeps its click target through the call, a row of an `array` of `object` included. A number the template formats or sums has none.
- The blank document renders too. A blank `date` is `none`, a blank `enum` is `""`: where the template calls a method on one, give the field a `default:`.
- The template decides what a blank page prints, labels with nothing under them included. Report those; guard one in the vendored copy only where the gate fails on it or the person asks, and list every such edit.
- The example file's body is Typst markup and a document's is Markdown. `#lorem(n)` has no Markdown form: render it once and paste its words. Otherwise `*bold*` becomes `**bold**`, `_emphasis_` stays, `= Heading` becomes `# Heading`, `+ item` becomes `1. item`, `#link("u")[t]` becomes `[t](u)`, `#footnote[..]` becomes `[^1]`, `\` at a line's end becomes a line break, and math is TeX between dollars. The same holds inside a `richtext` field.
- A body that uses `#figure`, labels and `@references`, `#cite` or `#bibliography`, or calls the template's own functions inline, has no Markdown form. A template whose example leans on those does not wrap; entries are cards, as under Entries above.
- A font the template names loads only from `assets/fonts/` or a vendored package. Unsupplied, the text sets in the default and `check` warns `unknown font family`. The fonts the Typst CLI carries are not built in: a template naming New Computer Modern, or naming none and so expecting Libertinus Serif, needs that font carried; both may be redistributed. They also stand behind glyphs the template's font lacks, such as `‣`, the marker of a nested list: a `missing_glyph` warning means carrying Libertinus Serif beside the template's font.
- A path the template reads, an `image(..)` or a `read(..)`, resolves from the file that names it, so assets travel inside the package directory.
- Keep the template's licence file in its package directory, and carry its licence, author and home into `quill:`.
