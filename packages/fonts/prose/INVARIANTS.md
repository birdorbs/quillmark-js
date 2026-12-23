# @quillmark/fonts invariants

The rules a change to `@quillmark/fonts` must keep, the reason behind each, and the designs already weighed and rejected. What the package exports and how a client loads it is the [README](../README.md); the roster is `manifest.json`. A rule belongs here only if a capable reader of the code would plausibly break it, and a change that breaks one updates this page in the same commit, with the new reason.

## The promise

**The suite's promise is to stored documents.** A `font_family` mark saves a family name, and every host that loads the suite sets that name the same way, so a document written in the app prints the same in an app, in the gate and in a third-party client. Every rule below keeps an old document rendering the same.

**Family names are the engine's.** A family is listed under the name Typst reads from the face, which is the name a document saves and the name an upstream copy of the face answers to in any other client. Where that name reads badly, the manifest gives a `label`; a label is display only and can change in any version.

## The suite

**Every licence must let a subset keep its name.** A subset is a modified version, so a family ships only under a licence that allows redistribution, PDF embedding and subsetting under the family's own name. The admitted licences are OFL 1.1, the GUST Font License and the Bitstream Vera licence; an OFL family that reserves the name it ships under is out.

**Every face is cut the same way**, so a new one matches the rest and an old one can be made again. `manifest.json` records each upstream file and its sha256. Each was cut with fontTools 4.68.0, DejaVu Sans's regular face with `--drop-tables+=MATH` as well:

```sh
pyftsubset <upstream file> \
  --unicodes="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" \
  --layout-features='*' --name-IDs='*' --name-languages='*' --notdef-outline
```

## Rules

- **Append-only within a line.** A family is removed or renamed only in a breaking version; adding one is not breaking.
- **Pinned bytes.** A face's file changes only in a breaking version, since new metrics or a new subset can reflow a stored document.
- **TTF/OTF only.** The engine refuses WOFF and WOFF2, so a host serves the files with brotli instead.
- **A literal per face.** `src/suite.ts` is written from the manifest, one `new URL(file, import.meta.url)` a face, since a bundler emits an asset only for a literal it can read.

`check:fonts` (`scripts/check-fonts.mjs`) holds every rule it can, and its header lists them.

## Where the library belongs

**The font library belongs to the client that builds the engine, never to the content it opens.** The engine embeds no suite, a quiver carries none, and a quill's own fonts set its plate and travel in its bundle. The app, the playground and `quillmark check` all build their engine over this suite, so the gate renders as the clients do.
