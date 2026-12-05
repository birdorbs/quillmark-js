# quillmark-cli invariants

The rules a change to `quillmark-cli` must keep, the reason behind each, and the designs already weighed and rejected. What the command does is the [README](../README.md).

**quillmark-cli adds nothing to `quillmark`.** `quillmark-cli` is the name of the native binary's crate, so `npx quillmark-cli` is the command people reach for; this package makes it run `quillmark`'s bin in the same process with the same arguments, so every verb, flag, exit code, report and file is `quillmark`'s, and nobody else can register the name. Its one addition is the notice on stderr, left out under `--json` so a report on stdout parses as `quillmark`'s does. Rejected: a package that only installs `quillmark`, which leaves `npx quillmark-cli` with no command to run.

**It depends on `quillmark` as an open floor, `>=x.y.z`**, so an install resolves the newest `quillmark` and a cli release needs no quillmark-cli release. quillmark-cli carries no client, quiver or engine of its own, so the reproducibility cli/INVARIANTS §"One pin" buys has nothing to hold here. The floor moves only when quillmark-cli comes to need a newer `quillmark`. Rejected: an exact pin, which leaves `npx quillmark-cli` running an old release until quillmark-cli is released again; a caret, which on 0.x admits only patches.
