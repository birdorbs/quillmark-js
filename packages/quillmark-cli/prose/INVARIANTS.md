# quillmark-cli invariants

The rules a change to `quillmark-cli` must keep, the reason behind each, and the designs already weighed and rejected. What the command does is the [README](../README.md).

**quillmark-cli adds nothing to `quillmark`.** `quillmark-cli` is the name of the native binary's crate, so `npx quillmark-cli` is the command people reach for; this package makes it run `quillmark`'s bin in the same process with the same arguments, so every verb, flag, exit code, report and file is `quillmark`'s, and nobody else can register the name. Its one addition is the notice on stderr, left out under `--json` so a report on stdout parses as `quillmark`'s does. Rejected: a package that only installs `quillmark`, which leaves `npx quillmark-cli` with no command to run.

**It depends on `quillmark` at one exact version**, the workspace's own (cli/INVARIANTS §"One pin"), so a release of quillmark-cli names the `quillmark` it runs. A cli release moves the pin, so quillmark-cli is released after cli.
