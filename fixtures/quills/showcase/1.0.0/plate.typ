#import "@local/quillmark-helper:0.2.0" as qm
#import "@local/showcase-layout:1.0.0": (
  accent-rule, callout, mono-face, plain-text, showcase-page,
)

#let accent = qm.data.at("accent", default: "slate")

// `qm` puts a space on each side of a text value. This drops them before punctuation
// and keeps the glyphs, so their spans survive.
#let flush(c) = {
  if type(c) != content or not c.has("children") { return c }
  let kids = c.children
  while kids.len() > 0 and kids.first() == [ ] { kids = kids.slice(1) }
  while kids.len() > 0 and kids.last() == [ ] { kids = kids.slice(0, -1) }
  kids.sum(default: [])
}

#show: showcase-page.with(
  // A string: see `showcase-page`.
  running-title: plain-text(qm.data.title),
  status: qm.data.at("status", default: "draft"),
  accent: accent,
  font-size: qm.data.at("font_size", default: 10.5) * 1pt,
  watermark: qm.data.at("draft_watermark", default: false),
)

// `qm.data.<field>` is a `datetime` to compute with; `qm.ink` prints it click-to-edit,
// and is `none` for a blank date.
#let shown-date(addr, fallback) = {
  let ink = qm.ink(qm.data, addr, "[year]-[month]-[day]")
  if ink == none { fallback } else { ink }
}

// A `variants:` enum arrives as `{value, ..the live member's fields}`. The last arm is
// the blank's, and inside a branch every field of that member is present.
#let distribution-note = {
  let world = qm.data.distribution.value
  if world == "internal" [Internal]
  else if world == "public" [Public · #qm.data.distribution.license]
  else if world == "embargoed" [
    Embargoed#if qm.data.distribution.lift_on != "" [ until #qm.data.distribution.lift_on]#if qm.data.distribution.held_by != "" [ · #qm.data.distribution.held_by]
    // `text` has a region of its own; the scalar `party` has only the field's.
    #for n in qm.data.distribution.notices [ · #n.at("party", default: "")#if n.at("text", default: "") != "" [: #n.text]]
  ] else [Distribution unset]
}

#let handling-note = {
  let world = qm.data.handling.value
  if world == "OPEN" [Open]
  else if world == "CONTROLLED" [
    Controlled#if qm.data.handling.controlled_by != "" [ by #qm.data.handling.controlled_by]#if qm.data.handling.caveat != "" [ · #qm.data.handling.caveat]
  ]
  else if world == "CLOSE HOLD" [Close hold]
  else [Handling unset]
}

// ── Letterhead ──────────────────────────────────────────────────────────────
#grid(
  columns: (auto, 1fr),
  column-gutter: 12pt,
  align: horizon,
  image("assets/mark.svg", width: 46pt),
  {
    text(size: 19pt, weight: "bold", qm.data.title)
    // A blank content field is `""`.
    if qm.data.at("subtitle", default: "") != "" {
      linebreak()
      text(size: 11pt, style: "italic", qm.data.subtitle)
    }
  },
)

#v(4pt)
#accent-rule(accent: accent)

#let authors = qm.data.at("authors", default: ())
#let poc = qm.data.at("contact", default: (:))
#text(size: 9pt)[
  #if authors.len() > 0 [#qm.region("authors", authors.map(flush).join(", "))]
  #if poc.at("name", default: "") != "" [
    · #flush(poc.name)#if poc.at("email", default: "") != "" [ (#flush(poc.email))]
  ]
  · Issued #shown-date("issued", [—])
  #let revised = qm.ink(qm.data, "revised_at", "[year]-[month]-[day] [hour]:[minute]")
  #if revised != none [ · Revised #revised]
  // `raw` takes a `str`, which `qm.str` reads off a `text` value.
  #if qm.data.at("tracking_id", default: "") != "" [ · #qm.region("tracking_id", raw(qm.str(qm.data.tracking_id)))]
  #if qm.data.at("reference", default: none) != none [ · re #qm.data.reference]
  #let reply = qm.ink(qm.data, "contact.reply_by", "[year]-[month]-[day]")
  #if reply != none [ · reply by #reply]
  #if poc.at("listed", default: false) [ · listed]
  #if poc.at("note", default: "") != "" [ · #poc.note]
]

