#import "@local/quillmark-helper:0.2.0" as qm

// An enum stores an id; what it prints, or paints, is the plate's.
#let inks = (
  oxblood: rgb("#7a2a2e"),
  navy: rgb("#1f3a5f"),
  forest: rgb("#2c5845"),
  graphite: rgb("#3a3d42"),
)
#let accent = inks.at(qm.data.ink, default: inks.graphite)
#let muted = rgb("#6f6a64")
#let hairline = 0.5pt + muted.lighten(60%)
#let label(body) = text(size: 7.5pt, weight: 500, tracking: 0.14em, fill: muted, upper(body))

// The letter hangs from a margin column: `row` sets a note in it beside what it
// belongs to, and `main` indents everything else past it.
#let margin = 1.6in
#let main(body) = pad(left: margin, body)
#let row(aside, body) = grid(
  columns: (margin, 1fr),
  {
    set par(leading: 0.5em, spacing: 0.6em)
    set text(size: 9pt)
    pad(right: 0.3in, aside)
  },
  body,
)

#set page(
  paper: "us-letter",
  margin: (left: 0.9in, right: 1in, top: 0.9in, bottom: 1.1in),
  footer: {
    line(length: 100%, stroke: hairline)
    label[#qm.ink(qm.data, "sender")#if qm.data.tagline != "" [#h(1em)·#h(1em)#qm.ink(qm.data, "tagline")]]
  },
)
#set text(size: 11pt)
#set par(leading: 0.7em, spacing: 1.3em)

// Compute with `qm.data.x`, and on a text value, which is content, through
// `qm.str(qm.data.x)`. Print with `qm.ink(..)`, which keeps the printed text
// click-to-edit in a live preview.
#let words = qm.str(qm.data.sender).split(" ").filter(w => w != "")
#let monogram = upper(if words.len() > 1 { words.first().first() + words.last().first() } else {
  words.map(w => w.first()).join(default: "")
})

// The built-in face comes in every weight from 100 to 900: the letterhead sets a thin
// name over small tracked capitals.
#row(
  if monogram != "" {
    circle(radius: 20pt, fill: accent, align(center + horizon, text(
      size: 14pt,
      weight: 300,
      tracking: 0.06em,
      fill: white,
      monogram,
    )))
  },
  block(height: 40pt, align(horizon, {
    text(size: 30pt, weight: 200, qm.ink(qm.data, "sender"))
    if qm.data.tagline != "" { block(above: 8pt, label(qm.ink(qm.data, "tagline"))) }
  })),
)
#v(2.4em)

#row(
  [#label[Date] \ #qm.ink(qm.data, "date", "[month repr:long] [day padding:none], [year]")],
  if qm.data.subject != "" { text(size: 17pt, weight: 300, fill: accent, qm.ink(qm.data, "subject")) },
)

// A text field left unanswered is `""`: guard its value.
#if qm.data.recipient != "" { main[Dear #qm.ink(qm.data, "recipient"),] }

// The body is Markdown, and these rules dress what it may hold: a `>` quote stands
// indented behind a rule, and a `#` heading is a subtitle in small capitals.
#show quote.where(block: true): it => block(
  inset: (left: 1.2em, y: 0.2em),
  stroke: (left: 1.4pt + accent),
  text(size: 12pt, weight: 300, style: "italic", fill: accent, it.body),
)
#show heading: it => block(above: 1.6em, below: 0.9em, label(it.body))

#main(qm.data.at("$body", default: ""))

// The words are drawn here rather than by the field, so `qm.region` claims
// them for it. An array is a Typst array: count it, and print each element by its index.
#let closing-text = (sincerely: "Sincerely", regards: "Kind regards", thanks: "With thanks")
#let enclosures = qm.data.enclosures
#row(
  if enclosures.len() > 0 {
    label[#if enclosures.len() == 1 [Enclosure] else [Enclosures (#enclosures.len())]]
    for i in range(enclosures.len()) { block(qm.ink(qm.data, "enclosures." + str(i))) }
  },
  {
    if qm.data.closing != "" {
      qm.region("closing")[#closing-text.at(qm.data.closing),]
    }
    // The signature is the sender's name again, thin, italic and tilted.
    if qm.data.sender != "" {
      block(rotate(-3deg, origin: left + bottom, text(size: 26pt, weight: 200, style: "italic", fill: accent, qm.ink(qm.data, "sender"))))
    }
    text(weight: "bold", qm.ink(qm.data, "sender"))
  },
)

// Each card carries its `$kind` and its own `$body`. The second postscript
// prints as P.P.S., the third as P.P.P.S., each label hanging in the margin.
#let postscripts = qm.data.at("$cards", default: ()).filter(card => (
  card.at("$kind", default: none) == "postscript" and card.at("$body", default: "") != ""
))
#if postscripts.len() > 0 { v(1em) }
#for (i, card) in postscripts.enumerate() {
  row(text(size: 11pt, style: "italic", fill: accent, "P." * (i + 1) + "S."), card.at("$body"))
}
