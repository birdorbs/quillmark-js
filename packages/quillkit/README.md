# quillkit

`quillkit` is the former name of [`quillmark`](https://www.npmjs.com/package/quillmark), the Quillmark CLI. `npx quillkit <verb>` runs `quillmark <verb>` with the same arguments, exit code and output, after printing `quillkit is now quillmark` to stderr; under `--json` it prints nothing of its own.

Use `npx quillmark` instead, and replace `quillkit` with `quillmark` in `devDependencies`. The [quillmark README](https://github.com/birdorbs/quillmark-js/tree/main/packages/cli#readme) documents every verb.
