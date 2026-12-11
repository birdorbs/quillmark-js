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
#let label(body) = text(size: 7.5pt, weight: 500, tracking: 0.14em, fill: muted, upper(body))

#set page(paper: "us-letter", fill: rgb("#f4f1eb"), margin: (left: 1.1in, right: 2.1in, top: 0.9in, bottom: 1in))
#set text(size: 11pt)
#set par(leading: 0.7em, spacing: 1.3em)

// Compute with `qm.data.x`, and on a text value, which is content, through
// `qm.str(qm.data.x)`. Print with `qm.ink(..)`, which keeps the printed text
// click-to-edit in a live preview.
#let words = qm.str(qm.data.sender).split(" ").filter(w => w != "")

// The letterhead reaches into the right margin, so the date stands clear of the letter.
#pad(right: -1in, grid(
  columns: (1fr, auto),
  align: (left + top, right + top),
  // The built-in face comes in every weight from 100 to 900. The name is composed
  // here, its last word on a line of its own, so `qm.region` claims it for its field.
  qm.region("sender", {
    set par(leading: 0.28em)
    set text(size: 46pt, weight: 900, fill: accent)
    if words.len() > 1 [#words.slice(0, -1).join(" ") \ #words.last()] else { words.join() }
  }),
  {
    set par(leading: 0.5em)
    // A text field left unanswered is `""`: guard its value.
    if qm.data.tagline != "" [#label(qm.ink(qm.data, "tagline")) \ ]
    label(qm.ink(qm.data, "date", "[month repr:long] [day padding:none], [year]"))
  },
))
#v(3.2em)

#if qm.data.subject != "" { text(size: 17pt, weight: 300, qm.ink(qm.data, "subject")) }

#if qm.data.recipient != "" [Dear #qm.ink(qm.data, "recipient"),]

// The body is Markdown, and these rules dress what it may hold: a `>` quote stands
// indented behind a rule, and a `#` heading is a subtitle in small capitals.
#show quote.where(block: true): it => block(
  inset: (left: 1.2em, y: 0.2em),
  stroke: (left: 1.4pt + accent),
  text(size: 12pt, weight: 300, style: "italic", fill: accent, it.body),
)
#show heading: it => block(above: 1.6em, below: 0.9em, label(it.body))

#qm.data.at("$body", default: "")

// The words are drawn here rather than by the field, so `qm.region` claims
// them for it.
#let closing-text = (sincerely: "Sincerely", regards: "Kind regards", thanks: "With thanks")
#if qm.data.closing != "" {
  qm.region("closing")[#closing-text.at(qm.data.closing),]
}

// The signature is the sender's name again, thin, italic and tilted.
#if qm.data.sender != "" {
  rotate(-3deg, origin: left + bottom, text(size: 26pt, weight: 200, style: "italic", fill: accent, qm.ink(qm.data, "sender")))
}
#text(weight: "bold", qm.ink(qm.data, "sender"))

// An array is a Typst array: count it, and print each element by its index.
#let enclosures = qm.data.enclosures
#if enclosures.len() > 0 {
  v(1em)
  set par(leading: 0.5em, spacing: 0.6em)
  label[#if enclosures.len() == 1 [Enclosure] else [Enclosures (#enclosures.len())]]
  for i in range(enclosures.len()) {
    block(text(size: 9.5pt, qm.ink(qm.data, "enclosures." + str(i))))
  }
}

// Each card carries its `$kind` and its own `$body`. The second postscript
// prints as P.P.S., the third as P.P.P.S., each label hanging beside its note.
#let postscripts = qm.data.at("$cards", default: ()).filter(card => (
  card.at("$kind", default: none) == "postscript" and card.at("$body", default: "") != ""
))
#if postscripts.len() > 0 {
  v(1em)
  line(length: 22pt, stroke: 1.4pt + accent)
}
#for (i, card) in postscripts.enumerate() {
  grid(
    columns: (3.6em, 1fr),
    text(style: "italic", fill: accent, "P." * (i + 1) + "S."), card.at("$body"),
  )
}
