# Quill.yaml

Only what a first quill needs. The full reference is [quill-yaml-reference](reference/quill-yaml-reference.md) (`npx quillmark docs quill-yaml-reference`), and a key this page leaves out is there, not missing.

Every key: top level `quill`, `schema` and the backend's section (`typst`: `plate_file`); under `quill`, `name`, `version`, `backend`, `description`, `author`, `license`, `homepage`, `requires`, `exclude`, `ui`; on a kind, `title`, `description`, `fields`, `body` (`description`, `example`), `ui`, and on a card kind `seed`; on a field, `type`, `title`, `description`, `default`, `example`, `values`, `variants`, `items`, `properties`, `members`, `open`, `shape`, `max`, `ui` (`compact`, `blank_title`, `layout`).

```yaml
quill:
  name: office_letter # snake_case, and the directory's name
  version: 0.1.0 # the directory's version
  backend: typst
  description: An official letter on unit letterhead
  license: CC0-1.0

schema:
  main:
    title: Office letter # what the app calls the form
    description: Write the letter as plain paragraphs.
    body:
      example: |
        Welcome to the squadron.
    fields:
      letter: # a top-level object is a group in the form
        type: object
        title: Letter
        properties:
          recipient:
            type: text
            shape: lines
            example: |-
              Major John B. Smith
              456th Example Group
            description: The recipient's name and address, one line each.
          date:
            type: date
            default: today
            description: Leave as today to date the letter when it prints.
          attachments:
            type: array
            items: { type: text }
            max: 4 # the most the page holds
            example: [Newcomer Guide]
            description: Each attachment's title. Leave empty for none.
      sender:
        type: object
        title: From
        properties:
          signature_block:
            type: text
            shape: lines
            example: JANE A. DOE, Col, USAF
            description: Your name in capitals, then your grade and service.

  postscript: # a card kind: a repeatable part with a body
    title: P.S.
    body:
      example: |
        The diagrams follow.
```

## Types

| Type                     | Holds                                                 | Blank in the plate     |
| ------------------------ | ----------------------------------------------------- | ---------------------- |
| `text`                   | literal text                                          | `""`                   |
| `richtext`               | text where `*x*` formats                              | `""`                   |
| `enum` + `values:`       | one stored id; never list `""`                        | `""`                   |
| `date`                   | `YYYY-MM-DD` or `today`                               | `none`                 |
| `integer`, `number`      | a number                                              | `0`                    |
| `boolean`                |                                                       | `false`                |
| `array` + `items:`       | a list; `items` of `object` is a table of rows        | `()`                   |
| `object` + `properties:` | a group; takes no `default:` or `example:` of its own | its properties' blanks |

`shape:` on `text` and `richtext`: `line` (default), `lines` (an address, a signature block), and on `richtext` only, `blocks` (paragraphs and lists). `type: integer?` makes any type optional, blank `none`.

## Rules that bite

- Nothing is required. An unanswered field renders its `default:`, else its blank.
- `default:` is what prints when nobody answers. `example:` is a made-up value and never prints outside the example document. Give a field an `example:` unless the first source document leaves it blank; the example document is what the comparison renders.
- Field order is form order. Ungrouped fields go before every `object`.
- `body` is not a field name: the document's prose is the Markdown body.
- A kind, `main` included, takes prose only where it declares `body:`; a bare `body:` is enough. Declare it where the examples carry free prose and the plate prints `$body`. Leave it out of a kind with none, such as a certificate or a form, so the editor offers no body nobody prints.
- `max:` is what the page holds: elements on an `array`, characters on `text` and `richtext`, markup aside. It never bounds a number. A longer value warns and still renders, the plate deciding what becomes of the rest; a `default:` past it fails the load. A fixed box on a form takes one.
- A repeated record is an `array` of `object`. A card kind is for a repeated part with prose of its own.
- `ui: { compact: true }` sets a short `text` field beside its neighbours.

## A document

Card fences are `~~~`, never backticks.

```text
~~~
$quill: office_letter@0.1
letter:
  recipient: |-
    Major John B. Smith
    456th Example Group
  attachments: [Newcomer Guide]
~~~

Welcome to the squadron.

~~~
$kind: postscript
~~~

The diagrams follow.
```
