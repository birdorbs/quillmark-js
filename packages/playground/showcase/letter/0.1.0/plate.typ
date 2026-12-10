#import "@local/quillmark-helper:0.2.0" as qm

#let d = qm.data

#let inks = (
  oxblood: rgb("#7a2a2e"),
  navy: rgb("#1f3a5f"),
  forest: rgb("#2c5845"),
  graphite: rgb("#3a3d42"),
)
#let accent = inks.at(d.ink, default: inks.graphite)
#let ink-color = rgb("#1f1d1b")
#let muted = rgb("#6f6a64")
#let hairline = rgb("#d9d3c8")
#let display = "Instrument Serif"
#let serif = "Gelasio"

#let long-date = "[month repr:long] [day padding:none], [year]"
#let closings = (
  sincerely: "Sincerely",
  regards: "Kind regards",
  thanks: "With thanks",
  yours_ever: "Yours ever",
)

#let sender = qm.str(d.from.name)
#let initials = (
  sender
    .split(" ")
    .filter(w => w.len() > 0 and w.first().match(regex("\p{L}")) != none)
    .map(w => upper(w.first()))
)
#let monogram = if initials.len() > 1 { initials.first() + initials.last() } else { initials.join() }
#let address-lines = qm.str(d.from.address).split("\n").filter(l => l.trim() != "")
#let postscripts = (
  d
    .at("$cards", default: ())
    .filter(card => card.at("$kind", default: none) == "postscript" and card.at("$body", default: "") != "")
)

#set document(
  title: if d.subject != "" { qm.str(d.subject) } else { "Letter" },
  author: sender,
)
#set page(
  paper: "us-letter",
  margin: (x: 1.25in, top: 0.8in, bottom: 1in),
  footer: context {
    if counter(page).final().first() > 1 {
      set text(size: 8pt, fill: muted)
      align(center)[#counter(page).display() of #counter(page).final().first()]
    }
  },
)
#set text(font: serif, size: 11pt, fill: ink-color, lang: "en")
#set par(leading: 0.72em, spacing: 1.35em, justify: true)

#let label(body) = text(size: 7pt, tracking: 0.14em, fill: muted, upper(body))

#let seal = box(
  width: 38pt,
  height: 38pt,
  radius: 19pt,
  stroke: 0.6pt + accent,
  inset: 2.5pt,
  box(
    width: 100%,
    height: 100%,
    radius: 50%,
    fill: accent,
    align(center + horizon, text(font: display, size: 17pt, fill: white, baseline: -0.5pt, monogram)),
  ),
)

#align(center, {
  set par(justify: false, leading: 0.5em)
  if monogram != "" {
    seal
    v(2pt)
  }
  block(text(font: display, size: 27pt, qm.ink(d, "from.name")))
  if address-lines.len() > 0 {
    v(-3pt)
    qm.region("from.address", label(address-lines.join("  ·  ")))
  }
})
#if sender != "" or address-lines.len() > 0 {
  v(6pt)
  line(length: 100%, stroke: 0.5pt + hairline)
  v(20pt)
}

#{
  set par(justify: false, leading: 0.6em)
  grid(
    columns: (1fr, auto),
    align: (left + top, right + top),
    [
      #text(weight: "bold", qm.ink(d, "to.name")) \
      #text(fill: muted, qm.ink(d, "to.address"))
    ],
    text(fill: muted, qm.ink(d, "date", long-date)),
  )
}
#v(16pt)

#if d.to.name != "" [Dear #qm.ink(d, "to.name"),]

#if d.subject != "" {
  text(font: display, size: 15pt, fill: accent, qm.ink(d, "subject"))
}

#d.at("$body", default: "")

#v(6pt)
#block(breakable: false, {
  if d.closing != "" {
    qm.region("closing")[#closings.at(d.closing),]
  }
  if sender != "" {
    v(4pt)
    let signature = text(font: display, style: "italic", size: 30pt, fill: accent, sender)
    qm.region("from.name", rotate(-3deg, origin: left + bottom, signature))
    v(-2pt)
    context line(length: calc.max(1.9in, measure(signature).width), stroke: 0.5pt + hairline)
    v(-4pt)
    set par(justify: false, leading: 0.5em)
    qm.ink(d, "from.name")
    if d.from.role != "" {
      linebreak()
      text(size: 9pt, fill: muted, qm.ink(d, "from.role"))
    }
  }
})

#if d.enclosures.len() > 0 {
  v(10pt)
  block(breakable: false, {
    set par(justify: false, leading: 0.5em)
    set text(size: 9pt)
    label[#if d.enclosures.len() == 1 [Enclosure] else [Enclosures (#d.enclosures.len())]]
    v(1pt)
    for (i, _) in d.enclosures.enumerate() {
      block(spacing: 5pt, qm.ink(d, "enclosures." + str(i)))
    }
  })
}

#if postscripts.len() > 0 {
  v(10pt)
  line(length: 22pt, stroke: 1.4pt + accent)
  v(2pt)
  grid(
    columns: (auto, 1fr),
    column-gutter: 7pt,
    row-gutter: 1.15em,
    ..postscripts
      .enumerate()
      .map(((i, card)) => (
        text(font: display, style: "italic", size: 12.5pt, fill: accent, "P." * (i + 1) + "S."),
        card.at("$body"),
      ))
      .flatten(),
  )
}