// A date cell left blank is `""`, not a `datetime`.
#let contributors = qm.data.at("contributors", default: ())
#if contributors.len() > 0 {
  v(4pt)
  text(size: 9pt, {
    strong[Contributors]
    for c in contributors {
      let since = c.at("since", default: none)
      linebreak()
      [#c.at("name", default: "") — #c.at("role", default: "author")]
      if type(since) == datetime [ (since #since.display("[year]"))]
      if c.at("lead", default: false) [ · lead]
    }
  })
}

#if qm.data.at("epigraph", default: "") != "" {
  v(6pt)
  align(center, block(width: 78%, text(size: 9.5pt, qm.data.epigraph)))
}

// ── Abstract, copies, keywords ──────────────────────────────────────────────────────
#if qm.data.at("abstract", default: "") != "" {
  v(8pt)
  block(inset: (left: 14pt), text(size: 9.5pt, qm.data.abstract))
}

#if qm.data.at("copies_to", default: "") != "" {
  v(4pt)
  text(size: 9pt, { strong[Copies to: ]; linebreak(); qm.data.copies_to })
}

#let keywords = qm.data.at("keywords", default: ())
#if keywords.len() > 0 {
  v(4pt)
  text(size: 9pt, { strong[Keywords: ]; qm.region("keywords", keywords.map(box).join[, ]) })
}

#let errata = qm.data.at("errata", default: ())
#if errata.len() > 0 {
  v(6pt)
  text(size: 9pt, {
    strong[Errata]
    list(..errata)
  })
}

// ── Body ────────────────────────────────────────────────────────────────────
#v(10pt)
#columns(qm.data.at("columns", default: 1), qm.data.at("$body"))

// ── Signature ───────────────────────────────────────────────────────────────
// The widget gives `document.signature_block` its region.
#v(16pt)
#align(right, {
  qm.signature-field("Signature", width: 200pt, height: 34pt, field: "signature_block")
  for line in qm.data.at("signature_block", default: ()) {
    line
    linebreak()
  }
})

