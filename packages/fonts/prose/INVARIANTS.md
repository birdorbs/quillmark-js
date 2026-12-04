# @quillmark/fonts invariants

The rules a change to `@quillmark/fonts` must keep, the reason behind each, and the designs already weighed and rejected. What the package exports and how a client loads it is the [README](../README.md); the roster is `manifest.json`. A rule belongs here only if a capable reader of the code would plausibly break it, and a change that breaks one updates this page in the same commit, with the new reason.

## The promise

**The suite's promise is to stored documents.** A `font_family` mark saves a family name, and every host that loads the suite sets that name the same way, so a document written in studio prints the same in an app, in the gate and in a third-party client. Every rule below keeps an old document rendering the same.

**Family names are the engine's.** A family is listed under the name Typst reads from the face, which is the name a document saves and the name an upstream copy of the face answers to in any other client. Where that name reads badly, the manifest gives a `label`; a label is display only and can change in any version.

## The suite

**What earns a family a place** is metric compatibility with the Office fonts people paste from, so line breaks survive a move out of Word, plus Typst's default text face, a display face, a UI sans and a code monospace. A family ships each of regular, italic, bold and bold italic its design has.

**Subset to Latin, every layout feature and name record kept.** A character outside the subset falls back to the surrounding font. Rejected: full files, which multiply the suite's weight for scripts few documents use.

**Every licence must let a subset keep its name.** A subset is a modified version, so a family ships only under a licence that allows redistribution, PDF embedding and subsetting under the family's own name. The admitted licences are OFL 1.1, the GUST Font License and the Bitstream Vera licence; an OFL family that reserves the name it ships under is out.

Left out on purpose: Carlito and the Source families, whose licences reserve the names they ship under; Noto CJK, at tens of MB a weight; and New Computer Modern, whose academic look Libertinus already covers.

## Rules

- **Append-only within a line.** A family is removed or renamed only in a breaking version; adding one is not breaking.
- **Pinned bytes.** A face's file changes only in a breaking version, since new metrics or a new subset can reflow a stored document.
- **TTF/OTF only.** The engine refuses WOFF and WOFF2, so a host serves the files with brotli instead.
- **A literal per face.** `src/suite.ts` is written from the manifest, one `new URL(file, import.meta.url)` a face, since a bundler emits an asset only for a literal it can read.

`check:fonts` (`scripts/check-fonts.mjs`) holds every rule it can, and its header lists them.

## Typst's own faces

**The package also holds the faces the Typst CLI embeds that the suite lacks, and they are no part of the suite.** A bare Typst document sets text in them, so `quillmark adopt` lays the families a project uses inside its quill. They are content's fonts, held here because this is where a font's bytes, upstream and licence are recorded and checked. `loadSuite` answers none of them and no client loads them.

**They are Typst's files, whole,** since a Latin subset would strip the math face. **Libertinus Serif is the exception, and is the suite's.** Typst embeds it too, and one copy of a family is held here: an adopted quill takes the suite's subset, so a character outside Latin falls back and no semibold is carried. Rejected: Typst's full build beside the subset, the same family twice; and Typst's build in the suite, which would put a megabyte on every client's boot and reflow stored documents.

**New Computer Modern's text faces are TrueType builds of Typst's, the other exception.** Typst ships them with CFF outlines, which Word does not embed, so a Word file from a quill set in them named a face it could not carry. `scripts/newcm-truetype.py` turns each outline quadratic within one font unit and keeps the glyph order, so advance widths, kerning, GSUB, GPOS and MATH are the original's and Typst sets the same lines from either build. It names the family "New Computer Modern" in the name table, the name Typst gives the original by the PostScript name it keeps, so a template's `font:` finds the build and the font a Word file names is the face it embeds; the version and description records say the face was converted. The math face stays CFF, since Word sets equations in its own math font. Rejected: converting outlines as the Word file is written, which puts a font converter in every render; and both builds side by side, the same family twice.

**TeX Gyre Termes and Cursor are held whole under `texgyre/`, beside the suite's Termes subset.** Templates name them as "TeX Gyre Termes" and "TeX Gyre Cursor", which the Typst CLI finds on the machine and no client has, while the suite's subset answers to `TeXGyreTermes`, so the subset cannot stand in for them. They are the upstream release's files, checked against its hashes by `check:fonts`. Rejected: renaming the subset, which breaks every stored document that names it; and fetching the files at adopt, which puts the network and a second upstream in a command that otherwise reads only Typst Universe.

**The roster follows the engine's Typst, never a version of this package.** `manifest.json` names the release of `typst-assets` it was written from, `check:fonts` fails while the installed `@quillmark/wasm` was built with another, and `scripts/typst-fonts.mjs` rewrites the files, their licence texts and the roster from that release. The pinned-bytes and append-only rules are the suite's alone. One face, NewCM10-Regular, is under GPL-3.0-or-later with the Font Exception, which the suite's own licence rule does not admit. Its TrueType build is a modified version under the same licence, the Font Exception extended to it so a document that embeds it is not bound by the GPL, and `typst/Typst-LICENSES.txt` names what it was built from and by what.

## Where the library belongs

**The font library belongs to the client that builds the engine, never to the content it opens.** The engine embeds no suite, a quiver carries none, and a quill's own fonts set its plate and travel in its bundle. Studio, the playground and `quillmark check` all build their engine over this suite, so the gate renders as the clients do.

**The suite sits on the path to the first page, never to the form.** The engine reads its whole library when it first loads a Typst backend, so a client starts `loadSuite()` at boot beside the core and the quiver, and the form mounts without waiting on it.

**Extras are each host's own.** A host appends files after the suite, but a third-party client opening the same quiver does not get them, and a document using them falls back with a warning. The suite is the only portable promise.
