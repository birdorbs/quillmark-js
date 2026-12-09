# Changelog

`quillmark-cli`, another name for `quillmark`. An entry is written into `## Unreleased` by the change that earns it; a release promotes that body to its own version section.

## Unreleased

## v0.1.1 - 2026-12-05

**quillmark-cli runs the newest `quillmark`.** It depends on `quillmark` `>=0.201.0` where it pinned one version, so `npx quillmark-cli` picks up each `quillmark` release without a release of its own. `npx` keeps an installed copy until its cache refreshes.

## v0.1.0 - 2026-12-04

**quillmark-cli runs `quillmark`.** `npx quillmark-cli` runs `quillmark` with the same arguments, after a one-line notice on stderr that `--json` leaves out.