// ── Cards ───────────────────────────────────────────────────────────────────
#{
  let section-no = 0
  for (i, card) in qm.data.at("$cards").enumerate() {
    let kind = card.at("$kind", default: none)
    let path = card.at("$path")
    // An unset body is `""`, not content.
    let raw-body = card.at("$body", default: "")
    let card-body = if type(raw-body) == str { [] } else { raw-body }

    if kind == "section" {
      if card.at("numbered", default: true) { section-no += 1 }
      let label = if card.at("numbered", default: true) [#section-no. ] else []
      v(8pt)
      heading(level: 2, outlined: false)[#label#card.at("heading", default: "")]
      if card.at("lead", default: "") != "" {
        text(size: 9.5pt, style: "italic", card.lead)
        parbreak()
      }
      let layout = card.at("layout", default: "prose")
      if layout == "callout" {
        callout(accent: accent, card-body)
      } else if layout == "aside" {
        block(inset: (left: 24pt), text(size: 8.5pt, card-body))
      } else {
        card-body
      }
    } else if kind == "note" {
      let tone = card.at("tone", default: "neutral")
      v(6pt)
      block(
        width: 100%,
        inset: (left: 10pt),
        stroke: (left: 2pt + if tone == "warning" { rgb("#b45309") } else { luma(180) }),
        {
          text(size: 8pt, weight: "bold", upper(qm.str(card.at("label", default: "Note"))))
          linebreak()
          card-body
        },
      )
    } else if kind == "figure" {
      let placement = card.placement.value
      let figure = block(
        width: if placement == "float" { 60% } else { 100% },
        inset: 6pt,
        stroke: 0.5pt + luma(180),
        {
          card-body
          if card.at("caption", default: "") != "" {
            v(3pt)
            text(size: 8.5pt, style: "italic", card.caption)
          }
        },
      )
      v(6pt)
      if placement == "float" {
        align(if card.placement.side == "start" { left } else { right }, figure)
      } else {
        figure
      }
    } else if kind == "signoff" {
      v(10pt)
      // `$path` addresses this card's field rather than the first of its kind.
      block(below: 4pt, qm.signature-field("Signoff_" + str(i), width: 180pt, height: 34pt, field: path + "signature_block"))
      for line in card.at("signature_block", default: ()) {
        line
        linebreak()
      }
      text(size: 9pt)[Date: #shown-date(path + "signed_on", box(width: 90pt, line(length: 100%)))]
    } else if kind == "credits" {
      let publisher = card.at("publisher", default: (:))
      let rights = card.at("rights", default: (:))
      v(6pt)
      text(size: 8.5pt)[
        #card.at("edition", default: "") #publisher.at("name", default: "")
        © #str(rights.at("year", default: 2026)) #rights.at("holder", default: "")
      ]
    }
  }
}

// ── Colophon ────────────────────────────────────────────────────────────────
// Always a second page, so the page counter, the running head and a scrolling preview
// have something to show.
#pagebreak()
#accent-rule(accent: accent)
#v(4pt)
// The second print makes `document.title`'s regions span pages.
#text(size: 12pt, weight: "bold", qm.data.title)
#v(4pt)
#text(font: mono-face, size: 8pt)[
  #qm.region("status", [#qm.data.at("status", default: "draft")]) · #qm.region("accent", [#accent]) · #qm.region("columns", str(qm.data.at("columns", default: 1))) col · #qm.region("font_size", str(qm.data.at("font_size", default: 10.5))) pt
  #linebreak()
  #distribution-note
  #linebreak()
  #handling-note
  #linebreak()
  // `note` and `pages` are reached through `document.revisions`; the prose cells have regions
  // of their own.
  #for rev in qm.data.at("revisions", default: ()) [
    #rev.at("note", default: "revised") (#str(rev.at("pages", default: 0)) pp)#if rev.at("detail", default: "") != "" [ — #rev.detail]
    #linebreak()
    #if rev.at("rationale", default: "") != "" { block(inset: (left: 8pt), rev.rationale) }
    #if rev.at("passage", default: "") != "" { block(inset: (left: 8pt), rev.passage) }
  ]
  // `roster` is every member, held or not, then each item the document adds. Claiming the
  // row's path makes an unticked box clickable.
  Checks: #for row in qm.roster(qm.data, "checks") {
    let title = if row.held { if "title" in row.value { qm.ink(row.value, "title") } else { row.title } } else { row.title }
    qm.region(row.path)[#(if row.held { "[x]" } else { "[ ]" }) #title]
    if row.held and row.value.severity == "major" [ (major)]
    if row.held and row.value.note != "" [: #flush(qm.ink(row.value, "note"))]
    [; ]
  }
  #linebreak()
  // `form-field` has no checkbox, so the mark is a character.
  #qm.form-field(
    "DraftWatermark",
    type: "text",
    value: if qm.data.at("draft_watermark", default: false) { "X" } else { "" },
    field: "draft_watermark",
    width: 9pt,
    height: 9pt,
  )
  marked draft
]
#if qm.data.at("colophon", default: "") != "" {
  v(4pt)
  text(font: mono-face, size: 8pt, qm.data.colophon)
}

// ── Appendices ──────────────────────────────────────────────────────────────
// After the colophon, so that keeps its page. An entry's `label` and `note` region at
// `document.appendices[i].entries[j].<cell>`.
#let appendices = qm.data.at("appendices", default: ())
#if appendices.len() > 0 {
  v(10pt)
  for (i, app) in appendices.enumerate() {
    heading(level: 2, outlined: false)[Appendix #str(i + 1). #app.at("title", default: "")]
    for entry in app.at("entries", default: ()) [
      #entry.at("label", default: "") (p. #str(entry.at("page", default: 0)))#if entry.at("note", default: "") != "" [ — #entry.note]
      #linebreak()
    ]
  }
}
