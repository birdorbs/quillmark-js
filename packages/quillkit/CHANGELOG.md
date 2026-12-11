# Changelog

`quillkit`, the former name of `quillmark`. Releases through v0.35.3 are in [`packages/cli/CHANGELOG.md`](../cli/CHANGELOG.md). An entry is written into `## Unreleased` by the change that earns it; a release promotes that body to its own version section.

## Unreleased

## v0.36.2 - 2026-12-11

**quillkit runs `quillmark` 0.202.0**, which carries `@quillmark/wasm` 0.150.0, whose Word export writes leaders, borders and anchored shapes as Word's own, and lays the new starter letter on `init`; its own CHANGELOG has the rest.

## v0.36.1 - 2026-12-05

**quillkit runs `quillmark` 0.201.0**, which carries `@quillmark/wasm` 0.148.0 and reads `quill.exclude`; its own CHANGELOG has the rest.

## v0.36.0 - 2026-12-03

**quillkit runs `quillmark`.** The tool publishes as `quillmark`; this package depends on it at one exact version and its `quillkit` command runs `quillmark` with the same arguments, after a one-line notice on stderr that `--json` leaves out.
