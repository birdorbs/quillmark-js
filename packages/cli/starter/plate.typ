#import "@local/quillmark-helper:0.2.0" as qm

// An enum stores an id; what it prints, or paints, is the plate's.
#let inks = (
  navy: rgb("#1f3a5f"),
  oxblood: rgb("#7a2a2e"),
  forest: rgb("#2c5845"),
  graphite: rgb("#3a3d42"),
)
#let accent = inks.at(qm.data.ink, default: inks.graphite)
#let muted = rgb("#6f6a64")
#let hairline = 0.4pt + accent
#let caps(body, size: 7.5pt, fill: muted) = text(size: size, weight: 500, tracking: 0.16em, fill: fill, upper(body))

// Compute with `qm.data.x`, and on a text value, which is content, through
// `qm.str(qm.data.x)`. Print with `qm.ink(..)`, which keeps the printed text
// click-to-edit in a live preview.
#set document(author: qm.str(qm.data.sender), title: qm.str(qm.data.subject))
#set page(
  paper: "us-letter",
  fill: rgb("#f6f2e9"),
  margin: (x: 1.3in, top: 0.9in, bottom: 1.2in),
  footer: context {
    line(length: 100%, stroke: hairline)
    v(-0.3em)
    grid(
      columns: (1fr, auto),
      caps(qm.ink(qm.data, "sender")),
      if counter(page).final().first() > 1 { caps[Page #counter(page).display() of #counter(page).final().first()] },
    )
  },
)
#set text(size: 10.5pt)
#set par(justify: true, leading: 0.78em, spacing: 1.35em)

// The letterhead: the name in spaced capitals over a thick and a thin rule. The
// built-in face comes in every weight from 100 to 900, and this one is set light.
#align(center, {
  text(size: 17pt, weight: 300, tracking: 0.24em, fill: accent, upper(qm.ink(qm.data, "sender")))
  // A text field left unanswered is `""`: guard its value.
  if qm.data.tagline != "" { block(above: 9pt, caps(qm.ink(qm.data, "tagline"))) }
})
#v(0.2em)
#line(length: 100%, stroke: 1.4pt + accent)
#v(-0.95em)
#line(length: 100%, stroke: hairline)
#v(2.2em)

#align(right, qm.ink(qm.data, "date", "[month repr:long] [day padding:none], [year]"))

#if qm.data.subject != "" {
  grid(
    columns: (auto, 1fr),
    column-gutter: 0.9em,
    align: bottom,
    caps(size: 8pt, fill: accent)[Re], text(weight: 500, qm.ink(qm.data, "subject")),
  )
}

#if qm.data.recipient != "" [Dear #qm.ink(qm.data, "recipient"),]

// The body is Markdown, and these rules dress what it may hold: a `>` quote stands
// indented on both sides in italic, and a `#` heading is a subtitle in spaced capitals.
#show quote.where(block: true): it => pad(x: 2em, text(style: "italic", it.body))
#show heading: it => block(above: 1.7em, below: 1em, caps(size: 8pt, fill: accent, it.body))

#qm.data.at("$body", default: "")

// The words are drawn here rather than by the field, so `qm.region` claims
// them for it.
#let closing-text = (sincerely: "Sincerely", regards: "Kind regards", thanks: "With thanks")
#block(breakable: false, {
  if qm.data.closing != "" {
    qm.region("closing")[#closing-text.at(qm.data.closing),]
  }
  // The signature is the sender's name again, thin and italic, over a rule.
  if qm.data.sender != "" {
    block(above: 1.1em, below: 0.5em, text(size: 22pt, weight: 200, style: "italic", fill: accent, qm.ink(qm.data, "sender")))
    line(length: 2.2in, stroke: hairline)
  }
  caps(size: 8pt, fill: black, qm.ink(qm.data, "sender"))
})

// An array is a Typst array: count it, and print each element by its index.
#let enclosures = qm.data.enclosures
#if enclosures.len() > 0 {
  v(1.2em)
  set par(justify: false, leading: 0.5em, spacing: 0.6em)
  caps[#if enclosures.len() == 1 [Enclosure] else [Enclosures (#enclosures.len())]]
  for i in range(enclosures.len()) {
    block(text(size: 9.5pt, qm.ink(qm.data, "enclosures." + str(i))))
  }
}

// Each card carries its `$kind` and its own `$body`. The second postscript
// prints as P.P.S., the third as P.P.P.S., each label hanging beside its note.
#let postscripts = qm.data.at("$cards", default: ()).filter(card => (
  card.at("$kind", default: none) == "postscript" and card.at("$body", default: "") != ""
))
#if postscripts.len() > 0 { v(1.2em) }
#for (i, card) in postscripts.enumerate() {
  grid(
    columns: (3.8em, 1fr),
    text(style: "italic", fill: accent, "P." * (i + 1) + "S."), card.at("$body"),
  )
}
