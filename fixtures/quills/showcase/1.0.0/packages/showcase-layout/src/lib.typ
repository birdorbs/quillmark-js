// Page furniture, as an `@local` package so the fixture carries a package tree and
// fonts for the loaders to move.

// Both faces are bundled under `fonts/`, so a pack that drops a file shows as a missing
// family.

/// The text face, in all four styles so that bold and italic show.
#let text-face = "Tinos"

/// The monospace face, for `raw` and the colophon.
#let mono-face = "Liberation Mono"

/// A content field's words, for the running head. Content placed in a header takes the
/// field's regions there and leaves the flow none, so the head gets a string.
#let plain-text(c) = {
  if type(c) == str { c }
  else if c == [ ] { " " }
  else if c.has("text") { c.text }
  else if c.has("children") { c.children.map(plain-text).join() }
  else if c.has("body") { plain-text(c.body) }
  else { "" }
}

/// The `accent` enum's colours. A blank accent takes one no member has.
#let accent-color(name) = (
  slate: rgb("#334155"),
  ink: rgb("#111827"),
  rust: rgb("#b45309"),
).at(name, default: luma(90))

/// A rule in the document's accent.
#let accent-rule(accent: "slate") = line(length: 100%, stroke: 0.75pt + accent-color(accent))

/// A boxed aside, for a `section` card set as a callout.
#let callout(accent: "slate", body) = block(
  width: 100%,
  inset: 10pt,
  radius: 3pt,
  fill: luma(247),
  stroke: (left: 2pt + accent-color(accent)),
  body,
)

/// Margins, a running head, a page-count footer and the optional DRAFT wash.
/// `running-title` is a string: see `plain-text`.
#let showcase-page(
  running-title: "",
  status: "draft",
  accent: "slate",
  font-size: 10.5pt,
  watermark: false,
  body,
) = {
  let ink = accent-color(accent)
  set page(
    paper: "us-letter",
    margin: (x: 1in, top: 1in, bottom: 0.9in),
    header: {
      set text(size: 8pt, fill: ink, font: text-face)
      grid(
        columns: (1fr, auto),
        align: (left, right),
        running-title,
        upper(status.replace("_", " ")),
      )
      v(-6pt)
      line(length: 100%, stroke: 0.5pt + ink)
    },
    footer: context align(
      center,
      text(size: 8pt, font: text-face, counter(page).display("1 of 1", both: true)),
    ),
    background: if watermark {
      place(
        center + horizon,
        rotate(-30deg, text(size: 110pt, weight: "bold", fill: ink.transparentize(90%))[DRAFT]),
      )
    },
  )
  set text(size: font-size, font: text-face)
  set par(justify: true)
  show heading: set text(fill: ink)
  show raw: set text(font: mono-face, size: 0.92em)
  body
}
