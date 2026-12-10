#import "@local/quillmark-helper:0.2.0" as qm

#set text(size: 11pt)
#set par(justify: true, leading: 0.7em, spacing: 1.3em)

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

// The band behind the letterhead is the page's background, so it runs to the paper's edge.
#set page(
  paper: "us-letter",
  margin: (x: 1.25in, top: 0.3in, bottom: 1in),
  background: context if here().page() == 1 {
    place(top, rect(width: 100%, height: 2.05in, fill: accent.lighten(92%)))
  },
)

// Compute with `qm.data.x`, and on a text value, which is content, through
// `qm.str(qm.data.x)`. Print with `qm.ink(..)`, which keeps the printed text
// click-to-edit in a live preview.
#let words = qm.str(qm.data.sender).split(" ").filter(w => w != "")
#let monogram = upper(if words.len() > 1 { words.first().first() + words.last().first() } else {
  words.map(w => w.first()).join(default: "")
})

// The built-in face comes in every weight from 100 to 900: the letterhead sets a thin
// name against small tracked capitals.
#block(height: 1.75in, width: 100%, align(center + horizon, {
  if monogram != "" {
    circle(radius: 20pt, stroke: 0.6pt + accent, inset: 0pt, align(center + horizon, circle(
      radius: 17pt,
      fill: accent,
      align(center + horizon, text(size: 13pt, weight: 300, tracking: 0.06em, fill: white, monogram)),
    )))
  }
  block(above: 10pt, text(size: 30pt, weight: 200, fill: accent, qm.ink(qm.data, "sender")))
}))
#v(2em)

#label(qm.ink(qm.data, "date", "[month repr:long] [day padding:none], [year]"))

// A text field left unanswered is `""`: guard its value.
#if qm.data.recipient != "" [Dear #qm.ink(qm.data, "recipient"),]

#if qm.data.subject != "" { text(size: 15pt, weight: 300, fill: accent, qm.ink(qm.data, "subject")) }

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
  set par(justify: false, leading: 0.5em, spacing: 0.6em)
  label[#if enclosures.len() == 1 [Enclosure] else [Enclosures (#enclosures.len())]]
  for i in range(enclosures.len()) {
    block(text(size: 9.5pt, qm.ink(qm.data, "enclosures." + str(i))))
  }
}

// Each card carries its `$kind` and its own `$body`. The second postscript
// prints as P.P.S., the third as P.P.P.S.
#let postscripts = qm.data.at("$cards", default: ()).filter(card => (
  card.at("$kind", default: none) == "postscript" and card.at("$body", default: "") != ""
))
#if postscripts.len() > 0 {
  v(1em)
  line(length: 22pt, stroke: 1.4pt + accent)
}
#for (i, card) in postscripts.enumerate() [
  #text(style: "italic", fill: accent, "P." * (i + 1) + "S.") #card.at("$body")
]
