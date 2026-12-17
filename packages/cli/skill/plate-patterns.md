# plate.typ

Typst, plus one helper. Compute with `qm.data.x`, print with `qm.ink(..)`, so every printed value stays click-to-edit. The full reference is [typst-backend](reference/typst-backend.md) (`npx quillmark docs typst-backend`).

```typst
#import "@local/quillmark-helper:0.2.0" as qm

#let letter = qm.data.letter
#let line-height = 14pt

#set page(paper: "us-letter", margin: (x: 1in, top: 1.75in, bottom: 1in))
#set text(size: 12pt)
#set par(leading: 0.5em, spacing: line-height + 0.5em, first-line-indent: (amount: 0.5in, all: true))

// A running head from the second page on.
#set page(header: context if here().page() > 1 { qm.ink(letter, "subject") })

#let flush(body) = { set par(first-line-indent: 0pt); body }
#let gap(lines) = v(line-height * lines)

// Fixed art and text sit outside the flow, measured from the text area's corner.
#place(top + left, dx: -0.5in, dy: -1.25in, image("assets/seal.png", width: 1in, alt: "Seal"))

// A date prints through a pattern. Its blank is `none`.
#flush(align(right, qm.ink(letter, "date", "[day padding:none] [month repr:long] [year]")))

// Guard a value, never its presence: every declared field exists, blank or not.
#if letter.recipient != "" { flush(qm.ink(letter, "recipient")) }

#qm.data.at("$body", default: "")

// A label prints only with something under it. Text the plate composes takes `qm.region`.
#if letter.attachments.len() > 0 {
  flush(qm.region(letter.at("$path") + "attachments")[Attachments: \ #letter.attachments.join(linebreak())])
}

// A signature stays with its closing.
#block(breakable: false, pad(left: 3.5in, flush[Sincerely #gap(3) #qm.ink(qm.data.sender, "signature_block")]))

#for card in qm.data.at("$cards", default: ()) {
  let body = card.at("$body", default: "")
  if card.at("$kind", default: none) == "postscript" and body != "" [P.S. #body]
}
```

## Rules that bite

- The plate renders the blank document. Guard each value by its blank: `!= ""` for text and enums, `!= none` for dates, `.len() > 0` for arrays.
- An enum stores an id. Map each id to its words, and test `!= ""` first: an `else` would print a choice nobody made.
- `text` and `richtext` arrive as content. To compare or transform one, read `qm.str(value)`.
- `$body`, `$cards`, `$kind` and `$path` are read with `.at("$key", default: ..)`. `$path` is a dictionary's address prefix, separator included.
- `qm.ink(dict, key)` prints one value. A list, or a value the plate transforms, prints through `qm.region(dict.at("$path") + key, content)`.
- `$body` is content: a sequence whose `.children` are text, spaces, `parbreak`, and `enum.item` or `list.item` with a `.body`, nested for nested lists. A plate that numbers or indents paragraphs itself walks them, and each piece it prints stays click-to-edit.
- Typst sets a run of typed spaces as one. Where the source keeps two, swap the first of two adjacent space children (`[ ].func()`) for `sym.space.nobreak`.
- `context`, `measure` and `here().position()` work, for layout that depends on what fits.
- Count vertical space in lines of the body text, from the source's own baseline steps.
- An image needs `alt:`, or `check --strict` fails.

## Fonts

A render reads no installed font. `.ttf` and `.otf` files under the quill's `assets/fonts/` load, and `#set text(font: "Family")` names one by the family name inside the file. With none, text sets in Roboto, the engine's default; Typst's default, Libertinus Serif, is a quill's only where it carries the font, as `adopt` does for a Typst project whose text is set in it. A wrong name falls back silently and `check` warns `unknown font family`.

Carry only fonts the person supplied and may redistribute. Otherwise keep the default and report which source font it stands in for.
