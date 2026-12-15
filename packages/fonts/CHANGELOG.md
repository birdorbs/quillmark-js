# Changelog

`@quillmark/fonts`. An entry is written into `## Unreleased` by the change that earns it; a release promotes that body to its own version section.

## Unreleased

Issues go to [birdorbs/quillmark](https://github.com/birdorbs/quillmark/issues): `package.json`'s `bugs` names it, and the README links Quillmark's repository.

## v0.6.1 - 2026-12-04

**New Computer Modern's text faces are TrueType, so a Word file can embed them.** `typst/` holds `NewCM10-Regular.ttf`, `-Italic.ttf`, `-Bold.ttf` and `-BoldItalic.ttf` in place of Typst's CFF `.otf` faces: the same glyphs, advance widths, kerning and layout tables, with quadratic outlines, so Typst sets the same lines from them. `typstFonts()` names the family `New Computer Modern`, where it named `NewComputerModern`. `scripts/typst-fonts.mjs` makes them with `scripts/newcm-truetype.py` and fontTools. The package grows by about 1.2 MB unpacked; its tarball does not.

## v0.6.0 - 2026-12-04

**TeX Gyre Termes and TeX Gyre Cursor, whole, for a quill to carry.** The package holds both families' upstream OTFs under `texgyre/`, and `texGyreFonts()` from `@quillmark/fonts/node` names their files and licence text, so a quill adopted from a Typst template that sets text in them renders in them. They are no part of the suite, and `loadSuite()` answers neither.

## v0.5.0 - 2026-12-03

**Breaking:** the engine peer is `@quillmark/wasm` 0.147 or later, in place of `quillmark`, which on npm is now the CLI. Install `@quillmark/wasm`, and exclude it from Vite's `optimizeDeps` where `quillmark` was excluded.

## v0.4.0 - 2026-12-01

**Breaking: the optional engine peer is `quillmark` 0.144 or later, in place of `@quillmark/wasm`.** The engine publishes under the name it carries on crates.io and PyPI, and `@quillmark/wasm` receives no release past 0.143. Exclude `quillmark` from Vite's `optimizeDeps` where it excluded `@quillmark/wasm`.

## v0.3.0 - 2026-12-01

**The package holds the faces the Typst CLI embeds and the suite lacks, outside the suite.** New Computer Modern, New Computer Modern Math and DejaVu Sans Mono sit under `typst/`, whole and unmodified, as the `typst-assets` release the engine was built with carries them, with their licence texts in `typst/Typst-LICENSES.txt`. `typstFonts()` on the `/node` entry names them by family beside the suite's Libertinus Serif, for a tool that lays them inside a quill; `loadSuite()` is unchanged and a client loads none of them. The package grows by about 7.9 MB on disk. One face, `NewCM10-Regular.otf`, is under GPL-3.0-or-later with the Font Exception.

## v0.2.1 - 2026-11-06

**The 0.2 suite, published.** v0.2.0 was tagged and never published; its changes ship in this version.

## v0.2.0 - 2026-11-06

Tagged and never published: the release's npm publish was refused. Its changes ship in the next published version.

**Breaking: Spectral SC leaves the suite, and JetBrains Mono and TeXGyreSchola join it.** JetBrains Mono is a code monospace beside Cousine's Courier metrics; TeXGyreSchola matches Century Schoolbook's metrics and shows as "Schola". A run set in Spectral SC falls back to the surrounding font with a `typst::unknown_font_family` warning; a quill that wants it bundles its own copy. A family now leaves the suite, and a face's bytes change, only in a breaking version: a minor while the major is 0, a major after.

## v0.1.0 - 2026-10-29

**The suite: TeXGyreTermes, Arimo, Cousine, Caladea, Gelasio, Libertinus Serif, Spectral SC, Cinzel, DejaVu Sans and Inter**, each in regular, italic, bold and bold italic (Cinzel in regular and bold), subset to Latin, under OFL 1.1, the GUST Font License or the Bitstream Vera licence. `loadSuite()` answers the thirty-eight files as `new Engine({ fonts })` takes them, fetched beside the module from the main entry and read off disk from `/node`. `FAMILIES` names the ten, `LABELS` the name a picker shows for one whose own reads badly (TeXGyreTermes as Termes), and `manifest.json` each face's file, hash, licence and upstream source.
