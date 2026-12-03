# quillkit invariants

The rules a change to `quillkit` must keep, the reason behind each, and the designs already weighed and rejected. What the command does is the [README](../README.md).

**quillkit adds nothing to `quillmark`.** Its command runs `quillmark`'s bin in the same process with the same arguments, so every verb, flag, exit code, report and file is `quillmark`'s, and a launch post or a CI script written against `npx quillkit` keeps working. Its one addition is the notice on stderr, left out under `--json` so a report on stdout parses as `quillmark`'s does. Rejected: a frozen copy of the tool, which would drift from `quillmark` with every release; a package that only installs `quillmark`, which leaves `npx quillkit` with no command to run.

**It depends on `quillmark` at one exact version**, the workspace's own (cli/INVARIANTS §"One pin"), so a release of quillkit names the `quillmark` it runs. A cli release moves the pin, so quillkit is released after cli.
