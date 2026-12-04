# quillmark-cli

`quillmark-cli` on npm is another name for [`quillmark`](https://www.npmjs.com/package/quillmark), the Quillmark CLI. `npx quillmark-cli <verb>` runs `quillmark <verb>` with the same arguments, exit code and output, after printing `quillmark-cli on npm is quillmark` to stderr; under `--json` it prints nothing of its own.

Use `npx quillmark` instead. The [quillmark README](https://github.com/birdorbs/quillmark-js/tree/main/packages/cli#readme) documents every verb. The native binary named `quillmark-cli` is a separate Rust build: `cargo install quillmark-cli`.
