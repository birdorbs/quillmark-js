# Changelog

`quillkit`, the former name of `quillmark`. Releases through v0.35.3 are in [`packages/cli/CHANGELOG.md`](../cli/CHANGELOG.md). An entry is written into `## Unreleased` by the change that earns it; a release promotes that body to its own version section.

## Unreleased

## v0.36.0 - 2026-12-03

**quillkit runs `quillmark`.** The tool publishes as `quillmark`; this package depends on it at one exact version and its `quillkit` command runs `quillmark` with the same arguments, after a one-line notice on stderr that `--json` leaves out.
